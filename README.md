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

- `src-tauri/src/db.rs` stores everything in one SQLite file. Every edit is added to a log that is never changed, and the newest edit of each record wins. Syncing between devices will work by swapping log entries.
- `src-tauri/src/updates.rs` handles updates and going back a version.
- `src/core` holds what modules share: storage, settings, dates, ranks and the module contract.
- `src/modules` has one folder per module. A module only reads and writes its own records, and plugs in through `src/modules/index.ts`.
- `src/todo` is the to-do list. It is a tool for every area, so it is not a module on the map.
- `src/ui` has the Orbit map, panels and charts.

Rank names live in `src/core/ranks.ts`.

### Rules that keep data safe

- Raise a module's `SCHEMA` when older versions could not read its new records. Older versions then ignore those records instead of guessing.
- Raise `DB_VERSION` in `db.rs` when the tables change, and add a step to `migrate`.
- XP is always worked out from history and never stored.

## Releasing

Updates come from the public `life-os-downloads` repository, which holds installers only.
Every update is signed with a private key kept outside this repository. **If that key is lost, installed copies can never be updated again**, so keep a safe copy.

1. Raise the version in `package.json` and `src-tauri/Cargo.toml`.
2. Run `./release.ps1 -Notes "What changed"`.
3. Publish the files it lists as a release tagged `v` plus the version.

## License

[MIT](LICENSE)
