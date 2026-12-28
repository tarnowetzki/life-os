mod db;
mod updates;

use db::{BackupInfo, Db, Record, Write};
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};
use tauri::{Manager, State};

pub struct App {
    /// Holds the reason instead when the data could not be opened, so the window can explain it.
    db: Mutex<Result<Db, String>>,
    dir: PathBuf,
}

pub struct Open<'a>(MutexGuard<'a, Result<Db, String>>);

impl std::ops::Deref for Open<'_> {
    type Target = Db;
    fn deref(&self) -> &Db {
        self.0.as_ref().expect("checked in lock")
    }
}

impl std::ops::DerefMut for Open<'_> {
    fn deref_mut(&mut self) -> &mut Db {
        self.0.as_mut().expect("checked in lock")
    }
}

pub fn lock<'a>(state: &'a State<'_, App>) -> Result<Open<'a>, String> {
    let guard = state.db.lock().map_err(|e| e.to_string())?;
    if let Err(e) = guard.as_ref() {
        return Err(e.clone());
    }
    Ok(Open(guard))
}

#[tauri::command]
fn load(state: State<'_, App>) -> Result<Vec<Record>, String> {
    lock(&state)?.records()
}

#[tauri::command]
fn save(state: State<'_, App>, writes: Vec<Write>) -> Result<(), String> {
    lock(&state)?.save(writes)
}

#[tauri::command]
fn list_backups(state: State<'_, App>) -> Result<Vec<BackupInfo>, String> {
    lock(&state)?.list_backups()
}

#[tauri::command]
fn create_backup(state: State<'_, App>) -> Result<BackupInfo, String> {
    lock(&state)?.backup("manual")
}

#[tauri::command]
fn restore_backup(state: State<'_, App>, name: String) -> Result<(), String> {
    lock(&state)?.restore(&name, &[])
}

#[tauri::command]
fn open_backups(state: State<'_, App>) -> Result<(), String> {
    let dir = lock(&state)?.backups_dir().to_path_buf();
    std::process::Command::new("explorer")
        .arg(dir)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

fn start(dir: &std::path::Path, version: &str) -> Result<Db, String> {
    let went_back = updates::pending_restore(dir, version);
    if let Some(backup) = went_back {
        // The live file may be in a format only the newer app can read, so set it aside and
        // start from the backup made just before that update.
        let live = dir.join("lifeos.db");
        let aside = dir.join("backups").join("replaced-by-going-back.db");
        db::settle(&live)?;
        for end in ["-wal", "-shm"] {
            let _ = std::fs::remove_file(dir.join(format!("lifeos.db{end}")));
        }
        std::fs::rename(&live, &aside).map_err(|e| e.to_string())?;
        let restored = Db::open(dir).and_then(|mut db| db.replace(&backup).map(|_| db));
        if restored.is_err() {
            let _ = std::fs::remove_file(&live);
            let _ = std::fs::rename(&aside, &live);
        }
        restored?;
    }
    let db = Db::open(dir)?;
    db.daily_backup()?;
    Ok(db)
}

pub fn run() {
    tauri::Builder::default()
        // Two copies writing to one file is asking for trouble, so show the open one instead.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let dir = match std::env::var_os("LIFEOS_DATA_DIR") {
                Some(dir) => PathBuf::from(dir),
                None => app.path().app_data_dir()?,
            };
            std::fs::create_dir_all(&dir)?;
            let db = start(&dir, &app.package_info().version.to_string());
            app.manage(App { db: Mutex::new(db), dir });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load,
            save,
            list_backups,
            create_backup,
            restore_backup,
            open_backups,
            updates::version_info,
            updates::check_update,
            updates::install_update,
            updates::go_back,
        ])
        .run(tauri::generate_context!())
        .expect("Life OS could not start");
}
