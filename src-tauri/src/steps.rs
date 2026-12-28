//! Steps per day from an iPhone, through one small file in the "Life OS" folder in Google Drive.
//!
//! Life OS makes the file, and a shortcut on the phone writes over it. For that the phone needs
//! the sign-in key, which it gets by scanning a code. The key is never logged or saved elsewhere.
//! Only the computer where this was set up reads the file, and the others get the days by syncing.

use crate::live::{say, Live};
use crate::sync::{config, with, Remote};
use crate::App;
use qrcodegen::{QrCode, QrCodeEcc};
use serde::{Deserialize, Serialize};
use tauri::State;

const NAME: &str = "steps.txt";
/// The shortcut writes less than 1 KB, so anything big is not from it.
const TOO_BIG: usize = 100_000;

/// Kept on this device only.
#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct Notes {
    on: bool,
    last: i64,
    /// The file in Google Drive, and what was in it when it was last read.
    file: String,
    md5: String,
}

#[derive(Serialize)]
pub struct StepsView {
    on: bool,
    /// The codes were shown, so a first file may come in.
    started: bool,
    /// When the phone last sent something, in milliseconds since 1970. 0 is never.
    last: i64,
}

#[derive(Serialize)]
pub struct StepsFile {
    text: String,
    written: i64,
    md5: String,
}

/// A square code: its width in blocks, and an SVG path with the dark ones.
#[derive(Serialize)]
pub struct Code {
    size: i32,
    path: String,
}

#[derive(Serialize)]
pub struct StepsCodes {
    key: Code,
    address: Code,
}

fn code(text: &str) -> Result<Code, String> {
    let qr = QrCode::encode_text(text, QrCodeEcc::Low).map_err(|e| e.to_string())?;
    let size = qr.size();
    let path = (0..size)
        .flat_map(|y| (0..size).map(move |x| (x, y)))
        .filter(|&(x, y)| qr.get_module(x, y))
        .map(|(x, y)| format!("M{x} {y}h1v1h-1z"))
        .collect();
    Ok(Code { size, path })
}

/// The ready-made shortcut, which holds no key. `shortcut/build.py` makes it.
const SHORTCUT: &str = "https://github.com/tarnowetzki/life-os-downloads/releases/latest/download/Life-OS-steps.shortcut";

#[tauri::command]
pub fn steps_shortcut() -> Result<Code, String> {
    code(SHORTCUT)
}

/// The phone version, a web page that keeps its entries on the phone and in Google Drive.
const PAGE: &str = "https://tarnowetzki.github.io/life-os/";

#[derive(Serialize)]
pub struct PhoneCodes {
    page: Code,
    address: &'static str,
    key: Code,
}

/// The codes that put Life OS on a phone. The second one lets it into the Life OS folder.
#[tauri::command]
pub fn phone_codes(state: State<'_, App>, live: State<'_, Live>) -> Result<PhoneCodes, String> {
    if !config(&state.db)?.on {
        return Err("Sign in with Google under Sync first.".into());
    }
    let key = live.google().map_err(say)?.phone_key();
    Ok(PhoneCodes { page: code(PAGE)?, address: PAGE, key: code(&key)? })
}

#[tauri::command]
pub fn steps_view(state: State<'_, App>) -> Result<StepsView, String> {
    let notes: Notes = with(&state.db, |d| d.note("steps"))?;
    let syncing = config(&state.db)?.on;
    Ok(StepsView { on: notes.on && syncing, started: !notes.file.is_empty() && syncing, last: notes.last })
}

/// Makes the file when it is not there yet, and gives the codes for the phone.
#[tauri::command]
pub async fn steps_codes(state: State<'_, App>, live: State<'_, Live>) -> Result<StepsCodes, String> {
    if !config(&state.db)?.on {
        return Err("Sign in with Google under Sync first.".into());
    }
    let google = live.google().map_err(say)?;
    let there = google.list().await.map_err(say)?.into_iter().find(|f| f.name == NAME);
    let file = match there {
        Some(f) => f,
        None => google.put(None, NAME, Vec::new()).await.map_err(say)?,
    };
    let codes = StepsCodes { key: code(&google.phone_key())?, address: code(&google.phone_address(&file.id))? };
    with(&state.db, |d| {
        let mut notes: Notes = d.note("steps")?;
        if notes.file != file.id {
            notes = Notes { file: file.id, ..Notes::default() };
        }
        // Read it again, so that setting up a second time can be tried out as well.
        notes.md5.clear();
        d.set_note("steps", &notes)
    })?;
    Ok(codes)
}

/// What the phone wrote, when that is new.
#[tauri::command]
pub async fn steps_read(state: State<'_, App>, live: State<'_, Live>) -> Result<Option<StepsFile>, String> {
    let notes: Notes = with(&state.db, |d| d.note("steps"))?;
    if notes.file.is_empty() || !config(&state.db)?.on {
        return Ok(None);
    }
    let google = live.google().map_err(say)?;
    let Some(file) = google.list().await.map_err(say)?.into_iter().find(|f| f.id == notes.file) else {
        // Deleted in Google Drive, or this is another account. The phone has to be set up again.
        with(&state.db, |d| d.set_note("steps", &Notes { last: notes.last, ..Notes::default() }))?;
        return Ok(None);
    };
    let written = google.written(&file.id).await.map_err(say)?;
    if file.md5 == notes.md5 {
        // The same numbers again, so there is nothing to save. The phone did send them, though.
        if written != notes.last {
            with(&state.db, |d| d.set_note("steps", &Notes { last: written, ..notes }))?;
        }
        return Ok(None);
    }
    let bytes = google.get(&file.id).await.map_err(say)?;
    if bytes.len() > TOO_BIG {
        return Err("The steps file in Google Drive is too big to be from the shortcut.".into());
    }
    let text = String::from_utf8_lossy(&bytes).into_owned();
    Ok((!text.trim().is_empty()).then_some(StepsFile { text, written, md5: file.md5 }))
}

/// The days in the file are saved, so it does not have to be read again.
#[tauri::command]
pub fn steps_saved(state: State<'_, App>, md5: String, written: i64) -> Result<(), String> {
    with(&state.db, |d| {
        let notes: Notes = d.note("steps")?;
        d.set_note("steps", &Notes { on: true, last: written, md5, ..notes })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_key_fits_in_a_code() {
        let c = code(&"x".repeat(500)).unwrap();
        assert!(c.size < 90 && c.path.starts_with("M0 0h1v1h-1z"));
    }
}
