//! Signing in with Google, and the "Life OS" folder in Google Drive.
//!
//! The app only asks for `drive.file`, which shows it nothing but the files it made itself. The
//! sign-in key is kept in Windows Credential Manager, never in the database, backups or logs.

use crate::sync::{File, Remote, Result, Trouble};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::Url;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

/// Set when building, so that they stay out of the public code. See the README.
const CLIENT: Option<&str> = option_env!("LIFEOS_GOOGLE_ID");
const SECRET: Option<&str> = option_env!("LIFEOS_GOOGLE_SECRET");
/// Test builds point this at a stand-in for Google.
const STAND_IN: Option<&str> = option_env!("LIFEOS_GOOGLE");
const SCOPE: &str = "https://www.googleapis.com/auth/drive.file";
const FOLDER: &str = "application/vnd.google-apps.folder";
const UPLOAD: (&str, &str) = ("https://www.googleapis.com/upload/drive/v3/files", "/upload");
const NOT_BUILT: &str = "This copy of Life OS was built without syncing.";
/// How long the app waits for someone to finish in the browser.
const PATIENCE: Duration = Duration::from_secs(10 * 60);

fn at(real: &str, stand_in: &str) -> String {
    match STAND_IN {
        Some(base) => format!("{base}{stand_in}"),
        None => real.into(),
    }
}

/// Test copies use a folder of their own.
fn folder_name() -> String {
    std::env::var("LIFEOS_DRIVE_FOLDER").unwrap_or_else(|_| "Life OS".into())
}

pub fn available() -> bool {
    CLIENT.is_some()
}

struct Access {
    token: String,
    until: Instant,
}

pub struct Google {
    http: reqwest::Client,
    refresh: String,
    access: Mutex<Option<Access>>,
    /// How far this computer's clock is ahead of Google's, in milliseconds.
    pub ahead: Mutex<i64>,
}

/// Anything that fails before an answer arrives comes down to the connection.
fn offline(_: reqwest::Error) -> Trouble {
    Trouble::Offline
}

fn client() -> std::result::Result<reqwest::Client, String> {
    // Only the first call does anything. The updater may have set the same one already.
    #[allow(deprecated)] // It is the one the updater uses, and the other needs extra build tools.
    let _ = rustls::crypto::ring::default_provider().install_default();
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())
}

fn form(fields: &[(&str, &str)]) -> String {
    let mut url = Url::parse("http://x").expect("a fixed address");
    url.query_pairs_mut().extend_pairs(fields);
    url.query().unwrap_or_default().into()
}

async fn token(http: &reqwest::Client, fields: &[(&str, &str)]) -> Result<Value> {
    let id = CLIENT.ok_or_else(|| Trouble::Other(NOT_BUILT.into()))?;
    let mut all = vec![("client_id", id)];
    all.extend(SECRET.map(|s| ("client_secret", s)));
    all.extend(fields);
    let answer = http
        .post(at("https://oauth2.googleapis.com/token", "/token"))
        .header("content-type", "application/x-www-form-urlencoded")
        .body(form(&all))
        .send()
        .await
        .map_err(offline)?;
    let status = answer.status();
    let text = answer.text().await.map_err(offline)?;
    let body: Value = serde_json::from_str(&text).unwrap_or_default();
    if status.is_success() {
        return Ok(body);
    }
    match body["error"].as_str() {
        Some("invalid_grant") => Err(Trouble::SignIn),
        Some(e) => Err(Trouble::Other(format!("Google answered: {e}"))),
        None => Err(Trouble::Other(format!("Google answered with error {}", status.as_u16()))),
    }
}

impl Google {
    pub fn new(refresh: String) -> std::result::Result<Google, String> {
        Ok(Google { http: client()?, refresh, access: Mutex::new(None), ahead: Mutex::new(0) })
    }

    pub fn key(&self) -> &str {
        &self.refresh
    }

    fn keep(&self, body: &Value) -> Result<String> {
        let token = body["access_token"]
            .as_str()
            .ok_or_else(|| Trouble::Other("Google's answer had no key in it.".into()))?;
        let seconds = body["expires_in"].as_u64().unwrap_or(3600).saturating_sub(120);
        let until = Instant::now() + Duration::from_secs(seconds);
        *self.access.lock().unwrap() = Some(Access { token: token.into(), until });
        Ok(token.into())
    }

    async fn access(&self) -> Result<String> {
        if let Some(a) = self.access.lock().unwrap().as_ref().filter(|a| a.until > Instant::now()) {
            return Ok(a.token.clone());
        }
        let fields = [("grant_type", "refresh_token"), ("refresh_token", self.refresh.as_str())];
        let body = token(&self.http, &fields).await?;
        self.keep(&body)
    }

    async fn send(&self, request: reqwest::RequestBuilder) -> Result<reqwest::Response> {
        let answer = request.bearer_auth(self.access().await?).send().await.map_err(offline)?;
        let date = answer.headers().get("date").and_then(|d| d.to_str().ok());
        if let Some(date) = date.and_then(|d| chrono::DateTime::parse_from_rfc2822(d).ok()) {
            *self.ahead.lock().unwrap() = crate::sync::now() - date.timestamp_millis();
        }
        let status = answer.status();
        if status.is_success() {
            return Ok(answer);
        }
        let text = answer.text().await.unwrap_or_default();
        if status.as_u16() == 401 {
            // The next try asks for a new key, and finds out whether the sign-in still counts.
            *self.access.lock().unwrap() = None;
        }
        if text.contains("storageQuotaExceeded") {
            return Err(Trouble::Full);
        }
        let reason = serde_json::from_str::<Value>(&text)
            .ok()
            .and_then(|v| v["error"]["message"].as_str().map(String::from));
        Err(Trouble::Other(match reason {
            Some(r) => format!("Google Drive answered: {r}"),
            None => format!("Google Drive answered with error {}", status.as_u16()),
        }))
    }

    async fn json(&self, request: reqwest::RequestBuilder) -> Result<Value> {
        let text = self.send(request).await?.text().await.map_err(offline)?;
        serde_json::from_str(&text).map_err(|e| Trouble::Other(e.to_string()))
    }

    fn api(&self, path: &str, query: &[(&str, &str)]) -> String {
        format!("{}{path}?{}", at("https://www.googleapis.com/drive/v3", "/drive"), form(query))
    }

    pub async fn address(&self) -> Result<String> {
        let url = self.api("/about", &[("fields", "user(emailAddress)")]);
        let body = self.json(self.http.get(url)).await?;
        Ok(body["user"]["emailAddress"].as_str().unwrap_or("Your Google account").into())
    }

    /// What the phone sends to Google to be let in. It is JSON because Google then takes it
    /// whatever kind of text the phone says it is.
    pub fn phone_key(&self) -> String {
        json!({
            "client_id": CLIENT,
            "client_secret": SECRET,
            "refresh_token": self.refresh,
            "grant_type": "refresh_token",
        })
        .to_string()
    }

    /// Where the phone writes over a file.
    pub fn phone_address(&self, id: &str) -> String {
        format!("{}/{id}?uploadType=media", at(UPLOAD.0, UPLOAD.1))
    }

    /// When a file was last written, in milliseconds since 1970.
    pub async fn written(&self, id: &str) -> Result<i64> {
        let url = self.api(&format!("/files/{id}"), &[("fields", "modifiedTime")]);
        let body = self.json(self.http.get(url)).await?;
        let time = body["modifiedTime"].as_str().and_then(|t| chrono::DateTime::parse_from_rfc3339(t).ok());
        Ok(time.ok_or_else(incomplete)?.timestamp_millis())
    }

    /// Everything the app has made in this Drive that is not in the bin.
    async fn everything(&self) -> Result<Vec<Value>> {
        let mut out = Vec::new();
        let mut page = String::new();
        loop {
            let mut query = vec![
                ("q", "trashed = false"),
                ("pageSize", "1000"),
                ("orderBy", "createdTime"),
                ("fields", "nextPageToken,files(id,name,md5Checksum,mimeType,parents)"),
            ];
            if !page.is_empty() {
                query.push(("pageToken", &page));
            }
            let mut body = self.json(self.http.get(self.api("/files", &query))).await?;
            if let Value::Array(files) = body["files"].take() {
                out.extend(files);
            }
            match body["nextPageToken"].as_str() {
                Some(next) => page = next.into(),
                None => return Ok(out),
            }
        }
    }

    /// The oldest folder counts, in case two devices made one at the same moment.
    fn folder(files: &[Value]) -> Option<String> {
        let name = folder_name();
        let f = files.iter().find(|f| f["mimeType"] == FOLDER && f["name"] == name.as_str())?;
        f["id"].as_str().map(String::from)
    }

    async fn find_or_make_folder(&self) -> Result<String> {
        if let Some(id) = Google::folder(&self.everything().await?) {
            return Ok(id);
        }
        let about = json!({ "name": folder_name(), "mimeType": FOLDER }).to_string();
        let request = self
            .http
            .post(self.api("/files", &[("fields", "id")]))
            .header("content-type", "application/json")
            .body(about);
        let made = self.json(request).await?;
        made["id"].as_str().map(String::from).ok_or_else(incomplete)
    }
}

fn incomplete() -> Trouble {
    Trouble::Other("Google Drive's answer was not complete.".into())
}

fn file(v: &Value) -> Option<File> {
    let text = |k: &str| v[k].as_str().map(String::from);
    Some(File { id: text("id")?, name: text("name")?, md5: text("md5Checksum")? })
}

impl Remote for Google {
    async fn list(&self) -> Result<Vec<File>> {
        let all = self.everything().await?;
        let Some(folder) = Google::folder(&all) else { return Ok(Vec::new()) };
        let inside = |f: &&Value| {
            f["parents"].as_array().is_some_and(|p| p.iter().any(|p| p == folder.as_str()))
        };
        Ok(all.iter().filter(inside).filter_map(file).collect())
    }

    async fn get(&self, id: &str) -> Result<Vec<u8>> {
        let url = self.api(&format!("/files/{id}"), &[("alt", "media")]);
        let answer = self.send(self.http.get(url)).await?;
        Ok(answer.bytes().await.map_err(offline)?.to_vec())
    }

    async fn put(&self, id: Option<&str>, name: &str, body: Vec<u8>) -> Result<File> {
        let base = at(UPLOAD.0, UPLOAD.1);
        let fields = "fields=id,name,md5Checksum";
        let request = match id {
            Some(id) => self
                .http
                .patch(format!("{base}/{id}?uploadType=media&{fields}"))
                .header("content-type", "application/json")
                .body(body),
            None => {
                let folder = self.find_or_make_folder().await?;
                let about = json!({ "name": name, "parents": [folder] });
                let edge = random();
                let mut parts = format!(
                    "--{edge}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n{about}\r\n\
                     --{edge}\r\ncontent-type: application/json\r\n\r\n"
                )
                .into_bytes();
                parts.extend(body);
                parts.extend(format!("\r\n--{edge}--").bytes());
                self.http
                    .post(format!("{base}?uploadType=multipart&{fields}"))
                    .header("content-type", format!("multipart/related; boundary={edge}"))
                    .body(parts)
            }
        };
        file(&self.json(request).await?).ok_or_else(incomplete)
    }
}

/// Version 4 ids come from the system's secure random numbers.
fn random() -> String {
    format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple())
}

/// Opens the browser at Google's sign-in page and waits for the answer.
pub async fn sign_in(open: impl Fn(&str) -> std::io::Result<()>) -> Result<Google> {
    let id = CLIENT.ok_or_else(|| Trouble::Other(NOT_BUILT.into()))?;
    let door = TcpListener::bind("127.0.0.1:0").await.map_err(|e| e.to_string())?;
    let port = door.local_addr().map_err(|e| e.to_string())?.port();
    let back = format!("http://127.0.0.1:{port}");
    let (state, proof) = (random(), random());
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(proof.as_bytes()));
    let query = form(&[
        ("client_id", id),
        ("redirect_uri", &back),
        ("response_type", "code"),
        ("scope", SCOPE),
        ("code_challenge", &challenge),
        ("code_challenge_method", "S256"),
        ("state", &state),
        ("access_type", "offline"),
        ("prompt", "select_account consent"),
    ]);
    let page = format!("{}?{query}", at("https://accounts.google.com/o/oauth2/v2/auth", "/auth"));
    open(&page).map_err(|_| Trouble::Other("Your browser could not be opened.".into()))?;
    let code = tokio::time::timeout(PATIENCE, answer(&door, &state)).await.map_err(|_| {
        Trouble::Other("Nothing came back from the browser, so signing in was stopped.".into())
    })??;

    let http = client()?;
    let fields = [
        ("grant_type", "authorization_code"),
        ("code", code.as_str()),
        ("code_verifier", proof.as_str()),
        ("redirect_uri", back.as_str()),
    ];
    let body = token(&http, &fields).await?;
    if !body["scope"].as_str().unwrap_or_default().split(' ').any(|s| s == SCOPE) {
        return Err(Trouble::Other(
            "Google did not give Life OS access to its files. Try again and tick the box about Google Drive.".into(),
        ));
    }
    let refresh = body["refresh_token"]
        .as_str()
        .ok_or_else(|| Trouble::Other("Google did not give a lasting sign-in. Try again.".into()))?;
    let google = Google::new(refresh.into())?;
    google.keep(&body)?;
    Ok(google)
}

/// Waits for the browser to come back with a code. Other requests, such as for an icon, are ignored.
async fn answer(door: &TcpListener, state: &str) -> Result<String> {
    loop {
        let (mut stream, _) = door.accept().await.map_err(|e| e.to_string())?;
        // A connection that says nothing must not block the one that matters.
        let line = tokio::time::timeout(Duration::from_secs(5), first_line(&mut stream))
            .await
            .unwrap_or_default();
        let path = line.split(' ').nth(1).unwrap_or_default();
        let url = Url::parse(&format!("http://x{path}")).ok();
        let find = |key: &str| {
            url.as_ref()?.query_pairs().find(|(k, _)| k == key).map(|(_, v)| v.into_owned())
        };
        if find("state").as_deref() != Some(state) {
            reply(&mut stream, "404 Not Found", "").await;
            continue;
        }
        if let Some(code) = find("code") {
            reply(&mut stream, "200 OK", "You are signed in. You can close this tab and go back to Life OS.").await;
            return Ok(code);
        }
        reply(&mut stream, "200 OK", "Nothing was changed. You can close this tab and go back to Life OS.").await;
        return Err(Trouble::Other("You did not allow access in the browser, so nothing was changed.".into()));
    }
}

async fn first_line(stream: &mut TcpStream) -> String {
    let mut text = Vec::new();
    let mut some = [0; 1024];
    while !text.contains(&b'\n') && text.len() < 16_384 {
        match stream.read(&mut some).await {
            Ok(n) if n > 0 => text.extend(&some[..n]),
            _ => break,
        }
    }
    String::from_utf8_lossy(&text).lines().next().unwrap_or_default().into()
}

async fn reply(stream: &mut TcpStream, status: &str, text: &str) {
    let page = format!(
        "<!doctype html><meta charset=utf-8><title>Life OS</title>\
         <body style=\"margin:0;min-height:100vh;display:grid;place-items:center;background:#061216;\
         color:#eaf6f4;font:600 20px 'Segoe UI',sans-serif\"><p>{text}</p>"
    );
    let all = format!(
        "HTTP/1.1 {status}\r\ncontent-type: text/html; charset=utf-8\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{page}",
        page.len()
    );
    let _ = stream.write_all(all.as_bytes()).await;
    let _ = stream.shutdown().await;
}

/// The sign-in key in Windows Credential Manager. Each data folder has its own.
pub struct Safe(pub String);

impl Safe {
    fn entry(&self) -> std::result::Result<keyring::Entry, String> {
        keyring::Entry::new("Life OS syncing", &self.0).map_err(|e| e.to_string())
    }

    pub fn read(&self) -> Option<String> {
        self.entry().ok()?.get_password().ok()
    }

    pub fn write(&self, key: &str) -> std::result::Result<(), String> {
        self.entry()?
            .set_password(key)
            .map_err(|_| "Windows could not keep the sign-in safe, so nothing was changed.".into())
    }

    pub fn clear(&self) {
        if let Ok(e) = self.entry() {
            let _ = e.delete_credential();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{Db, Write};
    use crate::sync::{edit, look, round, with, Shared};

    /// Two devices through a real Google Drive, in a folder of their own that is deleted at the
    /// end. Needs the build settings from the README, plus a sign-in in LIFEOS_TEST_SIGN_IN.
    #[test]
    #[ignore = "needs a Google account"]
    fn two_devices_through_a_real_drive() {
        assert!(folder_name() != "Life OS", "set LIFEOS_DRIVE_FOLDER to a test folder");
        let google = Google::new(std::env::var("LIFEOS_TEST_SIGN_IN").unwrap()).unwrap();
        let device = |name: &str| -> Shared {
            let dir = std::env::temp_dir().join(format!("lifeos-drive-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(&dir).unwrap();
            let db = Mutex::new(Db::open(&dir));
            edit(&db, |c| (c.on, c.name) = (true, name.into())).unwrap();
            db
        };
        let save = |db: &Shared, id: &str, text: &str| {
            let w = Write { module: "todo".into(), kind: "task".into(), id: id.into(), data: Some(json!({ "name": text })), schema: 1 };
            with(db, |d| d.save(vec![w])).unwrap();
        };
        let all = |db: &Shared| with(db, |d| d.records()).unwrap();
        let (a, b) = (device("Test A"), device("Test B"));
        tauri::async_runtime::block_on(async {
            assert_eq!(look(&google).await.unwrap(), None);
            save(&a, "1", "Café, 30 % & \"quotes\" ✓");
            round(&a, &google, "test").await.unwrap();
            assert_eq!(look(&google).await.unwrap().unwrap().0, "Test A");
            save(&b, "2", "From B");
            assert!(round(&b, &google, "test").await.unwrap().changed);
            assert!(round(&a, &google, "test").await.unwrap().changed);
            save(&a, "1", "Changed"); // writes over a file that is already there
            round(&a, &google, "test").await.unwrap();
            round(&b, &google, "test").await.unwrap();
            assert_eq!(all(&a), all(&b));
            assert_eq!(all(&a).len(), 2);
            assert_eq!(with(&a, |d| d.waiting()).unwrap(), 0);
            assert!(!round(&a, &google, "test").await.unwrap().changed);
            assert!(google.list().await.unwrap().len() == 4);
            assert!(google.ahead.lock().unwrap().abs() < 60_000);
            let folder = Google::folder(&google.everything().await.unwrap()).unwrap();
            let gone = google.http.delete(google.api(&format!("/files/{folder}"), &[]));
            google.send(gone).await.unwrap();
            assert_eq!(look(&google).await.unwrap(), None);
            let ended = Google::new("not-a-real-sign-in".into()).unwrap();
            assert_eq!(ended.list().await.unwrap_err(), Trouble::SignIn);
        });
    }
}
