//! One-click updates, and going back to the version before.
//!
//! The updater refuses any file that is not signed with our key. Data is backed up right before
//! an update is installed, and going back restores that same backup.

use crate::{lock, App};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_updater::{Update, UpdaterExt};

/// Where installers are published. Test builds point this somewhere else.
const RELEASES: &str = match option_env!("LIFEOS_RELEASES") {
    Some(url) => url,
    None => "https://github.com/tarnowetzki/life-os-downloads/releases",
};

#[derive(Default, Clone, Serialize, Deserialize)]
struct Point {
    version: String,
    backup: String,
}

/// Kept in a small file next to the database, because restoring a backup replaces the database.
#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct Notes {
    previous: Option<Point>,
    pending: Option<Point>,
    skipped: Option<String>,
}

fn file(dir: &Path) -> PathBuf {
    dir.join("updates.json")
}

fn read(dir: &Path) -> Notes {
    std::fs::read_to_string(file(dir))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn write(dir: &Path, notes: &Notes) -> Result<(), String> {
    let text = serde_json::to_string_pretty(notes).map_err(|e| e.to_string())?;
    std::fs::write(file(dir), text).map_err(|e| e.to_string())
}

/// Runs at startup: if we just went back a version, bring back the data that belonged to it.
/// Must run before the database is opened, since the newer app may have changed its format.
pub fn pending_restore(dir: &Path, current: &str) -> Option<String> {
    let mut notes = read(dir);
    let pending = notes.pending.take()?;
    // A different version means the older installer never finished, so leave the data alone.
    let arrived = pending.version == current;
    if arrived {
        notes.previous = None;
    }
    let _ = write(dir, &notes);
    arrived.then_some(pending.backup)
}

#[derive(Serialize)]
pub struct UpdateInfo {
    version: String,
    notes: Option<String>,
    skipped: bool,
}

#[derive(Serialize)]
pub struct VersionInfo {
    current: String,
    previous: Option<String>,
}

async fn find(app: &AppHandle, version: Option<&str>) -> Result<Option<Update>, String> {
    let url = match version {
        None => format!("{RELEASES}/latest/download/latest.json"),
        Some(v) => format!("{RELEASES}/download/v{v}/latest.json"),
    };
    let url = url.parse().map_err(|_| "The update address is not valid.".to_string())?;
    let mut builder = app
        .updater_builder()
        .endpoints(vec![url])
        .map_err(|e| e.to_string())?;
    if version.is_some() {
        // Going back is the one time an older version is what we want.
        builder = builder.version_comparator(|current, release| release.version != current);
    }
    let updater = builder.build().map_err(|e| e.to_string())?;
    updater.check().await.map_err(|e| e.to_string())
}

async fn download(app: &AppHandle, update: &Update) -> Result<Vec<u8>, String> {
    let mut done = 0u64;
    update
        .download(
            |chunk, total| {
                done += chunk as u64;
                if let Some(total) = total.filter(|t| *t > 0) {
                    let _ = app.emit("update-progress", done * 100 / total);
                }
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn version_info(app: AppHandle, state: State<'_, App>) -> VersionInfo {
    VersionInfo {
        current: app.package_info().version.to_string(),
        previous: read(&state.dir).previous.map(|p| p.version),
    }
}

#[tauri::command]
pub async fn check_update(app: AppHandle, state: State<'_, App>) -> Result<Option<UpdateInfo>, String> {
    let skipped = read(&state.dir).skipped;
    Ok(find(&app, None).await?.map(|u| UpdateInfo {
        skipped: skipped.as_deref() == Some(u.version.as_str()),
        version: u.version,
        notes: u.body,
    }))
}

#[tauri::command]
pub async fn install_update(app: AppHandle, state: State<'_, App>) -> Result<(), String> {
    let update = find(&app, None)
        .await?
        .ok_or("You already have the latest version.")?;
    let bytes = download(&app, &update).await?;
    let backup = lock(&state)?.backup("before-update")?;
    let mut notes = read(&state.dir);
    notes.previous = Some(Point {
        version: app.package_info().version.to_string(),
        backup: backup.name,
    });
    notes.skipped = None;
    write(&state.dir, &notes)?;
    // On Windows this closes the app; the installer opens it again when it is done.
    update.install(bytes).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn go_back(app: AppHandle, state: State<'_, App>) -> Result<(), String> {
    let previous = read(&state.dir)
        .previous
        .ok_or("There is no earlier version to go back to.")?;
    let update = find(&app, Some(&previous.version))
        .await?
        .ok_or("The earlier version could not be found.")?;
    let bytes = download(&app, &update).await?;
    lock(&state)?.backup("before-going-back")?;
    let mut notes = read(&state.dir);
    notes.pending = Some(previous);
    // Don't offer the version they just left every time the app opens.
    notes.skipped = Some(app.package_info().version.to_string());
    write(&state.dir, &notes)?;
    update.install(bytes).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn restores_only_when_the_older_version_really_arrived() {
        let dir = std::env::temp_dir().join(format!("lifeos-upd-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let point = Point { version: "0.1.0".into(), backup: "b.db".into() };
        let notes = || Notes { previous: Some(point.clone()), pending: Some(point.clone()), skipped: None };

        write(&dir, &notes()).unwrap();
        assert_eq!(pending_restore(&dir, "0.2.0"), None);
        assert!(read(&dir).previous.is_some());

        write(&dir, &notes()).unwrap();
        assert_eq!(pending_restore(&dir, "0.1.0").as_deref(), Some("b.db"));
        assert_eq!(pending_restore(&dir, "0.1.0"), None);
    }
}
