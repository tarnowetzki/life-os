//! Storage core. One SQLite file per device.
//!
//! Every save is appended to `changes`, a log that is never edited. `records` holds the newest
//! version of each record and can always be rebuilt from the log. To sync, devices only need to
//! swap log entries (see `sync.rs`): `apply` is safe to repeat and gives the same result in any order.

use rusqlite::{backup::Backup, params, Connection, OpenFlags, OptionalExtension};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// Raise this, and add a step to `migrate`, whenever the tables change.
const DB_VERSION: i64 = 2;
const KEEP_DAILY: usize = 14;
const KEEP_OTHER: usize = 10;

pub type Result<T> = std::result::Result<T, String>;

fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Change {
    pub id: String,
    pub device: String,
    /// Sorts by time, then counter, then device, so every device picks the same winner.
    pub stamp: String,
    /// The stamp of the version this one replaced. Two edits clash when neither builds on the other.
    #[serde(default)]
    pub base: Option<String>,
    pub module: String,
    pub kind: String,
    pub record: String,
    /// None means the record was deleted.
    pub data: Option<Value>,
    /// The version of the module's own data format.
    pub schema: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Record {
    pub module: String,
    pub kind: String,
    pub id: String,
    pub data: Value,
    pub schema: i64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Write {
    pub module: String,
    pub kind: String,
    pub id: String,
    pub data: Option<Value>,
    pub schema: i64,
}

/// An edit that lost to one made on another device without either having seen the other.
#[derive(Debug, Clone, Serialize)]
pub struct Clash {
    pub module: String,
    pub kind: String,
    pub record: String,
    pub schema: i64,
    pub now: Version,
    pub other: Version,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Version {
    pub data: Option<Value>,
    pub device: String,
    /// Milliseconds since 1970.
    pub at: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct BackupInfo {
    pub name: String,
    pub reason: String,
    /// Local time, YYYY-MM-DDTHH:MM:SS
    pub taken: String,
    pub bytes: u64,
}

pub struct Db {
    conn: Connection,
    device: String,
    backups: PathBuf,
}

impl Db {
    pub fn open(dir: &Path) -> Result<Db> {
        let backups = dir.join("backups");
        std::fs::create_dir_all(&backups).map_err(err)?;
        let conn = Connection::open(dir.join("lifeos.db")).map_err(err)?;
        conn.busy_timeout(Duration::from_secs(5)).map_err(err)?;
        // The version check comes first, so a file from a newer app is left untouched.
        let version = user_version(&conn)?;
        if version > DB_VERSION {
            return Err("Your data was saved by a newer version of Life OS. Install the latest version to open it. Nothing has been changed.".into());
        }
        conn.query_row("PRAGMA journal_mode=WAL", [], |_| Ok(()))
            .map_err(err)?;
        conn.pragma_update(None, "synchronous", "FULL").map_err(err)?;
        let mut db = Db {
            conn,
            device: String::new(),
            backups,
        };
        if version > 0 && version < DB_VERSION {
            db.backup("before-upgrade")?;
        }
        db.migrate()?;
        db.device = match db.meta("device")? {
            Some(d) => d,
            None => db.new_device()?,
        };
        Ok(db)
    }

    fn migrate(&mut self) -> Result<()> {
        let version = user_version(&self.conn)?;
        let tx = self.conn.transaction().map_err(err)?;
        if version < 1 {
            tx.execute_batch(
                "CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
                 CREATE TABLE changes (
                    id TEXT PRIMARY KEY, device TEXT NOT NULL, seq INTEGER NOT NULL,
                    stamp TEXT NOT NULL, module TEXT NOT NULL, kind TEXT NOT NULL,
                    record TEXT NOT NULL, data TEXT, schema INTEGER NOT NULL,
                    UNIQUE (device, seq));
                 CREATE INDEX changes_record ON changes (module, kind, record, stamp);
                 CREATE TABLE records (
                    module TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL,
                    data TEXT, stamp TEXT NOT NULL, schema INTEGER NOT NULL,
                    PRIMARY KEY (module, kind, id));",
            )
            .map_err(err)?;
        }
        if version < 2 {
            // `part` says where a change is in Google Drive: nothing yet, 0 for another device's
            // file, or the number of the file of ours that holds it.
            tx.execute_batch(
                "CREATE TABLE log (
                    id TEXT PRIMARY KEY, device TEXT NOT NULL, stamp TEXT NOT NULL, base TEXT,
                    module TEXT NOT NULL, kind TEXT NOT NULL, record TEXT NOT NULL,
                    data TEXT, schema INTEGER NOT NULL, part INTEGER);
                 INSERT INTO log
                    SELECT id, device, stamp,
                        (SELECT max(o.stamp) FROM changes o WHERE o.module = c.module
                            AND o.kind = c.kind AND o.record = c.record AND o.stamp < c.stamp),
                        module, kind, record, data, schema, NULL FROM changes c;
                 DROP TABLE changes;
                 ALTER TABLE log RENAME TO changes;
                 CREATE INDEX changes_record ON changes (module, kind, record, stamp);
                 CREATE INDEX changes_base ON changes (base);
                 CREATE INDEX changes_part ON changes (module, part);",
            )
            .map_err(err)?;
        }
        tx.pragma_update(None, "user_version", DB_VERSION)
            .map_err(err)?;
        tx.commit().map_err(err)
    }

    fn meta(&self, key: &str) -> Result<Option<String>> {
        self.conn
            .query_row("SELECT value FROM meta WHERE key = ?1", [key], |r| r.get(0))
            .optional()
            .map_err(err)
    }

    /// Facts about this device only. They are never synced.
    pub fn note<T: DeserializeOwned + Default>(&self, key: &str) -> Result<T> {
        match self.meta(key)? {
            Some(text) => serde_json::from_str(&text).map_err(err),
            None => Ok(T::default()),
        }
    }

    pub fn set_note<T: Serialize>(&self, key: &str, value: &T) -> Result<()> {
        put_meta(&self.conn, key, &serde_json::to_string(value).map_err(err)?)
    }

    fn new_device(&self) -> Result<String> {
        let id = uuid::Uuid::new_v4().simple().to_string();
        put_meta(&self.conn, "device", &id)?;
        Ok(id)
    }

    pub fn device(&self) -> &str {
        &self.device
    }

    /// Carries on under a new name in the log, with everything still to be sent.
    pub fn become_new_device(&mut self) -> Result<()> {
        self.device = self.new_device()?;
        // Read Drive afresh too, which finds out what need not be sent after all.
        self.set_note("seen", &BTreeMap::<String, Seen>::new())?;
        self.send_everything_again()
    }

    pub fn send_everything_again(&self) -> Result<()> {
        self.conn
            .execute("UPDATE changes SET part = NULL", [])
            .map(|_| ())
            .map_err(err)
    }

    /// Everything that has not been deleted.
    pub fn records(&self) -> Result<Vec<Record>> {
        live_records(&self.conn)
    }

    /// Saves a group of edits together: either all of them are kept or none are.
    pub fn save(&mut self, writes: Vec<Write>) -> Result<()> {
        let now = chrono::Utc::now().timestamp_millis();
        self.save_at(writes, now)
    }

    fn save_at(&mut self, writes: Vec<Write>, now: i64) -> Result<()> {
        let device = self.device.clone();
        let tx = self.conn.transaction().map_err(err)?;
        let last: Option<String> = tx
            .query_row("SELECT max(stamp) FROM changes", [], |r| r.get(0))
            .map_err(err)?;
        // A clock that was set back must never make a new edit look older than an earlier one.
        let (mut ms, mut n) = last.as_deref().and_then(parse_stamp).unwrap_or((0, 0));
        for w in writes {
            if now > ms {
                (ms, n) = (now, 0);
            } else {
                n += 1;
            }
            let base = tx
                .query_row(
                    "SELECT stamp FROM records WHERE module = ?1 AND kind = ?2 AND id = ?3",
                    params![w.module, w.kind, w.id],
                    |r| r.get(0),
                )
                .optional()
                .map_err(err)?;
            apply(
                &tx,
                &Change {
                    id: uuid::Uuid::new_v4().simple().to_string(),
                    device: device.clone(),
                    stamp: format!("{ms:015}-{n:06}-{device}"),
                    base,
                    module: w.module,
                    kind: w.kind,
                    record: w.id,
                    data: w.data,
                    schema: w.schema,
                },
                None,
            )?;
        }
        tx.commit().map_err(err)
    }

    /// Takes in changes from a file in Drive, and remembers that it was read. `part` is the file's
    /// number when it is one of ours. Returns how many changes were new here.
    pub fn merge(&mut self, changes: &[Change], part: i64, file: &str, seen: &Seen) -> Result<usize> {
        let tx = self.conn.transaction().map_err(err)?;
        let mut added = 0;
        for c in changes {
            added += apply(&tx, c, Some(part))?;
        }
        remember(&tx, file, seen)?;
        tx.commit().map_err(err)?;
        Ok(added)
    }

    pub fn seen(&self) -> Result<BTreeMap<String, Seen>> {
        self.note("seen")
    }

    /// Forgets files that match, so that they are read again.
    pub fn forget(&self, drop: impl Fn(&Seen) -> bool) -> Result<()> {
        let mut seen = self.seen()?;
        seen.retain(|_, s| !drop(s));
        self.set_note("seen", &seen)
    }

    /// How many changes are not in Drive yet.
    pub fn waiting(&self) -> Result<i64> {
        self.conn
            .query_row("SELECT count(*) FROM changes WHERE part IS NULL", [], |r| r.get(0))
            .map_err(err)
    }

    /// Modules with something to send, and modules that have files of ours, with their numbers.
    pub fn unsent_modules(&self) -> Result<Vec<String>> {
        self.column("SELECT DISTINCT module FROM changes WHERE part IS NULL ORDER BY module")
    }

    pub fn parts(&self) -> Result<Vec<(String, i64)>> {
        let mut q = self
            .conn
            .prepare("SELECT DISTINCT module, part FROM changes WHERE part > 0")
            .map_err(err)?;
        let rows = q.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).map_err(err)?;
        rows.collect::<std::result::Result<_, _>>().map_err(err)
    }

    /// Our file went missing from Drive, so its changes have to be sent again.
    pub fn lost_part(&self, module: &str, part: i64) -> Result<()> {
        self.conn
            .execute("UPDATE changes SET part = NULL WHERE module = ?1 AND part = ?2", params![module, part])
            .map(|_| ())
            .map_err(err)
    }

    /// What one file holds. `None` gives what is waiting to be sent.
    pub fn changes(&self, module: &str, part: Option<i64>) -> Result<Vec<Change>> {
        let mut q = self
            .conn
            .prepare("SELECT id, device, stamp, base, kind, record, data, schema FROM changes WHERE module = ?1 AND part IS ?2 ORDER BY stamp")
            .map_err(err)?;
        let rows = q
            .query_map(params![module, part], |r| {
                let data: Option<String> = r.get(6)?;
                Ok((
                    Change {
                        id: r.get(0)?,
                        device: r.get(1)?,
                        stamp: r.get(2)?,
                        base: r.get(3)?,
                        module: module.to_string(),
                        kind: r.get(4)?,
                        record: r.get(5)?,
                        data: None,
                        schema: r.get(7)?,
                    },
                    data,
                ))
            })
            .map_err(err)?;
        let mut out = Vec::new();
        for row in rows {
            let (mut c, data) = row.map_err(err)?;
            c.data = parse_data(data)?;
            out.push(c);
        }
        Ok(out)
    }

    /// Marks changes as being in one of our files.
    pub fn sent(&mut self, changes: &[Change], part: i64, file: &str, seen: &Seen) -> Result<()> {
        let tx = self.conn.transaction().map_err(err)?;
        for c in changes {
            tx.execute("UPDATE changes SET part = ?2 WHERE id = ?1", params![c.id, part])
                .map_err(err)?;
        }
        remember(&tx, file, seen)?;
        tx.commit().map_err(err)
    }

    /// Drops what this device had before it joined and that Drive does not have.
    pub fn drop_unsent(&mut self, up_to: &str) -> Result<()> {
        let tx = self.conn.transaction().map_err(err)?;
        tx.execute("DELETE FROM changes WHERE part IS NULL AND stamp <= ?1", [up_to])
            .map_err(err)?;
        tx.execute_batch(
            "DELETE FROM records;
             INSERT INTO records (module, kind, id, data, stamp, schema)
                SELECT module, kind, record, data, stamp, schema FROM changes c
                WHERE stamp = (SELECT max(o.stamp) FROM changes o WHERE o.module = c.module
                    AND o.kind = c.kind AND o.record = c.record);",
        )
        .map_err(err)?;
        tx.commit().map_err(err)
    }

    pub fn newest_stamp(&self) -> Result<String> {
        self.conn
            .query_row("SELECT coalesce(max(stamp), '') FROM changes", [], |r| r.get(0))
            .map_err(err)
    }

    /// Takes a module off this device, once everything in it has been sent.
    pub fn remove_module(&mut self, module: &str) -> Result<bool> {
        let tx = self.conn.transaction().map_err(err)?;
        let (all, unsent): (i64, i64) = tx
            .query_row(
                "SELECT count(*), count(*) - count(part) FROM changes WHERE module = ?1",
                [module],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(err)?;
        if all == 0 || unsent > 0 {
            return Ok(false);
        }
        tx.execute("DELETE FROM changes WHERE module = ?1", [module]).map_err(err)?;
        tx.execute("DELETE FROM records WHERE module = ?1", [module]).map_err(err)?;
        tx.commit().map_err(err)?;
        Ok(true)
    }

    pub fn entries(&self) -> Result<i64> {
        self.conn
            .query_row(
                "SELECT count(*) FROM records WHERE data IS NOT NULL AND module <> 'core'",
                [],
                |r| r.get(0),
            )
            .map_err(err)
    }

    fn column(&self, sql: &str) -> Result<Vec<String>> {
        let mut q = self.conn.prepare(sql).map_err(err)?;
        let rows = q.query_map([], |r| r.get(0)).map_err(err)?;
        rows.collect::<std::result::Result<_, _>>().map_err(err)
    }

    /// Entries that two devices changed without having seen each other's change, newest first.
    pub fn clashes(&self, since: i64) -> Result<Vec<Clash>> {
        // An edit that nothing builds on, and that is not the one that counts, lost to another.
        let mut q = self
            .conn
            .prepare(
                "SELECT c.stamp, c.module, c.kind, c.record, c.data, r.stamp, r.data, r.schema
                 FROM changes c JOIN records r
                    ON r.module = c.module AND r.kind = c.kind AND r.id = c.record
                 WHERE c.stamp < r.stamp AND c.stamp >= ?1 AND c.module <> 'core'
                    AND NOT EXISTS (SELECT 1 FROM changes n WHERE n.base = c.stamp
                        AND n.module = c.module AND n.kind = c.kind AND n.record = c.record)
                 ORDER BY c.stamp DESC",
            )
            .map_err(err)?;
        type Row = (String, String, String, String, Option<String>, String, Option<String>, i64);
        let rows = q
            .query_map([format!("{since:015}")], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?))
            })
            .map_err(err)?;
        let mut out = Vec::new();
        for row in rows {
            let (stamp, module, kind, record, data, now_stamp, now_data, schema): Row = row.map_err(err)?;
            let now = parse_data(now_data)?;
            let lost = parse_data(data)?;
            let other = if lost != now {
                Some(version(&stamp, lost))
            } else {
                // The lost edit was brought back, so offer the one it replaced.
                self.replaced(&stamp, &now_stamp)?
            };
            if let Some(other) = other {
                let now = version(&now_stamp, now);
                out.push(Clash { module, kind, record, schema, now, other });
            }
        }
        Ok(out)
    }

    /// The version that counted before the lost edit was taken back. When both devices simply made
    /// the same edit there is none, because then the version before is older than the lost edit.
    fn replaced(&self, lost: &str, now: &str) -> Result<Option<Version>> {
        self.conn
            .query_row(
                "SELECT stamp, data FROM changes
                 WHERE stamp = (SELECT base FROM changes WHERE stamp = ?1) AND stamp > ?2",
                [now, lost],
                |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?)),
            )
            .optional()
            .map_err(err)?
            .map(|(stamp, data)| Ok(version(&stamp, parse_data(data)?)))
            .transpose()
    }

    pub fn backups_dir(&self) -> &Path {
        &self.backups
    }

    pub fn backup(&self, reason: &str) -> Result<BackupInfo> {
        let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
        // Several in one second are numbered in order, with zeros so that names sort correctly.
        // Counting from the highest avoids reusing a number freed by tidying.
        let base = format!("lifeos-{stamp}-{reason}.");
        let last = self
            .list_backups()?
            .iter()
            .filter_map(|b| b.name.strip_prefix(&base)?.strip_suffix(".db")?.parse::<u32>().ok())
            .max()
            .unwrap_or(0);
        let name = format!("{base}{:03}.db", last + 1);
        let path = self.backups.join(&name);
        self.conn
            .execute("VACUUM INTO ?1", [path.to_string_lossy()])
            .map_err(err)?;
        self.prune(reason)?;
        self.list_backups()?
            .into_iter()
            .find(|b| b.name == name)
            .ok_or_else(|| "The backup file could not be found after saving it.".into())
    }

    pub fn daily_backup(&self) -> Result<()> {
        let today = chrono::Local::now().format("%Y-%m-%d").to_string();
        let done = self
            .list_backups()?
            .iter()
            .any(|b| b.reason == "daily" && b.taken.starts_with(&today));
        if !done {
            self.backup("daily")?;
        }
        Ok(())
    }

    /// Newest first.
    pub fn list_backups(&self) -> Result<Vec<BackupInfo>> {
        let mut out = Vec::new();
        for entry in std::fs::read_dir(&self.backups).map_err(err)? {
            let entry = entry.map_err(err)?;
            let name = entry.file_name().to_string_lossy().to_string();
            if let Some((taken, reason)) = parse_backup(&name) {
                let bytes = entry.metadata().map_err(err)?.len();
                out.push(BackupInfo { name, reason, taken, bytes });
            }
        }
        out.sort_by(|a, b| (&b.taken, &b.name).cmp(&(&a.taken, &a.name)));
        Ok(out)
    }

    fn prune(&self, reason: &str) -> Result<()> {
        let keep = if reason == "daily" { KEEP_DAILY } else { KEEP_OTHER };
        for old in self
            .list_backups()?
            .iter()
            .filter(|b| b.reason == reason)
            .skip(keep)
        {
            std::fs::remove_file(self.backups.join(&old.name)).map_err(err)?;
        }
        Ok(())
    }

    fn open_backup(&self, name: &str) -> Result<Connection> {
        if !self.list_backups()?.iter().any(|b| b.name == name) {
            return Err("That backup no longer exists.".into());
        }
        let source =
            Connection::open_with_flags(self.backups.join(name), OpenFlags::SQLITE_OPEN_READ_ONLY)
                .map_err(err)?;
        let check: String = source
            .query_row("PRAGMA integrity_check", [], |r| r.get(0))
            .map_err(|_| "That backup file is damaged, so nothing was changed.".to_string())?;
        if check != "ok" {
            return Err("That backup file is damaged, so nothing was changed.".into());
        }
        let version = user_version(&source)?;
        if version == 0 || version > DB_VERSION {
            return Err("That backup is from a different version of Life OS, so nothing was changed.".into());
        }
        Ok(source)
    }

    /// Brings the entries of a backup back, after backing up the current data first. They are
    /// written as new edits, so syncing takes them to the other devices instead of undoing them.
    pub fn restore(&mut self, name: &str, leave: &[String]) -> Result<()> {
        let source = self.open_backup(name)?;
        self.backup("before-restore")?;
        let mut now: BTreeMap<_, _> = self
            .records()?
            .into_iter()
            .map(|r| ((r.module.clone(), r.kind.clone(), r.id.clone()), r))
            .collect();
        let mut writes = Vec::new();
        for r in live_records(&source)? {
            let same = now
                .remove(&(r.module.clone(), r.kind.clone(), r.id.clone()))
                .is_some_and(|n| n.data == r.data && n.schema == r.schema);
            if !same {
                writes.push(Write { module: r.module, kind: r.kind, id: r.id, data: Some(r.data), schema: r.schema });
            }
        }
        // Whatever is left was added after the backup.
        writes.extend(now.into_values().map(|r| Write {
            module: r.module, kind: r.kind, id: r.id, data: None, schema: r.schema,
        }));
        writes.retain(|w| !leave.contains(&w.module));
        self.save(writes)
    }

    /// Replaces the whole file with a backup. Only for going back a version, when the current
    /// file may be in a format this version can't read.
    pub fn replace(&mut self, name: &str) -> Result<()> {
        let source = self.open_backup(name)?;
        self.backup("before-restore")?;
        {
            let job = Backup::new(&source, &mut self.conn).map_err(err)?;
            job.run_to_completion(500, Duration::from_millis(5), None)
                .map_err(err)?;
        }
        self.migrate()?;
        // The log has gone back in time, so carry on as a new device and send it all again.
        self.become_new_device()
    }
}

fn put_meta(conn: &Connection, key: &str, value: &str) -> Result<()> {
    conn.execute(
        "INSERT INTO meta (key, value) VALUES (?1, ?2)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        [key, value],
    )
    .map(|_| ())
    .map_err(err)
}

/// A file in Drive as it was when we last read or wrote it.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Seen {
    pub md5: String,
    pub module: String,
}

fn remember(conn: &Connection, file: &str, seen: &Seen) -> Result<()> {
    let text: Option<String> = conn
        .query_row("SELECT value FROM meta WHERE key = 'seen'", [], |r| r.get(0))
        .optional()
        .map_err(err)?;
    let mut all: BTreeMap<String, Seen> = match text {
        Some(t) => serde_json::from_str(&t).map_err(err)?,
        None => BTreeMap::new(),
    };
    all.insert(file.to_string(), seen.clone());
    put_meta(conn, "seen", &serde_json::to_string(&all).map_err(err)?)
}

fn parse_data(data: Option<String>) -> Result<Option<Value>> {
    data.map(|d| serde_json::from_str(&d).map_err(err)).transpose()
}

fn version(stamp: &str, data: Option<Value>) -> Version {
    let mut parts = stamp.splitn(3, '-');
    let at = parts.next().and_then(|p| p.parse().ok()).unwrap_or(0);
    Version { data, device: parts.nth(1).unwrap_or("").to_string(), at }
}

/// Folds SQLite's side files into the main file, so that it can be moved on its own.
pub fn settle(file: &Path) -> Result<()> {
    let conn = Connection::open(file).map_err(err)?;
    conn.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(()))
        .map_err(err)
}

fn live_records(conn: &Connection) -> Result<Vec<Record>> {
    let mut q = conn
        .prepare("SELECT module, kind, id, data, schema FROM records WHERE data IS NOT NULL ORDER BY module, kind, id")
        .map_err(err)?;
    let rows = q
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, i64>(4)?,
            ))
        })
        .map_err(err)?;
    let mut out = Vec::new();
    for row in rows {
        let (module, kind, id, data, schema) = row.map_err(err)?;
        let data = serde_json::from_str(&data).map_err(err)?;
        out.push(Record { module, kind, id, data, schema });
    }
    Ok(out)
}

fn user_version(conn: &Connection) -> Result<i64> {
    conn.query_row("PRAGMA user_version", [], |r| r.get(0))
        .map_err(err)
}

fn parse_stamp(s: &str) -> Option<(i64, i64)> {
    let mut parts = s.splitn(3, '-');
    Some((parts.next()?.parse().ok()?, parts.next()?.parse().ok()?))
}

fn parse_backup(name: &str) -> Option<(String, String)> {
    let rest = name.strip_prefix("lifeos-")?.strip_suffix(".db")?;
    let mut parts = rest.splitn(3, '-');
    let (d, t, reason) = (parts.next()?, parts.next()?, parts.next()?);
    let digits = |s: &str, n: usize| s.len() == n && s.bytes().all(|b| b.is_ascii_digit());
    if !digits(d, 8) || !digits(t, 6) {
        return None;
    }
    let taken = format!(
        "{}-{}-{}T{}:{}:{}",
        &d[..4], &d[4..6], &d[6..], &t[..2], &t[2..4], &t[4..]
    );
    Some((taken, reason.split('.').next()?.to_string()))
}

/// Safe to repeat. Returns 1 if the change was new here.
fn apply(conn: &Connection, c: &Change, part: Option<i64>) -> Result<usize> {
    let data = c.data.as_ref().map(|d| d.to_string());
    let added = conn
        .execute(
            "INSERT INTO changes (id, device, stamp, base, module, kind, record, data, schema, part)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10) ON CONFLICT (id) DO NOTHING",
            params![c.id, c.device, c.stamp, c.base, c.module, c.kind, c.record, data, c.schema, part],
        )
        .map_err(err)?;
    if added > 0 {
        conn.execute(
            "INSERT INTO records (module, kind, id, data, stamp, schema) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT (module, kind, id) DO UPDATE
             SET data = excluded.data, stamp = excluded.stamp, schema = excluded.schema
             WHERE excluded.stamp > records.stamp",
            params![c.module, c.kind, c.record, data, c.stamp, c.schema],
        )
        .map_err(err)?;
    } else if part.is_some() {
        // It is in Drive after all, so it need not be sent.
        conn.execute("UPDATE changes SET part = ?2 WHERE id = ?1 AND part IS NULL", params![c.id, part])
            .map_err(err)?;
    }
    Ok(added)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn temp() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lifeos-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn w(id: &str, data: Option<Value>) -> Write {
        Write { module: "discipline".into(), kind: "habit".into(), id: id.into(), data, schema: 1 }
    }

    #[test]
    fn keeps_data_after_reopening_and_hides_deleted() {
        let dir = temp();
        {
            let mut db = Db::open(&dir).unwrap();
            db.save(vec![w("a", Some(json!({"n": 1}))), w("b", Some(json!({"n": 2})))]).unwrap();
            db.save(vec![w("a", None)]).unwrap();
        }
        let db = Db::open(&dir).unwrap();
        let all = db.records().unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].id, "b");
        assert_eq!(db.changes("discipline", None).unwrap().len(), 3);
    }

    /// What syncing does, without Drive: hands everything one device made to another.
    fn hand_over(from: &Db, to: &mut Db) {
        let seen = Seen { md5: String::new(), module: "discipline".into() };
        let mut all = from.changes("discipline", None).unwrap();
        all.reverse(); // the order must not matter
        to.merge(&all, 0, "file", &seen).unwrap();
        to.merge(&all, 0, "file", &seen).unwrap(); // repeating is harmless
    }

    #[test]
    fn devices_agree_and_clashes_are_listed_once() {
        let (mut a, mut b) = (Db::open(&temp()).unwrap(), Db::open(&temp()).unwrap());
        a.save_at(vec![w("x", Some(json!("first"))), w("z", Some(json!(1)))], 500).unwrap();
        hand_over(&a, &mut b);
        a.save_at(vec![w("x", Some(json!("from a"))), w("z", None)], 1_000).unwrap();
        b.save_at(vec![w("x", Some(json!("from b"))), w("z", Some(json!(2)))], 2_000).unwrap();
        a.save_at(vec![w("y", Some(json!("only a")))], 3_000).unwrap();
        hand_over(&b, &mut a);
        hand_over(&a, &mut b);
        assert_eq!(a.records().unwrap(), b.records().unwrap());
        assert_eq!(a.records().unwrap()[0].data, json!("from b"));
        for db in [&a, &b] {
            let c = db.clashes(0).unwrap();
            assert_eq!(c.len(), 2);
            let x = c.iter().find(|c| c.record == "x").unwrap();
            assert_eq!((x.now.data.clone(), x.other.data.clone()), (Some(json!("from b")), Some(json!("from a"))));
            assert_eq!(x.other.device, a.device);
            assert_eq!(x.other.at, 1_000);
            assert_eq!(c.iter().find(|c| c.record == "z").unwrap().other.data, None);
        }
        // Taking the older one back swaps the two, and can be reversed.
        a.save_at(vec![w("x", Some(json!("from a")))], 4_000).unwrap();
        let c = a.clashes(0).unwrap();
        let x: Vec<_> = c.iter().filter(|c| c.record == "x").collect();
        assert_eq!(x.len(), 1);
        assert_eq!(x[0].other.data, Some(json!("from b")));
        assert!(a.clashes(1_500).unwrap().is_empty());
    }

    #[test]
    fn the_same_edit_on_both_is_no_clash() {
        let (mut a, mut b) = (Db::open(&temp()).unwrap(), Db::open(&temp()).unwrap());
        a.save_at(vec![w("x", Some(json!("first")))], 500).unwrap();
        hand_over(&a, &mut b);
        a.save_at(vec![w("x", Some(json!("same")))], 1_000).unwrap();
        b.save_at(vec![w("x", Some(json!("same")))], 2_000).unwrap();
        hand_over(&b, &mut a);
        assert!(a.clashes(0).unwrap().is_empty());
    }

    #[test]
    fn data_from_version_1_is_upgraded() {
        let dir = temp();
        std::fs::create_dir_all(dir.join("backups")).unwrap();
        {
            let conn = Connection::open(dir.join("lifeos.db")).unwrap();
            conn.execute_batch(
                r#"CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
                 CREATE TABLE changes (id TEXT PRIMARY KEY, device TEXT NOT NULL, seq INTEGER NOT NULL,
                    stamp TEXT NOT NULL, module TEXT NOT NULL, kind TEXT NOT NULL,
                    record TEXT NOT NULL, data TEXT, schema INTEGER NOT NULL, UNIQUE (device, seq));
                 CREATE INDEX changes_record ON changes (module, kind, record, stamp);
                 CREATE TABLE records (module TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL,
                    data TEXT, stamp TEXT NOT NULL, schema INTEGER NOT NULL, PRIMARY KEY (module, kind, id));
                 INSERT INTO meta VALUES ('device', 'd');
                 INSERT INTO changes VALUES ('1','d',1,'000000000000001-000000-d','m','k','x','1',1),
                    ('2','d',2,'000000000000002-000000-d','m','k','x','2',1);
                 INSERT INTO records VALUES ('m','k','x','2','000000000000002-000000-d',1);
                 PRAGMA user_version = 1;"#,
            )
            .unwrap();
        }
        let db = Db::open(&dir).unwrap();
        assert_eq!(db.records().unwrap()[0].data, json!(2));
        let log = db.changes("m", None).unwrap();
        assert_eq!(log[0].base, None);
        assert_eq!(log[1].base.as_ref(), Some(&log[0].stamp));
        assert!(db.clashes(0).unwrap().is_empty());
        assert_eq!(db.list_backups().unwrap()[0].reason, "before-upgrade");
    }

    #[test]
    fn newest_edit_wins_even_if_the_clock_goes_back() {
        let mut db = Db::open(&temp()).unwrap();
        db.save_at(vec![w("x", Some(json!(1)))], 5_000).unwrap();
        db.save_at(vec![w("x", Some(json!(2)))], 1_000).unwrap();
        assert_eq!(db.records().unwrap()[0].data, json!(2));
    }

    #[test]
    fn restore_brings_data_back_and_keeps_a_way_to_undo() {
        let (mut db, mut other) = (Db::open(&temp()).unwrap(), Db::open(&temp()).unwrap());
        db.save(vec![w("x", Some(json!("old"))), w("gone", Some(json!(1)))]).unwrap();
        let first = db.backup("manual").unwrap();
        db.save(vec![w("x", Some(json!("new"))), w("gone", None), w("added", Some(json!(1)))]).unwrap();
        let before = db.records().unwrap();
        hand_over(&db, &mut other);
        db.restore(&first.name, &[]).unwrap();
        let back = db.records().unwrap();
        assert_eq!(back.iter().map(|r| r.id.as_str()).collect::<Vec<_>>(), ["gone", "x"]);
        assert_eq!(back[1].data, json!("old"));
        // The other devices go back too, instead of undoing it.
        hand_over(&db, &mut other);
        assert_eq!(other.records().unwrap(), back);
        let undo = db.list_backups().unwrap().into_iter().find(|b| b.reason == "before-restore").unwrap();
        db.restore(&undo.name, &[]).unwrap();
        assert_eq!(db.records().unwrap(), before);
    }

    #[test]
    fn going_back_a_version_replaces_everything_and_starts_a_new_device() {
        let mut db = Db::open(&temp()).unwrap();
        db.save(vec![w("x", Some(json!("old")))]).unwrap();
        let first = db.backup("before-update").unwrap();
        let device = db.device.clone();
        db.save(vec![w("x", Some(json!("new")))]).unwrap();
        db.replace(&first.name).unwrap();
        assert_eq!(db.records().unwrap()[0].data, json!("old"));
        assert_ne!(db.device, device);
    }

    #[test]
    fn damaged_or_unknown_backups_change_nothing() {
        let mut db = Db::open(&temp()).unwrap();
        db.save(vec![w("x", Some(json!(1)))]).unwrap();
        let bad = "lifeos-20260101-000000-manual.db";
        std::fs::write(db.backups.join(bad), b"not a database, just some text that is long enough").unwrap();
        assert!(db.restore(bad, &[]).is_err());
        assert!(db.restore("..\\lifeos.db", &[]).is_err());
        assert_eq!(db.records().unwrap()[0].data, json!(1));
    }

    #[test]
    fn old_backups_are_tidied_but_only_of_the_same_kind() {
        let db = Db::open(&temp()).unwrap();
        db.backup("daily").unwrap();
        for _ in 0..13 {
            db.backup("manual").unwrap();
        }
        let all = db.list_backups().unwrap();
        assert_eq!(all.iter().filter(|b| b.reason == "manual").count(), KEEP_OTHER);
        assert_eq!(all.iter().filter(|b| b.reason == "daily").count(), 1);
    }

    #[test]
    fn refuses_data_from_a_newer_app() {
        let dir = temp();
        Db::open(&dir).unwrap().conn.pragma_update(None, "user_version", 99).unwrap();
        assert!(Db::open(&dir).is_err());
    }
}
