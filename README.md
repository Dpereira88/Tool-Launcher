# Tool Launcher (React + Electron)

The Tool Launcher rebuilt with **React** (UI) and **Electron** (Windows app / `.exe`).
It reads and writes **the same files as the Python version**, so your tools carry over.

## Using the `.exe`

`ToolLauncher.exe` is a portable program: no installer, just double-click.

* **Your data lives next to the exe** – `app_config.json` plus one JSON file per config.
  To keep your current tools, copy your existing `app_config.json` (and the config
  `.json` files it points to) into the same folder as `ToolLauncher.exe`.
  The config paths stored in `app_config.json` are absolute, so they keep working.
* Old configs that still have *subcategories* are merged automatically; the original is
  kept next to it as `<name>.json.with_subcategories.bak`.
* First run with no config: an **Examples** config (Explorer folder + google.pt) is created.
* Windows SmartScreen may warn about an unsigned app the first time ("More info → Run anyway").

## What it does

* Tiles grouped by category, search (**Ctrl+F**), collapsible categories, drag-and-drop ordering,
  right-click menu (Edit, Duplicate, Open File Location, Copy Path / URL).
* **Tool Editor** sidebar: position, category (dropdown lists all categories), name, path
  (*File / Folder / URL* buttons), icon, show mode, wide / square, colours, invert, sizes,
  live preview, **Save** (stay open) and **Save & Close**. Clicking a tile while the editor is
  open loads that tool into the editor.
* **Settings** sidebar: theme (system / light / dark), configurations, text alignment, columns,
  square buttons, height, topic style / size, **mouse-wheel scroll speed**, category order
  (custom order, rename, merge), Windows startup.
* **Icon picker**: Windows icons (the real icon of the path, file types, any file), VS Code
  file-type icons with *Auto by extension*, Linux (Papirus) icons, emoji and symbols.
  An *Icon colour* recolours any picture icon.
* Power menu (Sleep / Sign out / Restart / Shut down) and Lock.

## Developing

```bash
npm install
npm run start     # build the UI and open the app
npm run dist      # build release/ToolLauncher.exe (Windows portable)
```

Project layout

```
electron/main.cjs      main process: window, files, dialogs, launching, power, startup
electron/preload.cjs   the few functions the web page may call
src/App.jsx            state + layout
src/components/        Tile, Editor, Settings, IconPicker, ui controls
src/lib/               config normalising / ordering, icon resolution + tinting
src/data/              icon lists (emoji groups, Linux, VS Code)
public/icons/          bundled icon images
```

Icon sources: Papirus icon theme (GPL-3.0), Material Icon Theme (MIT).

## Rust edition (small exe)

`rust/` contains a second host for the **same React UI**: a Rust program (tao + wry, i.e. the
engine under Tauri) that uses the Microsoft Edge WebView2 already present on Windows.
The exe is about 1.5 MB instead of 74 MB. Commands are the same as in `electron/main.cjs`.

```bash
npm run rust                                   # on Windows with Rust installed (MSVC or GNU)
node scripts/build-rust.mjs x86_64-pc-windows-gnu   # cross build from Linux (cargo-zigbuild + zig)
cargo test -p tl-core --manifest-path rust/Cargo.toml   # unit tests of the config logic
```

Ship `ToolLauncher.exe` together with `WebView2Loader.dll` (found in the build output or in the
`webview2-com-sys` crate, folder `x64`). `rust/assets/app.rc` (icon + manifest) is compiled to
`app.res` with `zig rc` (Linux) or `rc.exe` (Windows).

## Sticky-note buttons

**Tool Editor -> Type -> Sticky note** turns a tool into a note (no path needed). Note types:
*Text* (one line), *Multitext* (free text) and *Tasks + alarms* (rows of task text + alarm time `HH:MM`).
Type directly in the note on the main screen (saved automatically; drag the yellow header to reorder,
right-click for Edit / Duplicate / Delete). When an alarm time passes (also if the app was closed at that time)
it beeps, shows an Alarm dialog and the alarm value is cleared to `""`; the task text stays.
Stored in the tool as `kind: "note"`, `note_mode`, `note_text`, `note_tasks: [{t, a}]`.

## Notes: done tick, notifications, drag & drop

* **Done tick** on every task row: ticking it strikes the task through and clears its alarm (a done task never rings).
* **Alarm notification (Windows):** besides the beep and the Alarm dialog, a Windows toast is shown and the taskbar
  button flashes, so you notice it when the launcher is minimized.
* **Drag & drop:** drag files / folders / shortcuts from Explorer onto the window -> a button is created for each
  (name = file name, path = the file). Dropping a single item also opens the Tool Editor. New buttons go to the
  category you used last.
* Re-ordering buttons now uses the mouse (press, move, release on another button) instead of HTML5 drag & drop,
  because the Windows host needs its own drop handler to receive Explorer files.

## Alarms: open a file, in X minutes, snooze, tray

* **📂 on a task** = what opens when its alarm rings (file, folder, program or web link; paste a path, quotes are fine).
* **⏱ on a task** = ring in 5 / 10 / 15 / 30 min, 1 h or 2 h from now.
* A time that has already passed today rings **tomorrow** (shown as `+1d`), so 00:20 set at 23:20 works.
* The Alarm dialog has **Snooze 10 min** and **Dismiss**.
* **Tray icon:** while any alarm is pending, closing the window hides the launcher to the tray (alarms keep working
  and the window pops up when one rings). Tray: left click = show, right click = Show / Quit.

## Multi-launch, repeating alarms, timers

* **Multi-launch:** Tool Editor -> *Also open* (one path / link per line). One click opens the main path and every extra item.
* **Repeating alarm:** the ↻ button on a task cycles off / every day / Mon-Fri. A repeating task re-arms itself after it rings
  (snooze keeps the daily time).
* **Timer button:** Type -> Timer. Click to start (countdown on the button), click again to stop; rings when time is up.

## Notes: pick the buttons per task

Tool Editor -> Note -> *Buttons shown on each task*: Done tick, Alarm time, Ring in..., Open file, Repeat, Remove.
Default = Done tick + Alarm time + Remove (the rest are hidden but keep working if already set).

## Second window + missing-program alert

* **Second window** (Settings -> *Window 2*): borderless bar locked to the top of the screen, sized to the buttons; `widget_cols` = buttons per row (0 = one row); horizontal place saved in `window_states["<pc>::widget"]`.
  top / right / bottom / left of the main monitor. Implemented as the same exe started with `--widget`
  (`rust/src/main.rs`, `src/Widget.jsx`); it only reads the config (re-read every 2 s), the main window owns all writes.
* **Window settings**: *Window 1* (always on top, saved position/size per PC) and *Window 2* (show, button size, category, background, opacity, always on top).
* **Background / opacity**: `widget_bg` + `widget_alpha` (0-100) apply to the background only; window and webview are transparent, buttons stay solid.
* **Alert icon**: `pathCheck` (Rust) tests the path (PATH / PATHEXT / App Paths for bare names, a timeout for network shares);
  `src/lib/usePathWarn.js` shows the warning badge on the tile.

## Per-button size and per-PC window position

* **Tool Editor → "Size of this button only"**: *Width (columns)* and *Height (px)* change only the
  button being edited (`span` and `height` in the tool). Height *auto* follows the global setting.
* **Window position & size are stored per computer name** (`window_states` in `app_config.json`;
  `window_state` is kept for the old Python version). They are saved when the app closes
  (Settings → *Save automatically when closing*) or on demand with
  *Settings → Save position & size for this PC*.


## Build (summary)
* UI: `npm install` then `npx vite build` (output `dist/`, copied to `rust/dist/` and embedded in the exe).
* Windows exe: `node scripts/build-rust.mjs` on Windows with Rust installed (or `x86_64-pc-windows-gnu` with cargo-zigbuild).
* Files of this edition: `src/` (React UI), `rust/` (host: window, tray, widget, path check), `rust/core/` (config logic).
