//! Keeps syncing going while the app is open, and answers the Settings screen.

use crate::db::Clash;
use crate::google::{self, Google, Safe};
use crate::sync::{self, config, edit, with, Ask, Config, Trouble};
use crate::App;
use serde::Serialize;
use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::sync::Notify;

/// Waits for a few seconds after an edit, so that a burst of them goes out together.
const PAUSE: Duration = Duration::from_secs(3);
const EVERY: Duration = Duration::from_secs(60);
const RETRY: [u64; 4] = [5, 15, 60, 300];
/// How long closing the window may take when something still has to be sent.
const GOODBYE: Duration = Duration::from_secs(8);
/// A clock this far off could make older edits win.
const CLOCK_OFF: i64 = 5 * 60_000;
const OLDER_FOR: i64 = 30 * 24 * 3_600_000;

#[derive(Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Status {
    Synced,
    Syncing,
    Offline,
    Signin,
    Full,
    Problem,
}

struct Show {
    status: Status,
    problem: String,
    fails: usize,
}

impl Show {
    fn fresh() -> Show {
        Show { status: Status::Synced, problem: String::new(), fails: 0 }
    }
}

pub struct Live {
    safe: Safe,
    google: Mutex<Option<Arc<Google>>>,
    /// Signed in, but the questions about this computer are not answered yet.
    pending: Mutex<Option<(Arc<Google>, String)>>,
    show: Mutex<Show>,
    /// Held during a round, so that signing out can't happen halfway through one.
    busy: tokio::sync::Mutex<()>,
    soon: Notify,
    now: Notify,
    cancel: Notify,
}

impl Live {
    pub fn new(dir: &std::path::Path) -> Live {
        Live {
            safe: Safe(dir.to_string_lossy().into()),
            google: Mutex::new(None),
            pending: Mutex::new(None),
            show: Mutex::new(Show::fresh()),
            busy: tokio::sync::Mutex::new(()),
            soon: Notify::new(),
            now: Notify::new(),
            cancel: Notify::new(),
        }
    }

    /// Something was saved, so send it soon.
    pub fn saved(&self) {
        self.soon.notify_one();
    }

    /// The window came to the front.
    pub fn looked_at(&self) {
        self.now.notify_one();
    }

    pub fn google(&self) -> sync::Result<Arc<Google>> {
        let mut held = self.google.lock().unwrap();
        if let Some(g) = held.as_ref() {
            return Ok(g.clone());
        }
        let google = Arc::new(Google::new(self.safe.read().ok_or(Trouble::SignIn)?)?);
        *held = Some(google.clone());
        Ok(google)
    }
}

fn version(app: &AppHandle) -> String {
    app.package_info().version.to_string()
}

/// Tells the window that the status changed, and whether entries changed too.
fn tell(app: &AppHandle, changed: bool) {
    let _ = app.emit("sync", changed);
}

/// Runs for as long as the app is open.
pub async fn run(app: AppHandle) {
    let live = app.state::<Live>();
    let state = app.state::<App>();
    live.looked_at();
    loop {
        let (status, fails) = {
            let s = live.show.lock().unwrap();
            (s.status, s.fails)
        };
        let wait = match fails {
            0 => EVERY,
            n => Duration::from_secs(RETRY[(n - 1).min(RETRY.len() - 1)]),
        };
        let mut edited = false;
        tokio::select! {
            _ = tokio::time::sleep(wait) => {
                // Only the person can fix this one.
                if status == Status::Signin {
                    continue;
                }
            }
            _ = live.now.notified() => {}
            _ = live.soon.notified() => edited = true,
        }
        if !config(&state.db).is_ok_and(|c| c.on) {
            continue;
        }
        if edited {
            tell(&app, false);
            tokio::time::sleep(PAUSE).await;
        }
        let _ = once(&app, false).await;
    }
}

/// One round, with the result shown in the window. `asked` means someone is waiting for it.
async fn once(app: &AppHandle, asked: bool) -> Result<(), String> {
    let live = app.state::<Live>();
    let state = app.state::<App>();
    let _busy = live.busy.lock().await;
    if !config(&state.db)?.on {
        return Ok(());
    }
    if asked || with(&state.db, |d| d.waiting())? > 0 {
        let show_it = {
            let mut s = live.show.lock().unwrap();
            let show_it = asked || s.status == Status::Synced;
            if show_it {
                s.status = Status::Syncing;
            }
            show_it
        };
        if show_it {
            tell(app, false);
        }
    }
    let result = match live.google() {
        Ok(google) => sync::round(&state.db, &*google, &version(app)).await,
        Err(e) => Err(e),
    };
    let changed = match &result {
        Ok(report) if report.removed => {
            stop(app, true)?;
            tell(app, true);
            return Ok(());
        }
        Ok(report) => report.changed,
        // It may have taken something in before it failed.
        Err(_) => true,
    };
    {
        let mut s = live.show.lock().unwrap();
        s.fails = if result.is_ok() { 0 } else { s.fails + 1 };
        s.problem.clear();
        s.status = match result {
            Ok(_) => Status::Synced,
            Err(Trouble::Offline) => Status::Offline,
            Err(Trouble::SignIn) => Status::Signin,
            Err(Trouble::Full) => Status::Full,
            // A hiccup at Google's end mostly fixes itself, so don't bother anyone at once.
            Err(Trouble::Other(_)) if s.fails < 3 && !asked => s.status,
            Err(Trouble::Other(text)) => {
                s.problem = text;
                Status::Problem
            }
        };
    }
    tell(app, changed);
    Ok(())
}

/// Stops syncing here. Entries stay.
fn stop(app: &AppHandle, gone: bool) -> Result<(), String> {
    let live = app.state::<Live>();
    live.safe.clear();
    *live.google.lock().unwrap() = None;
    *live.show.lock().unwrap() = Show::fresh();
    edit(&app.state::<App>().db, |c| {
        *c = Config { gone, was: c.was.clone(), ..Config::default() }
    })
}

/// Sends what is waiting before the app closes. Returns false when there is nothing to wait for.
pub fn goodbye(app: &AppHandle) -> bool {
    let (live, state) = (app.state::<Live>(), app.state::<App>());
    let stuck = matches!(live.show.lock().unwrap().status, Status::Signin | Status::Full);
    let on = config(&state.db).is_ok_and(|c| c.on);
    if stuck || !on || !with(&state.db, |d| d.waiting()).is_ok_and(|n| n > 0) {
        return false;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let _ = tokio::time::timeout(GOODBYE, once(&app, false)).await;
        // Opened again in the meantime? Then stay.
        let window = app.get_webview_window("main");
        if !window.is_some_and(|w| w.is_visible().unwrap_or(false)) {
            app.exit(0);
        }
    });
    true
}

#[derive(Serialize)]
struct Shown {
    id: String,
    name: String,
    me: bool,
    synced: i64,
    skip: Vec<String>,
    /// It runs the phone version.
    phone: bool,
}

#[derive(Serialize)]
pub struct View {
    available: bool,
    on: bool,
    status: Status,
    problem: String,
    waiting: i64,
    last: i64,
    account: String,
    /// Also the names of devices that are gone, for older versions.
    names: BTreeMap<String, String>,
    devices: Vec<Shown>,
    skip: Vec<String>,
    older: Vec<Clash>,
    newer: bool,
    /// Minutes this computer's clock is ahead of Google's, when that is a lot.
    clock: Option<i64>,
    gone: bool,
}

#[tauri::command]
pub fn sync_view(state: State<'_, App>, live: State<'_, Live>) -> Result<View, String> {
    let c = config(&state.db)?;
    let (me, waiting, older) = with(&state.db, |d| {
        let older = if c.on { d.clashes(sync::now() - OLDER_FOR)? } else { Vec::new() };
        Ok((d.device().to_string(), d.waiting()?, older))
    })?;
    let mut names: BTreeMap<String, String> =
        c.others.values().map(|o| (o.device.id.clone(), o.device.name.clone())).collect();
    let mut devices = vec![Shown {
        id: me.clone(),
        name: c.name.clone(),
        me: true,
        synced: c.last,
        skip: c.skip.clone(),
        phone: false,
    }];
    for d in c.devices(&me) {
        names.insert(d.id.clone(), d.name.clone());
        let phone = d.app.starts_with("phone");
        devices.push(Shown { id: d.id, name: d.name, me: false, synced: d.synced, skip: d.skip, phone });
    }
    for id in c.was.iter().chain([&me]) {
        names.insert(id.clone(), c.name.clone());
    }
    let ahead = live.google.lock().unwrap().as_ref().map_or(0, |g| *g.ahead.lock().unwrap());
    let show = live.show.lock().unwrap();
    Ok(View {
        available: google::available(),
        on: c.on,
        status: show.status,
        problem: show.problem.clone(),
        waiting,
        last: c.last,
        account: c.account,
        names,
        devices,
        skip: c.skip,
        older,
        newer: c.newer,
        clock: (c.on && ahead.abs() > CLOCK_OFF).then_some(ahead / 60_000),
        gone: c.gone,
    })
}

#[derive(Serialize)]
pub struct Found {
    /// The device that synced last, when Life OS was already in this Drive.
    before: Option<(String, i64)>,
    /// What this computer has already.
    entries: i64,
    /// It was only signed in again, so there is nothing left to ask.
    done: bool,
}

pub fn say(t: Trouble) -> String {
    match t {
        Trouble::Offline => "There is no connection to Google. Check your internet and try again.".into(),
        Trouble::SignIn => "Google did not accept the sign-in. Try again.".into(),
        Trouble::Full => "This Google Drive is full.".into(),
        Trouble::Other(text) => text,
    }
}

fn open_browser(url: &str) -> std::io::Result<()> {
    std::process::Command::new("rundll32")
        .args(["url.dll,FileProtocolHandler", url])
        .spawn()
        .map(|_| ())
}

/// Answers nothing when it was cancelled.
#[tauri::command]
pub async fn sync_sign_in(app: AppHandle, state: State<'_, App>, live: State<'_, Live>) -> Result<Option<Found>, String> {
    let work = async {
        let google = Arc::new(google::sign_in(open_browser).await?);
        let account = google.address().await?;
        let before = sync::look(&*google).await?;
        Ok((google, account, before))
    };
    let (google, account, before) = tokio::select! {
        r = work => r.map_err(say)?,
        _ = live.cancel.notified() => return Ok(None),
    };
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.set_focus();
    }
    let c = config(&state.db)?;
    if c.on {
        if c.account != account {
            return Err("That is a different Google account. Sign in with the one shown in Options, or sign out there first.".into());
        }
        live.safe.write(google.key())?;
        *live.google.lock().unwrap() = Some(google);
        once(&app, true).await?;
    } else {
        *live.pending.lock().unwrap() = Some((google, account));
    }
    Ok(Some(Found { before, entries: with(&state.db, |d| d.entries())?, done: c.on }))
}

#[tauri::command]
pub fn sync_cancel(live: State<'_, Live>) {
    *live.pending.lock().unwrap() = None;
    live.cancel.notify_waiters();
}

/// Turns syncing on, after signing in. `add` keeps what this computer had already.
#[tauri::command]
pub async fn sync_start(
    app: AppHandle,
    state: State<'_, App>,
    live: State<'_, Live>,
    name: String,
    skip: Vec<String>,
    add: bool,
) -> Result<(), String> {
    {
        let _busy = live.busy.lock().await;
        let held = live.pending.lock().unwrap().take();
        let (google, account) = held.ok_or("Sign in with Google first.")?;
        with(&state.db, |d| d.backup("before-sync"))?;
        live.safe.write(google.key())?;
        with(&state.db, |d| {
            let mut was = d.note::<Config>("sync")?.was;
            was.push(d.device().to_string());
            let newest = d.newest_stamp()?;
            // A new name in the log, so that a copied data folder can't pass for the original.
            d.become_new_device()?;
            let c = Config {
                on: true,
                account,
                name: name.trim().into(),
                joined: sync::now(),
                was,
                skip,
                drop_up_to: (!add).then_some(newest),
                ..Config::default()
            };
            d.set_note("sync", &c)
        })?;
        *live.google.lock().unwrap() = Some(google);
    }
    once(&app, true).await
}

#[tauri::command]
pub async fn sync_now(app: AppHandle) -> Result<(), String> {
    once(&app, true).await
}

/// Changes the name of a device or what it keeps. Another device carries it out when it syncs.
#[tauri::command]
pub fn sync_change(
    app: AppHandle,
    state: State<'_, App>,
    live: State<'_, Live>,
    id: String,
    name: String,
    skip: Vec<String>,
) -> Result<(), String> {
    let me = with(&state.db, |d| Ok(d.device().to_string()))?;
    edit(&state.db, |c| {
        let (name, at) = (name.trim().to_string(), sync::now());
        c.dirty = true;
        if id == me {
            (c.name, c.skip, c.asked) = (name, skip, at);
        } else {
            c.asks.insert(id, Ask { name, skip, at });
        }
    })?;
    live.saved();
    tell(&app, false);
    Ok(())
}

#[tauri::command]
pub async fn sync_remove(app: AppHandle, state: State<'_, App>, id: String) -> Result<(), String> {
    edit(&state.db, |c| {
        c.removed.push(id);
        c.dirty = true;
    })?;
    once(&app, true).await
}

#[tauri::command]
pub async fn sync_sign_out(app: AppHandle, state: State<'_, App>, live: State<'_, Live>) -> Result<(), String> {
    let _busy = live.busy.lock().await;
    if let Ok(google) = live.google() {
        // Without internet the others keep showing this computer until they remove it.
        let _ = tokio::time::timeout(GOODBYE, sync::leave(&state.db, &*google, &version(&app))).await;
    }
    stop(&app, false)?;
    tell(&app, false);
    Ok(())
}
