# How Command Centre fits together

```
 React interface (src/)                         Rust (src-tauri/src/)
 ┌───────────────────────────────┐              ┌──────────────────────────┐
 │ app/      sidebar, boards,    │   commands   │ system/  live readings   │
 │           search, settings    │ ───────────► │ apps/    find and open   │
 │ widgets/  one folder each     │              │ games/   Steam and Epic  │
 │ core/     layout, saving,     │ ◄─────────── │ store    safe saving     │
 │           readings, registry  │    events    │ window   tray, glass     │
 │ core/bridge  the only door ───┼──────────────│ power    lock, restart   │
 └───────────────────────────────┘              └──────────────────────────┘
```

## Three rules that keep it easy to grow

1. **Widgets never touch Windows.** They call `bridge` (`src/core/bridge/types.ts`). It has two versions: `desktop.ts` talks to Rust, and `preview.ts` makes up sample data for a browser.
2. **A widget is a definition.** The add panel, options, saving, layout and data sampling all come from it. Nothing else in the app knows which widgets exist.
3. **Boards are data.** Home, System, Games and Plan are ordinary boards built from the same widgets, set out in `src/core/store/defaults.ts`.

## Adding a widget

Make `src/widgets/hello/index.tsx`:

```tsx
import { Smile } from "lucide-react";
import { define, type WidgetProps } from "../../core/widgets";

interface Options { name: string }

const Hello = ({ options }: WidgetProps<Options>) => <p>Hello {options.name}</p>;

export default define<Options>({
  type: "hello",              // saved in files, so never change it later
  name: "Hello",
  about: "Says hello.",
  group: "Everyday",
  icon: Smile,
  size: { w: 6, h: 3, minW: 3, minH: 2 },   // columns and rows, out of 24 by 16
  options: { name: "there" },
  fields: [{ kind: "text", key: "name", label: "Name" }],
  Widget: Hello,
});
```

Then add it to the list in `src/core/registry.ts`. If it shows live readings, add `needs: ["readings"]`.

## Adding something from Windows

1. Write a command in the matching Rust module and list it in `src-tauri/src/lib.rs`.
2. Add it to the `Bridge` interface, then to `desktop.ts` and `preview.ts`. TypeScript points out whichever you miss.

To support another game launcher, add a file beside `games/steam.rs` with a `find()` function and call it in `find_all`.

## How it stays light

- One Rust thread takes all readings, and only the ones a visible widget needs. Running programs are looked at only while that widget is on screen.
- Live figures slow to every five seconds while another window is in front, and stop when the window is hidden. History and warnings then take one reading every ten seconds. Settings can change all of this.
- Slow sources (graphics driver, sensor apps, drives) have their own threads, so none of them can hold up the rest.
- A new reading does not redraw the page. Each number subscribes to its own value, and graphs draw once on a canvas and stop.
- The glass is Windows' own Mica or Acrylic, not a blur inside the page.
- Icons and covers are read once and kept.

## Performance monitoring

Everything is in `src-tauri/src/system`:

| File | What it does |
| --- | --- |
| `mod.rs` | The loop: takes a reading, checks warnings, adds to history, tells the window |
| `cpu.rs` | Clock speeds from Windows' counters, and when to ask the slow sources |
| `gpu.rs` | NVIDIA cards through NVML; others through Windows' counters and driver data |
| `sources.rs` | Processor temperature from LibreHardwareMonitor or Core Temp |
| `hardware.rs` | What is in the PC: AMD generation and rated limit, motherboard, memory kit, drives |
| `history.rs` | One second for ten minutes, ten seconds for two hours, a minute for a day, ten minutes for a week. Each step keeps its average and its peak |
| `warnings.rs` | A part must stay at its limit for a while to count, and cool by 5°C before it can count again. At most one notification every ten minutes per part |

A sensor that isn't there is empty all the way through, never zero: `None` in Rust, `null` in TypeScript, a gap in a graph.

**Another temperature source:** write a function in `sources.rs` that returns `Option<CpuHeat>` and add it to `read()`.

**Another series in the history:** add its name to `SERIES`, its value to `Reading::sample()` in the same place, and raise `MARK`, since the file's shape changes. Then add it to a view in `src/widgets/history`.

## Updates

`src-tauri/src/updates.rs` asks for `latest.json` in the newest GitHub release and compares versions. `src/core/updates.ts` decides when to look and holds what was found; `src/app/UpdateDialog.tsx` shows it.

- The address and the public half of the signing key are built in by the release build, through `CC_UPDATE_REPO` and `CC_UPDATE_KEY`. Without them the app says it can't update itself.
- A download is installed only if it was signed with the private half, for exactly the version that was announced. An old release can't be passed off as a new one. The tests in `updates.rs` cover a changed file, another key and a wrong version.
- Windows ends the app as the installer starts, so `installUpdate` saves first, and the native side saves the history and the window's place.
- `scripts/release.mjs` checks the signature the same way before a release goes online. If the two halves of the key didn't match, every installed copy would refuse the update.

Upgrading by hand uninstalls the old version first, which removes the Windows start-up entry. The choice is therefore also kept in `config.json` as `startup.atLogin`, and the app puts a missing entry back at its next start. An entry switched off in Task Manager is left alone.

## Layouts

A board is laid out on 24 columns by 16 rows, which is exactly one full 2560 by 1440 screen. Smaller windows use 12 or 6 columns, worked out from the wide layout until you rearrange that size yourself. Each size is saved separately.

## Saved files

`src/core/store/migrate.ts` checks everything read from disk and replaces only what is missing or wrong. If the shape of a file has to change, raise `version` and convert the old shape there first.

## Safety

- The window may use only the features listed in `src-tauri/capabilities/main.json`.
- Links open only for web addresses and the game launchers. Windows' own processes can't be ended.
- Restart, shut down, sign out and ending a program always ask first.
- The app never asks for administrator rights and installs no driver.
