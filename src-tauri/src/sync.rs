//! Syncing through a folder that every device can reach, which is Google Drive (`google.rs`).
//!
//! The files, all JSON, in a folder called "Life OS":
//! - `device-<device>.json` is a `Device`: its name, when it last synced and what it keeps.
//! - `changes-<device>-<module>-<number>.json` is a `Changes`: entries from that device's log.
//! - `steps.txt` is written by an iPhone shortcut and is not part of syncing (`steps.rs`).
//!
//! A device only ever writes its own files, so two devices never write the same one, and nothing
//! here depends on Windows. To take part, read every `changes` file and keep the entry with the
//! highest `stamp` for each record. When `format` is higher than you know, leave the file alone.

use crate::db::{Change, Db, Seen};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::sync::Mutex;

const FORMAT: i64 = 1;
/// A file this big is finished, and the next change starts a new one.
const FULL: usize = 200_000;
/// How often the last sync time is written when nothing else changed, in milliseconds.
const HELLO: i64 = 10 * 60_000;

#[derive(Debug, Clone, PartialEq)]
pub enum Trouble {
    Offline,
    /// Google no longer accepts the saved sign-in.
    SignIn,
    /// Google Drive has no space left.
    Full,
    Other(String),
}

impl From<String> for Trouble {
    fn from(text: String) -> Self {
        Trouble::Other(text)
    }
}

pub type Result<T> = std::result::Result<T, Trouble>;
pub type Shared = Mutex<std::result::Result<Db, String>>;

#[derive(Debug, Clone)]
pub struct File {
    pub id: String,
    pub name: String,
    pub md5: String,
}

/// The folder. Kept apart from Google so that the rules below can be tested without it.
#[allow(async_fn_in_trait)]
pub trait Remote {
    async fn list(&self) -> Result<Vec<File>>;
    async fn get(&self, id: &str) -> Result<Vec<u8>>;
    /// Writes over a file, or makes a new one when there is no id.
    async fn put(&self, id: Option<&str>, name: &str, body: Vec<u8>) -> Result<File>;
}

/// What one device asks of another, which carries it out itself.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Ask {
    pub name: String,
    pub skip: Vec<String>,
    pub at: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Device {
    pub format: i64,
    pub id: String,
    pub name: String,
    pub app: String,
    pub joined: i64,
    pub synced: i64,
    /// Modules it does not keep.
    pub skip: Vec<String>,
    /// Names it had in the log before, for example before it signed out and in again.
    pub was: Vec<String>,
    /// When it last took over an `Ask`, or was changed on the device itself.
    pub asked: i64,
    pub asks: BTreeMap<String, Ask>,
    /// Devices that have to stop syncing.
    pub removed: Vec<String>,
    /// It signed out.
    pub left: bool,
}

#[derive(Serialize, Deserialize)]
struct Changes {
    format: i64,
    device: String,
    module: String,
    changes: Vec<Change>,
}

/// Everything this device remembers about syncing, except the sign-in key.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Config {
    pub on: bool,
    pub account: String,
    pub name: String,
    pub joined: i64,
    pub was: Vec<String>,
    pub skip: Vec<String>,
    pub asked: i64,
    pub asks: BTreeMap<String, Ask>,
    pub removed: Vec<String>,
    /// Leave out what this device had up to this stamp, once Drive has been read.
    pub drop_up_to: Option<String>,
    /// Our device file has something new to say.
    pub dirty: bool,
    /// When our device file was last written. 0 is never.
    pub hello: i64,
    pub last: i64,
    /// The device files of the others, by file id.
    pub others: BTreeMap<String, Other>,
    /// Drive has files from a newer version of the app.
    pub newer: bool,
    /// Another device removed this one.
    pub gone: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Other {
    pub md5: String,
    pub device: Device,
}

impl Config {
    /// The other devices as they should be shown.
    pub fn devices(&self, me: &str) -> Vec<Device> {
        let all: Vec<&Device> = self.others.values().map(|o| &o.device).filter(|d| d.id != me).collect();
        let replaced = |d: &Device| {
            (self.was.contains(&d.id) && d.synced <= self.joined)
                || all.iter().any(|e| e.was.contains(&d.id) && d.synced <= e.joined)
        };
        let removed = |id: &String| self.removed.contains(id) || all.iter().any(|e| e.removed.contains(id));
        let mut out: Vec<Device> = all
            .iter()
            .filter(|d| !d.left && !replaced(d) && !removed(&d.id))
            .map(|d| {
                let mut d = (*d).clone();
                let asks = all.iter().filter_map(|e| e.asks.get(&d.id)).chain(self.asks.get(&d.id));
                if let Some(ask) = asks.max_by_key(|a| a.at).filter(|a| a.at > d.asked) {
                    d.name = ask.name.clone();
                    d.skip = ask.skip.clone();
                }
                d
            })
            .collect();
        out.sort_by(|a, b| b.synced.cmp(&a.synced));
        out
    }
}

pub fn with<T>(db: &Shared, job: impl FnOnce(&mut Db) -> std::result::Result<T, String>) -> std::result::Result<T, String> {
    let mut guard = db.lock().map_err(|e| e.to_string())?;
    job(guard.as_mut().map_err(|e| e.clone())?)
}

pub fn config(db: &Shared) -> std::result::Result<Config, String> {
    with(db, |d| d.note("sync"))
}

/// The one way to change the notes, so that a sync that is running can't write old ones back.
pub fn edit<T>(db: &Shared, change: impl FnOnce(&mut Config) -> T) -> std::result::Result<T, String> {
    with(db, |d| {
        let mut c: Config = d.note("sync")?;
        let out = change(&mut c);
        d.set_note("sync", &c)?;
        Ok(out)
    })
}

pub fn now() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

enum Kind {
    Device(String),
    Changes { device: String, module: String, part: i64 },
}

fn kind(name: &str) -> Option<Kind> {
    let name = name.strip_suffix(".json")?;
    if let Some(id) = name.strip_prefix("device-") {
        return Some(Kind::Device(id.into()));
    }
    let (device, rest) = name.strip_prefix("changes-")?.split_once('-')?;
    let (module, part) = rest.rsplit_once('-')?;
    Some(Kind::Changes { device: device.into(), module: module.into(), part: part.parse().ok().filter(|p| *p > 0)? })
}

/// Reads a file of ours. `None` means it comes from a newer version of the app.
fn read<T: serde::de::DeserializeOwned>(file: &File, body: &[u8]) -> Result<Option<T>> {
    let broken = |_| Trouble::Other(format!("The file {} in Google Drive could not be read.", file.name));
    let value: serde_json::Value = serde_json::from_slice(body).map_err(broken)?;
    match value.get("format").and_then(|f| f.as_i64()) {
        Some(f) if f > FORMAT => Ok(None),
        _ => serde_json::from_value(value).map(Some).map_err(broken),
    }
}

#[derive(Debug, Default, PartialEq)]
pub struct Report {
    /// Entries on this device may have changed.
    pub changed: bool,
    /// Another device removed this one, so syncing has to stop.
    pub removed: bool,
}

/// Who was here before, to show when a new device signs in.
pub async fn look<R: Remote>(remote: &R) -> Result<Option<(String, i64)>> {
    let mut c = Config::default();
    let mut any = false;
    for f in remote.list().await? {
        match kind(&f.name) {
            Some(Kind::Device(_)) => {
                if let Some(device) = read::<Device>(&f, &remote.get(&f.id).await?)? {
                    c.others.insert(f.id, Other { md5: f.md5, device });
                }
            }
            Some(Kind::Changes { .. }) => any = true,
            None => {}
        }
    }
    let newest = c.devices("").into_iter().next().map(|d| (d.name, d.synced));
    Ok(newest.or(any.then(|| (String::new(), 0))))
}

/// One round: fetch what others wrote, then send what is waiting here. It can stop anywhere and
/// be repeated: a change counts as sent only after Drive has confirmed the file it is in.
pub async fn round<R: Remote>(db: &Shared, remote: &R, app: &str) -> Result<Report> {
    let mut report = Report::default();
    let mut unreadable = None;
    let mut newer = false;
    let files = remote.list().await?;
    let me = with(db, |d| Ok(d.device().to_string()))?;

    // The folder was deleted, or this is another account: put our copy back.
    let posted = config(db)?.hello > 0;
    if posted && !files.iter().any(|f| matches!(kind(&f.name), Some(Kind::Device(id)) if id == me)) {
        with(db, |d| {
            d.send_everything_again()?;
            d.forget(|_| true)
        })?;
        edit(db, |c| c.hello = 0)?;
    }
    for (module, part) in with(db, |d| d.parts())? {
        let there = files.iter().any(|f| {
            matches!(kind(&f.name), Some(Kind::Changes { device, module: m, part: p }) if device == me && m == module && p == part)
        });
        if !there {
            with(db, |d| d.lost_part(&module, part))?;
        }
    }

    // What the other devices say about themselves, and ask of this one.
    let mut others = config(db)?.others;
    others.retain(|id, _| files.iter().any(|f| f.id == *id));
    for f in &files {
        let Some(Kind::Device(id)) = kind(&f.name) else { continue };
        if id == me || others.get(&f.id).is_some_and(|o| o.md5 == f.md5) {
            continue;
        }
        match read::<Device>(f, &remote.get(&f.id).await?) {
            Ok(Some(device)) => {
                others.insert(f.id.clone(), Other { md5: f.md5.clone(), device });
            }
            Ok(None) => newer = true,
            Err(e) => unreadable = Some(e),
        }
    }
    let removed = others.values().any(|o| o.device.removed.contains(&me));
    let skip = edit(db, |c| {
        let ask = others.values().filter_map(|o| o.device.asks.get(&me)).max_by_key(|a| a.at);
        if let Some(ask) = ask.filter(|a| a.at > c.asked) {
            c.name = ask.name.clone();
            c.skip = ask.skip.clone();
            c.asked = ask.at;
            c.dirty = true;
        }
        c.others = others;
        c.skip.clone()
    })?;
    if removed {
        report.removed = true;
        return Ok(report);
    }

    // Fetch. A module this device does not keep is never downloaded.
    let seen = with(db, |d| d.seen())?;
    for f in &files {
        let Some(Kind::Changes { device, module, part }) = kind(&f.name) else { continue };
        if skip.contains(&module) || seen.get(&f.id).is_some_and(|s| s.md5 == f.md5) {
            continue;
        }
        match read::<Changes>(f, &remote.get(&f.id).await?) {
            Ok(Some(body)) => {
                let part = if device == me { part } else { 0 };
                let mark = Seen { md5: f.md5.clone(), module: module.clone() };
                let changes: Vec<Change> = body.changes.into_iter().filter(|c| c.module == module).collect();
                report.changed |= with(db, |d| d.merge(&changes, part, &f.id, &mark))? > 0;
            }
            Ok(None) => newer = true,
            Err(e) => unreadable = Some(e),
        }
    }
    if let Some(stamp) = config(db)?.drop_up_to {
        if let Some(e) = unreadable {
            return Err(e);
        }
        with(db, |d| d.drop_unsent(&stamp))?;
        edit(db, |c| c.drop_up_to = None)?;
        report.changed = true;
    }

    // Send.
    let mut sent = false;
    for module in with(db, |d| d.unsent_modules())? {
        send(db, remote, &files, &me, &module).await?;
        sent = true;
    }
    for module in config(db)?.skip {
        if with(db, |d| d.remove_module(&module))? {
            report.changed = true;
        }
        with(db, |d| d.forget(|s| s.module == module))?;
    }

    // Say hello last, so that the time in it means that everything before it arrived.
    let at = now();
    let c = edit(db, |c| {
        let before = c.clone();
        c.newer = newer;
        c.last = at;
        c.dirty = false;
        before
    })?;
    if c.dirty || sent || report.changed || at - c.hello >= HELLO {
        let old = files.iter().find(|f| matches!(kind(&f.name), Some(Kind::Device(id)) if id == me));
        let result = hello(remote, old, &c, &me, app, at, false).await;
        edit(db, |c| if result.is_ok() { c.hello = at } else { c.dirty = true })?;
        result?;
    }
    match unreadable {
        Some(e) => Err(e),
        None => Ok(report),
    }
}

async fn hello<R: Remote>(remote: &R, old: Option<&File>, c: &Config, me: &str, app: &str, at: i64, left: bool) -> Result<()> {
    let device = Device {
        format: FORMAT,
        id: me.into(),
        name: c.name.clone(),
        app: app.into(),
        joined: c.joined,
        synced: at,
        skip: c.skip.clone(),
        was: c.was.clone(),
        asked: c.asked,
        asks: c.asks.clone(),
        removed: c.removed.clone(),
        left,
    };
    let body = serde_json::to_vec_pretty(&device).map_err(|e| e.to_string())?;
    remote.put(old.map(|f| f.id.as_str()), &format!("device-{me}.json"), body).await.map(|_| ())
}

/// Lets the others know that this device signed out.
pub async fn leave<R: Remote>(db: &Shared, remote: &R, app: &str) -> Result<()> {
    let me = with(db, |d| Ok(d.device().to_string()))?;
    let c = config(db)?;
    let files = remote.list().await?;
    let old = files.iter().find(|f| matches!(kind(&f.name), Some(Kind::Device(id)) if id == me));
    match old {
        Some(_) => hello(remote, old, &c, &me, app, now(), true).await,
        None => Ok(()),
    }
}

async fn send<R: Remote>(db: &Shared, remote: &R, files: &[File], me: &str, module: &str) -> Result<()> {
    let mut ours: Vec<(i64, File)> = files
        .iter()
        .filter_map(|f| match kind(&f.name) {
            Some(Kind::Changes { device, module: m, part }) if device == me && m == module => Some((part, f.clone())),
            _ => None,
        })
        .collect();
    ours.sort_by_key(|(part, _)| *part);
    loop {
        // Only add to a file whose contents we know. Otherwise something in it would be lost.
        let (last, waiting, held) = with(db, |d| {
            let seen = d.seen()?;
            let last = ours.last().filter(|(_, f)| seen.get(&f.id).is_some_and(|s| s.md5 == f.md5)).cloned();
            let held = match &last {
                Some((part, _)) => d.changes(module, Some(*part))?,
                None => Vec::new(),
            };
            Ok((last, d.changes(module, None)?, held))
        })?;
        if waiting.is_empty() {
            return Ok(());
        }
        let size = |c: &Change| serde_json::to_string(c).map_or(0, |s| s.len() + 1);
        let mut total: usize = held.iter().map(size).sum();
        // A held file that is empty here belongs to a module that was taken off this device.
        let add = last.filter(|_| total > 0 && total < FULL);
        let mut changes = if add.is_some() { held } else { Vec::new() };
        if add.is_none() {
            total = 0;
        }
        let old = changes.len();
        for c in waiting {
            total += size(&c);
            changes.push(c);
            if total >= FULL {
                break;
            }
        }
        let part = add.as_ref().map_or_else(|| ours.last().map_or(1, |(p, _)| p + 1), |(p, _)| *p);
        let body = Changes { format: FORMAT, device: me.into(), module: module.into(), changes };
        let text = serde_json::to_vec(&body).map_err(|e| e.to_string())?;
        let file = remote
            .put(add.as_ref().map(|(_, f)| f.id.as_str()), &format!("changes-{me}-{module}-{part:03}.json"), text)
            .await?;
        let mark = Seen { md5: file.md5.clone(), module: module.into() };
        with(db, |d| d.sent(&body.changes[old..], part, &file.id, &mark))?;
        if add.is_some() {
            ours.pop();
        }
        ours.push((part, file));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Write;
    use serde_json::{json, Value};
    use std::cell::{Cell, RefCell};

    /// A folder in memory that can fail at any step.
    #[derive(Default)]
    struct Folder {
        files: RefCell<BTreeMap<String, (String, Vec<u8>)>>,
        gets: RefCell<Vec<String>>,
        /// Fails after this many more writes. `true` means the write arrives but the answer is lost.
        fail: Cell<Option<(usize, bool)>>,
        next: Cell<usize>,
    }

    fn md5(body: &[u8]) -> String {
        use std::hash::{DefaultHasher, Hash, Hasher};
        let mut h = DefaultHasher::new();
        body.hash(&mut h);
        h.finish().to_string()
    }

    impl Remote for Folder {
        async fn list(&self) -> Result<Vec<File>> {
            Ok(self.files.borrow().iter().map(|(id, (name, body))| File { id: id.clone(), name: name.clone(), md5: md5(body) }).collect())
        }
        async fn get(&self, id: &str) -> Result<Vec<u8>> {
            let files = self.files.borrow();
            let (name, body) = files.get(id).ok_or(Trouble::Offline)?;
            self.gets.borrow_mut().push(name.clone());
            Ok(body.clone())
        }
        async fn put(&self, id: Option<&str>, name: &str, body: Vec<u8>) -> Result<File> {
            let mut lost = false;
            if let Some((left, arrives)) = self.fail.get() {
                if left == 0 {
                    self.fail.set(None);
                    if !arrives {
                        return Err(Trouble::Offline);
                    }
                    lost = true;
                } else {
                    self.fail.set(Some((left - 1, arrives)));
                }
            }
            let id = id.map(String::from).unwrap_or_else(|| {
                self.next.set(self.next.get() + 1);
                format!("f{}", self.next.get())
            });
            let file = File { id: id.clone(), name: name.into(), md5: md5(&body) };
            self.files.borrow_mut().insert(id, (name.into(), body));
            if lost { Err(Trouble::Offline) } else { Ok(file) }
        }
    }

    fn device(name: &str) -> Shared {
        let dir = std::env::temp_dir().join(format!("lifeos-sync-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = Mutex::new(Db::open(&dir));
        edit(&db, |c| {
            c.on = true;
            c.name = name.into();
        })
        .unwrap();
        db
    }

    fn put(db: &Shared, module: &str, id: &str, data: Option<Value>) {
        // Stamps are in milliseconds, so this keeps "later" later on both devices.
        std::thread::sleep(std::time::Duration::from_millis(2));
        with(db, |d| d.save(vec![Write { module: module.into(), kind: "k".into(), id: id.into(), data, schema: 1 }])).unwrap();
    }

    fn all(db: &Shared) -> Vec<(String, String, Value)> {
        with(db, |d| Ok(d.records()?.into_iter().map(|r| (r.module, r.id, r.data)).collect())).unwrap()
    }

    fn sync(db: &Shared, folder: &Folder) -> Result<Report> {
        tauri::async_runtime::block_on(round(db, folder, "1.0.0"))
    }

    fn id(db: &Shared) -> String {
        with(db, |d| Ok(d.device().into())).unwrap()
    }

    fn waiting(db: &Shared) -> i64 {
        with(db, |d| d.waiting()).unwrap()
    }

    #[test]
    fn edits_travel_both_ways_and_end_up_equal() {
        let (a, b, f) = (device("A"), device("B"), Folder::default());
        put(&a, "gym", "x", Some(json!(1)));
        put(&b, "gym", "y", Some(json!(2)));
        put(&b, "todo", "z", Some(json!(3)));
        sync(&a, &f).unwrap();
        assert!(sync(&b, &f).unwrap().changed);
        assert!(sync(&a, &f).unwrap().changed);
        assert_eq!(all(&a), all(&b));
        assert_eq!(all(&a).len(), 3);
        assert_eq!((waiting(&a), waiting(&b)), (0, 0));
        // Nothing new, so nothing is downloaded or written.
        sync(&b, &f).unwrap();
        f.gets.borrow_mut().clear();
        let before = f.files.borrow().clone();
        assert_eq!(sync(&a, &f).unwrap(), Report::default());
        assert_eq!(*f.files.borrow(), before);
        assert!(f.gets.borrow().iter().all(|n| n.starts_with("device-")));
        assert_eq!(config(&a).unwrap().devices(&id(&a))[0].name, "B");
    }

    #[test]
    fn stopping_anywhere_loses_nothing_and_doubles_nothing() {
        for arrives in [false, true] {
            for step in 0..6 {
                let (a, b, f) = (device("A"), device("B"), Folder::default());
                put(&a, "gym", "x", Some(json!(1)));
                sync(&a, &f).unwrap();
                put(&a, "gym", "x", Some(json!(2)));
                put(&a, "todo", "t", Some(json!(1)));
                f.fail.set(Some((step, arrives)));
                let _ = sync(&a, &f);
                put(&a, "gym", "y", Some(json!(3)));
                f.fail.set(None);
                sync(&a, &f).unwrap();
                sync(&b, &f).unwrap();
                assert_eq!(all(&a), all(&b));
                assert_eq!(all(&b).len(), 3);
                assert_eq!(waiting(&a), 0);
                let held: Vec<String> = f
                    .files
                    .borrow()
                    .values()
                    .filter(|(name, _)| name.starts_with("changes-"))
                    .flat_map(|(_, body)| serde_json::from_slice::<Changes>(body).unwrap().changes)
                    .map(|c| c.id)
                    .collect();
                let mut once = held.clone();
                once.sort();
                once.dedup();
                assert_eq!((held.len(), once.len()), (4, 4));
            }
        }
    }

    #[test]
    fn a_deleted_folder_or_file_is_put_back() {
        let (a, b, f) = (device("A"), device("B"), Folder::default());
        put(&a, "gym", "x", Some(json!(1)));
        put(&b, "gym", "y", Some(json!(1)));
        for db in [&a, &b, &a] {
            sync(db, &f).unwrap();
        }
        f.files.borrow_mut().clear();
        sync(&a, &f).unwrap();
        let c = device("C");
        sync(&c, &f).unwrap();
        assert_eq!(all(&c), all(&a));
        assert_eq!(all(&c).len(), 2);
        f.files.borrow_mut().retain(|_, (name, _)| !name.starts_with("changes-"));
        sync(&a, &f).unwrap();
        let d = device("D");
        sync(&d, &f).unwrap();
        assert_eq!(all(&d), all(&a));
    }

    #[test]
    fn a_module_that_is_not_kept_is_sent_then_taken_off_and_never_downloaded() {
        let (a, b, f) = (device("A"), device("B"), Folder::default());
        put(&a, "money", "x", Some(json!(1)));
        put(&a, "gym", "g", Some(json!(1)));
        sync(&a, &f).unwrap();
        put(&b, "money", "y", Some(json!(2)));
        edit(&b, |c| c.skip = vec!["money".into()]).unwrap();
        sync(&b, &f).unwrap();
        assert_eq!(all(&b).len(), 1);
        assert!(!f.gets.borrow().iter().any(|n| n.contains("money")));
        sync(&a, &f).unwrap();
        assert_eq!(all(&a).len(), 3);
        put(&a, "money", "z", Some(json!(3)));
        sync(&a, &f).unwrap();
        f.gets.borrow_mut().clear();
        sync(&b, &f).unwrap();
        assert!(!f.gets.borrow().iter().any(|n| n.contains("money")));
        // Switched on again, everything comes back, and new edits don't overwrite the old file.
        edit(&b, |c| c.skip.clear()).unwrap();
        put(&b, "money", "new", Some(json!(4)));
        sync(&b, &f).unwrap();
        sync(&a, &f).unwrap();
        assert_eq!(all(&a), all(&b));
        assert_eq!(all(&a).len(), 5);
        let c = device("C");
        sync(&c, &f).unwrap();
        assert_eq!(all(&c), all(&a));
    }

    #[test]
    fn a_device_can_be_renamed_and_removed_from_another() {
        let (a, b, f) = (device("A"), device("B"), Folder::default());
        for db in [&a, &b, &a] {
            sync(db, &f).unwrap();
        }
        edit(&a, |c| {
            c.asks.insert(id(&b), Ask { name: "Work".into(), skip: vec!["money".into()], at: now() + 1 });
            c.dirty = true;
        })
        .unwrap();
        assert_eq!(config(&a).unwrap().devices(&id(&a))[0].name, "Work");
        sync(&a, &f).unwrap();
        sync(&b, &f).unwrap();
        let c = config(&b).unwrap();
        assert_eq!((c.name.as_str(), c.skip.as_slice()), ("Work", &["money".to_string()][..]));
        edit(&a, |c| {
            c.removed.push(id(&b));
            c.dirty = true;
        })
        .unwrap();
        assert!(config(&a).unwrap().devices(&id(&a)).is_empty());
        sync(&a, &f).unwrap();
        assert!(sync(&b, &f).unwrap().removed);
    }

    #[test]
    fn a_new_device_can_leave_its_own_entries_out() {
        let (a, b, f) = (device("A"), device("B"), Folder::default());
        put(&a, "gym", "x", Some(json!(1)));
        sync(&a, &f).unwrap();
        put(&b, "gym", "x", Some(json!(2)));
        put(&b, "gym", "mine", Some(json!(2)));
        let newest = with(&b, |d| d.newest_stamp()).unwrap();
        edit(&b, |c| c.drop_up_to = Some(newest)).unwrap();
        put(&b, "gym", "after", Some(json!(3)));
        sync(&b, &f).unwrap();
        sync(&a, &f).unwrap();
        assert_eq!(all(&a), all(&b));
        assert_eq!(all(&a).iter().map(|r| r.1.as_str()).collect::<Vec<_>>(), ["after", "x"]);
        assert_eq!(all(&a)[1].2, json!(1));
    }

    #[test]
    fn a_device_that_starts_over_replaces_itself_in_the_list() {
        let (a, b, f) = (device("A"), device("B"), Folder::default());
        put(&b, "gym", "x", Some(json!(1)));
        for db in [&b, &a] {
            sync(db, &f).unwrap();
        }
        let old = id(&b);
        with(&b, |d| d.become_new_device()).unwrap();
        edit(&b, |c| {
            c.was.push(old);
            c.joined = now() + 1;
            c.hello = 0;
        })
        .unwrap();
        sync(&b, &f).unwrap();
        sync(&a, &f).unwrap();
        assert_eq!(config(&a).unwrap().devices(&id(&a)).len(), 1);
        assert!(config(&b).unwrap().devices(&id(&b)).iter().all(|d| d.name == "A"));
        // What Drive already had was not sent a second time.
        assert_eq!(f.files.borrow().values().filter(|(n, _)| n.starts_with("changes-")).count(), 1);
    }

    #[test]
    fn files_from_a_newer_app_are_left_alone_and_said_so() {
        let (a, f) = (device("A"), Folder::default());
        put(&a, "gym", "x", Some(json!(1)));
        let text = br#"{"format": 2, "other": true}"#.to_vec();
        f.files.borrow_mut().insert("n".into(), ("changes-abc-gym-001.json".into(), text.clone()));
        sync(&a, &f).unwrap();
        assert!(config(&a).unwrap().newer);
        assert_eq!(f.files.borrow()["n"].1, text);
        f.files.borrow_mut().insert("n".into(), ("changes-abc-gym-001.json".into(), b"damaged".to_vec()));
        put(&a, "gym", "y", Some(json!(1)));
        assert!(matches!(sync(&a, &f), Err(Trouble::Other(_))));
        assert_eq!(waiting(&a), 0); // the rest still syncs
    }

    #[test]
    fn a_long_history_is_split_over_files() {
        let (a, b, f) = (device("A"), device("B"), Folder::default());
        let text = "x".repeat(1_000);
        let writes = (0..500).map(|n| Write { module: "gym".into(), kind: "k".into(), id: format!("{n:03}"), data: Some(json!(text)), schema: 1 });
        with(&a, |d| d.save(writes.collect())).unwrap();
        sync(&a, &f).unwrap();
        assert!(f.files.borrow().len() > 3);
        assert!(f.files.borrow().values().all(|(_, body)| body.len() < FULL + 10_000));
        sync(&b, &f).unwrap();
        assert_eq!(all(&a), all(&b));
    }
}
