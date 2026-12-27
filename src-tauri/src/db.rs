//! Storage core. One SQLite file per device.
//!
//! Every save is appended to `changes`, a log that is never edited. `records` holds the newest
//! version of each record and can always be rebuilt from the log. To sync, devices only need to
//! swap log entries: `apply` is safe to repeat and gives the same result in any order.

use rusqlite::{backup::Backup, params, Connection, OpenFlags, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// Raise this, and add a step to `migrate`, whenever the tables change.
const DB_VERSION: i64 = 1;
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
    pub seq: i64,
    /// Sorts by time, then counter, then device, so every device picks the same winner.
    pub stamp: String,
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

    fn new_device(&self) -> Result<String> {
        let id = uuid::Uuid::new_v4().simple().to_string();
        self.conn
            .execute(
                "INSERT INTO meta (key, value) VALUES ('device', ?1)
                 ON CONFLICT (key) DO UPDATE SET value = excluded.value",
                [&id],
            )
            .map_err(err)?;
        Ok(id)
    }

    /// Everything that has not been deleted.
    pub fn records(&self) -> Result<Vec<Record>> {
        let mut q = self
            .conn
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
        let mut seq: i64 = tx
            .query_row(
                "SELECT coalesce(max(seq), 0) FROM changes WHERE device = ?1",
                [&device],
                |r| r.get(0),
            )
            .map_err(err)?;
        // A clock that was set back must never make a new edit look older than an earlier one.
        let (mut ms, mut n) = last.as_deref().and_then(parse_stamp).unwrap_or((0, 0));
        for w in writes {
            seq += 1;
            if now > ms {
                (ms, n) = (now, 0);
            } else {
                n += 1;
            }
            apply(
                &tx,
                &Change {
                    id: uuid::Uuid::new_v4().simple().to_string(),
                    device: device.clone(),
                    seq,
                    stamp: format!("{ms:015}-{n:06}-{device}"),
                    module: w.module,
                    kind: w.kind,
                    record: w.id,
                    data: w.data,
                    schema: w.schema,
                },
            )?;
        }
        tx.commit().map_err(err)
    }

    /// Takes in changes made on another device. Used by syncing in a later stage.
    #[allow(dead_code)]
    pub fn merge(&mut self, changes: &[Change]) -> Result<()> {
        let tx = self.conn.transaction().map_err(err)?;
        for c in changes {
            apply(&tx, c)?;
        }
        tx.commit().map_err(err)
    }

    /// Changes from one device after a given point, ready to hand to another device.
    #[allow(dead_code)]
    pub fn changes_since(&self, device: &str, seq: i64) -> Result<Vec<Change>> {
        let mut q = self
            .conn
            .prepare("SELECT id, device, seq, stamp, module, kind, record, data, schema FROM changes WHERE device = ?1 AND seq > ?2 ORDER BY seq")
            .map_err(err)?;
        let rows = q
            .query_map(params![device, seq], |r| {
                let data: Option<String> = r.get(7)?;
                Ok((
                    Change {
                        id: r.get(0)?,
                        device: r.get(1)?,
                        seq: r.get(2)?,
                        stamp: r.get(3)?,
                        module: r.get(4)?,
                        kind: r.get(5)?,
                        record: r.get(6)?,
                        data: None,
                        schema: r.get(8)?,
                    },
                    data,
                ))
            })
            .map_err(err)?;
        let mut out = Vec::new();
        for row in rows {
            let (mut c, data) = row.map_err(err)?;
            c.data = match data {
                Some(d) => Some(serde_json::from_str(&d).map_err(err)?),
                None => None,
            };
            out.push(c);
        }
        Ok(out)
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

    /// Replaces the current data with a backup, after backing up the current data first.
    pub fn restore(&mut self, name: &str) -> Result<()> {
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
        self.backup("before-restore")?;
        {
            let job = Backup::new(&source, &mut self.conn).map_err(err)?;
            job.run_to_completion(500, Duration::from_millis(5), None)
                .map_err(err)?;
        }
        self.migrate()?;
        // The log has gone back in time, so carry on as a new device. Otherwise new entries
        // would reuse numbers that other devices have already seen.
        self.device = self.new_device()?;
        Ok(())
    }
}

/// Folds SQLite's side files into the main file, so that it can be moved on its own.
pub fn settle(file: &Path) -> Result<()> {
    let conn = Connection::open(file).map_err(err)?;
    conn.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(()))
        .map_err(err)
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

fn apply(conn: &Connection, c: &Change) -> Result<()> {
    let data = c.data.as_ref().map(|d| d.to_string());
    let added = conn
        .execute(
            "INSERT INTO changes (id, device, seq, stamp, module, kind, record, data, schema)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9) ON CONFLICT (id) DO NOTHING",
            params![c.id, c.device, c.seq, c.stamp, c.module, c.kind, c.record, data, c.schema],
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
    }
    Ok(())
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
        assert_eq!(db.changes_since(&db.device, 0).unwrap().len(), 3);
    }

    #[test]
    fn devices_agree_whatever_order_changes_arrive() {
        let (mut a, mut b) = (Db::open(&temp()).unwrap(), Db::open(&temp()).unwrap());
        a.save_at(vec![w("x", Some(json!("from a")))], 1_000).unwrap();
        b.save_at(vec![w("x", Some(json!("from b")))], 2_000).unwrap();
        a.save_at(vec![w("y", Some(json!("only a")))], 3_000).unwrap();
        let from_a = a.changes_since(&a.device, 0).unwrap();
        let from_b = b.changes_since(&b.device, 0).unwrap();
        a.merge(&from_b).unwrap();
        let mut backwards = from_a.clone();
        backwards.reverse();
        b.merge(&backwards).unwrap();
        b.merge(&from_a).unwrap(); // repeating is harmless
        assert_eq!(a.records().unwrap(), b.records().unwrap());
        assert_eq!(a.records().unwrap()[0].data, json!("from b"));
        // The edit that lost is still in the history.
        assert_eq!(a.changes_since(&a.device, 0).unwrap()[0].data, Some(json!("from a")));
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
        let mut db = Db::open(&temp()).unwrap();
        db.save(vec![w("x", Some(json!("old")))]).unwrap();
        let first = db.backup("manual").unwrap();
        let device = db.device.clone();
        db.save(vec![w("x", Some(json!("new")))]).unwrap();
        db.restore(&first.name).unwrap();
        assert_eq!(db.records().unwrap()[0].data, json!("old"));
        assert_ne!(db.device, device);
        let undo = db.list_backups().unwrap().into_iter().find(|b| b.reason == "before-restore").unwrap();
        db.restore(&undo.name).unwrap();
        assert_eq!(db.records().unwrap()[0].data, json!("new"));
        db.save(vec![w("x", Some(json!("after")))]).unwrap();
        assert_eq!(db.records().unwrap()[0].data, json!("after"));
    }

    #[test]
    fn damaged_or_unknown_backups_change_nothing() {
        let mut db = Db::open(&temp()).unwrap();
        db.save(vec![w("x", Some(json!(1)))]).unwrap();
        let bad = "lifeos-20260101-000000-manual.db";
        std::fs::write(db.backups.join(bad), b"not a database, just some text that is long enough").unwrap();
        assert!(db.restore(bad).is_err());
        assert!(db.restore("..\\lifeos.db").is_err());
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
