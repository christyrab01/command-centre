# Command Centre

A personal command centre for Windows 11: live performance monitoring with history and temperature warnings, shortcuts, games, tasks, notes, a calendar and a focus timer on boards you arrange yourself. Built with Tauri 2, React 19 and Rust.

## Run it

Use the installer from the newest release if you only want the app. It keeps itself up to date. To work on the code on Windows you need:

1. [Rust](https://rustup.rs) and, when it asks, the Visual Studio C++ build tools
2. [Node.js](https://nodejs.org) 22 or newer

Then, in this folder:

```
npm install
npm run app        # the real app, reloading as you edit
npm run package    # an installer, in src-tauri/target/release/bundle/nsis
```

`npm run dev` opens the interface alone in a browser with sample data. If the browser also exposes a Tauri bridge, add `?preview=1` to the URL to force sample mode. It is the quickest way to work on how things look.

## Check it

`npm test` checks layouts and saved files. The tests for the Rust side (readings, games, storage, updates, safety rules) run on GitHub with every push, set up in `.github/workflows/release.yml`.

## Release a new version

1. `node scripts/version.mjs 0.4.0` sets the version number everywhere.
2. Add what changed to `CHANGELOG.md` under that number. The app shows those lines.
3. Open `Release this version.cmd`, or push to `main` if this folder is already connected to GitHub.

GitHub then tests the code, builds the installer, checks on a real Windows machine that it installs and opens, signs it and puts it online. Installed copies offer it as an update. If any step fails, nothing goes online.

The first time, `Release this version.cmd` also signs you in to GitHub, creates the public repository and makes the signing key. Keep a copy of the folder `Command Centre signing key` from your user folder somewhere safe. Installed copies accept only updates signed with that key.

A copy you build yourself doesn't look for updates, because it has no address or key built in.

## Where things are kept

Everything stays on the PC, in `%APPDATA%\ie.christopher.commandcentre`:

- `config.json`: boards, widgets and settings
- `library.json`: tasks, lists and notes
- `history.bin` and `warnings.json`: past readings and temperature warnings, up to a week
- `*.previous.json`: the save before the last one, used if a file is ever damaged

## Processor temperature

Windows doesn't share it, so Command Centre reads it from a sensor app if one is running:

- **LibreHardwareMonitor**, with *Options > Remote Web Server > Run* turned on. It is read at `localhost:8085`.
- **Core Temp**, with nothing to set up.

Everything else needs no extra software. NVIDIA cards are read through the library that comes with their driver.

## Privacy

Two things go online:

- The Weather widget asks Open-Meteo for the town you choose.
- The app asks GitHub for the newest version number, unless you turn that off in Settings.

See [docs/architecture.md](docs/architecture.md) for how it fits together and how to add a widget.
