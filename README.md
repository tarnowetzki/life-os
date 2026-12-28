# Life OS

A Windows app that tracks your life and progress across the areas you choose.

## Working on it

Needs Node.js, Rust and the Microsoft C++ Build Tools.

```powershell
npm install
npm run tauri dev
```

`npm run dev` opens only the screens in a browser, with throwaway storage.
Set `LIFEOS_DATA_DIR` to a folder to run the app on separate data instead of your own.

Tests:

```powershell
npm test
cargo test --manifest-path src-tauri/Cargo.toml
```

## How it is put together

- `src-tauri/src/db.rs` stores everything in one SQLite file. Every edit is added to a log that is never changed, and the newest edit of each record wins.
- `src-tauri/src/sync.rs` swaps log entries between devices through a folder. The file format is described at the top. `google.rs` is that folder in Google Drive, and `live.rs` keeps it going while the app is open.
- `src-tauri/src/updates.rs` handles updates and going back a version.
- `src/core` holds what modules share: storage, settings, dates, ranks and the module contract.
- `src/modules` has one folder per module. A module only reads and writes its own records, and plugs in through `src/modules/index.ts`.
- `src/todo` is the to-do list. It is a tool for every area, so it is not a module on the map.
- `src/phone` is the phone version, a web page with its own copy of the entries. `log.ts` and `round.ts` follow the same rules as `db.rs` and `sync.rs`, so change them together.
- `src/ui` has the Orbit map, panels and charts.

Rank names live in `src/core/ranks.ts`.

### Rules that keep data safe

- Raise a module's `SCHEMA` when older versions could not read its new records. Older versions then ignore those records instead of guessing.
- Raise `DB_VERSION` in `db.rs` when the tables change, and add a step to `migrate`.
- XP is always worked out from history and never stored.

## Syncing

Syncing needs a Google client, which is not in this repository. Without one the app works, but can't sync.

1. Make a "Desktop app" client at <https://console.cloud.google.com/auth/overview>, and enable the Google Drive API in the same project. With the "Personal" type, only the Google account that made it can sign in.
2. Save the JSON file Google offers as `.lifeos-google\client.json` in your user folder. `release.ps1` builds it into the app.

For other builds, set `LIFEOS_GOOGLE_ID` and `LIFEOS_GOOGLE_SECRET` while building. `LIFEOS_DRIVE_FOLDER` makes a running copy use another folder than "Life OS".

## iPhone steps

A ready-made shortcut sends the steps of the last days from an iPhone to Life OS.

1. Get it on the iPhone: [Life-OS-steps.shortcut](https://github.com/tarnowetzki/life-os-downloads/releases/latest/download/Life-OS-steps.shortcut). Open the file and tap Add Shortcut.
2. In Life OS, turn on syncing. Then go to Settings, find iPhone steps and choose Set up. It shows two codes to scan with the shortcut, and where to paste them.
3. In the Shortcuts app, make an automation that runs it when you open an app you use every day.

The file here holds no key, so it is safe to share. **Never share your own copy once your key is in it.**
Syncing needs a Google client that accepts your account. The one in the published installer only accepts its maker's account, so for now others have to build the app with their own, as described under [Syncing](#syncing).

The file is `shortcut/Life-OS-steps.shortcut`, and `shortcut/build.py` makes it.

## Food data

Diet's plain foods are in `src/modules/diet/plain-foods.json`, made by `scripts/plain-foods.py` from the U.S. Department of Agriculture's [FoodData Central](https://fdc.nal.usda.gov), which is in the public domain. Change the everyday names in `scripts/everyday-foods.txt`.
Packaged foods are looked up in [Open Food Facts](https://openfoodfacts.org), which is made available under the [Open Database License](https://opendatacommons.org/licenses/odbl). It allows 15 barcodes and 10 searches a minute, so the app only searches when asked to.

## Releasing

Updates come from the public `life-os-downloads` repository, which holds installers only.
Every update is signed with a private key kept outside this repository. **If that key is lost, installed copies can never be updated again**, so keep a safe copy.

1. Raise the version in `package.json` and `src-tauri/Cargo.toml`.
2. Run `./release.ps1 -Notes "What changed"`.
3. Publish the files it lists as a release tagged `v` plus the version.

## The phone version

`npm run build:phone` puts the page in `dist-phone`, which works from any web address with https. The laptop shows a code with the address in `src-tauri/src/steps.rs`.
The page holds no key and no entries. A phone gets its key by scanning a code from the laptop, and keeps it in its own storage.

## License

[MIT](LICENSE)
