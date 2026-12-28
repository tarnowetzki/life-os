//! The small file an iPhone shortcut leaves in iCloud Drive, with steps per day.
//!
//! Only the computer where this was set up reads it. The window saves the days as entries, and
//! only then is the file deleted.

use crate::{lock, App};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use tauri::State;

const NAME: &str = "lifeos-steps.txt";
/// The shortcut writes less than 1 KB, so anything big is not its file.
const TOO_BIG: u64 = 100_000;

/// Kept on this device only.
#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct Notes {
    on: bool,
    last: i64,
}

#[derive(Serialize)]
pub struct StepsView {
    /// iCloud Drive was found on this computer.
    icloud: bool,
    on: bool,
    /// When the last file came in, in milliseconds since 1970. 0 is never.
    last: i64,
}

#[derive(Serialize)]
pub struct StepsFile {
    text: String,
    written: i64,
}

/// Test copies use a folder of their own.
fn icloud() -> Option<PathBuf> {
    if let Some(dir) = std::env::var_os("LIFEOS_ICLOUD") {
        return Some(PathBuf::from(dir)).filter(|d| d.is_dir());
    }
    let home = PathBuf::from(std::env::var_os("USERPROFILE")?);
    ["iCloudDrive", "iCloud Drive"].iter().map(|n| home.join(n)).find(|d| d.is_dir())
}

/// Shortcuts saves in its own folder, which has a different name on Windows than on the phone.
fn find(root: &Path) -> Option<PathBuf> {
    let direct = root.join(NAME);
    if direct.is_file() {
        return Some(direct);
    }
    std::fs::read_dir(root).ok()?.flatten().map(|e| e.path().join(NAME)).find(|p| p.is_file())
}

fn written(path: &Path) -> Option<i64> {
    let time = path.metadata().ok()?.modified().ok()?;
    Some(time.duration_since(UNIX_EPOCH).ok()?.as_millis() as i64)
}

fn read(root: &Path) -> Result<Option<StepsFile>, String> {
    let Some(path) = find(root) else { return Ok(None) };
    let Some(written) = written(&path) else { return Ok(None) };
    if path.metadata().map_err(|e| e.to_string())?.len() > TOO_BIG {
        return Err("The steps file in iCloud Drive is too big to be from the shortcut.".into());
    }
    let bytes = std::fs::read(&path).map_err(|_| "The steps file could not be downloaded from iCloud.")?;
    Ok(Some(StepsFile { text: String::from_utf8_lossy(&bytes).into(), written }))
}

/// Leaves the file alone when the phone has written a newer one in the meantime.
fn clear(root: &Path, seen: i64) {
    if let Some(path) = find(root).filter(|p| written(p) == Some(seen)) {
        let _ = std::fs::remove_file(path);
    }
}

#[tauri::command]
pub fn steps_view(state: State<'_, App>) -> Result<StepsView, String> {
    let notes: Notes = lock(&state)?.note("steps")?;
    Ok(StepsView { icloud: icloud().is_some(), on: notes.on, last: notes.last })
}

#[tauri::command]
pub async fn steps_read() -> Result<Option<StepsFile>, String> {
    let Some(root) = icloud() else { return Ok(None) };
    // Windows may have to download it first, which takes a moment.
    tauri::async_runtime::spawn_blocking(move || read(&root)).await.map_err(|e| e.to_string())?
}

/// The days in the file are saved, so it can go.
#[tauri::command]
pub fn steps_saved(state: State<'_, App>, written: i64) -> Result<(), String> {
    lock(&state)?.set_note("steps", &Notes { on: true, last: written })?;
    if let Some(root) = icloud() {
        clear(&root, written);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_file_and_only_deletes_what_was_read() {
        let root = std::env::temp_dir().join(format!("lifeos-icloud-{}", uuid::Uuid::new_v4()));
        let inside = root.join("Shortcuts");
        std::fs::create_dir_all(&inside).unwrap();
        assert!(read(&root).unwrap().is_none());
        std::fs::write(inside.join(NAME), "steps 2026-12-27 8412").unwrap();
        std::fs::write(inside.join("other.txt"), "mine").unwrap();
        let file = read(&root).unwrap().unwrap();
        assert_eq!(file.text, "steps 2026-12-27 8412");
        clear(&root, file.written - 1);
        assert!(read(&root).unwrap().is_some());
        clear(&root, file.written);
        assert!(read(&root).unwrap().is_none());
        assert!(inside.join("other.txt").is_file());
    }
}
