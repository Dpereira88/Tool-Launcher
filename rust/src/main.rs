// Tool Launcher – Rust host (tao window + WebView2 via wry).
// Serves the same React UI as the Electron build and implements the same `window.api` commands.
#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

mod win;

use include_dir::{include_dir, Dir};
use serde_json::{json, Value};
use std::borrow::Cow;
use std::time::{Duration, Instant};
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicUsize;
use std::sync::Mutex;
use tao::dpi::{LogicalPosition, LogicalSize, PhysicalPosition, PhysicalSize};
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy};
use tao::window::{Icon, Theme, Window, WindowBuilder};
use tl_core as core;
use wry::http::{header::CONTENT_TYPE, Request, Response};
use wry::{DragDropEvent, WebContext, WebViewBuilder};
#[cfg(windows)]
use wry::WebViewBuilderExtWindows;

static DIST: Dir = include_dir!("$CARGO_MANIFEST_DIR/dist");

const SIDEBAR_W: f64 = 300.0;
const MIN_W: f64 = 240.0;
const MIN_H: f64 = 300.0;
const BASE_W: f64 = 450.0;

/// Defines `window.api` for the React app: every call becomes a message to Rust, answered later by `__tlResolve`.
const BRIDGE_JS: &str = r#"
(function () {
  var pending = new Map(), seq = 0, themeCbs = [], dropCbs = [], hoverCbs = [];
  window.__tlDrop = function (paths) { dropCbs.slice().forEach(function (cb) { try { cb(paths); } catch (e) {} }); };
  window.__tlHover = function (on) { hoverCbs.slice().forEach(function (cb) { try { cb(!!on); } catch (e) {} }); };
  window.__tlResolve = function (id, ok, payload) {
    var p = pending.get(id); if (!p) return; pending.delete(id);
    if (ok) p.resolve(payload); else p.reject(new Error(String(payload)));
  };
  window.__tlTheme = function (dark) { themeCbs.slice().forEach(function (cb) { try { cb(!!dark); } catch (e) {} }); };
  function call(cmd) {
    return function () {
      var args = Array.prototype.slice.call(arguments);
      return new Promise(function (resolve, reject) {
        var id = ++seq; pending.set(id, { resolve: resolve, reject: reject });
        window.ipc.postMessage(JSON.stringify({ id: id, cmd: cmd, args: args }));
      });
    };
  }
  window.api = {
    init: call('init'), saveData: call('saveData'), readConfig: call('readConfig'), writeConfig: call('writeConfig'),
    backupOnce: call('backupOnce'), pickFile: call('pickFile'), pickFolder: call('pickFolder'), pickJson: call('pickJson'),
    newJson: call('newJson'), launch: call('launch'), showInFolder: call('showInFolder'), pathInfo: call('pathInfo'),
    fileIcon: call('fileIcon'), power: call('power'), lock: call('lock'), getStartup: call('getStartup'),
    notify: call('notify'), setOnTop: call('setOnTop'), fitWidget: call('fitWidget'), dragWidget: call('dragWidget'), monitors: call('monitors'), pathCheck: call('pathCheck'), widgetRun: call('widgetRun'), widgetRunning: call('widgetRunning'), setPending: call('setPending'), setStartup: call('setStartup'), setSidebar: call('setSidebar'), saveWindowState: call('saveWindowState'), setTheme: call('setTheme'), quit: call('quit'),
    onFileDrop: function (cb) { dropCbs.push(cb); return function () { var i = dropCbs.indexOf(cb); if (i >= 0) dropCbs.splice(i, 1); }; },
    onDropHover: function (cb) { hoverCbs.push(cb); return function () { var i = hoverCbs.indexOf(cb); if (i >= 0) hoverCbs.splice(i, 1); }; },
    onSystemTheme: function (cb) { themeCbs.push(cb); return function () { var i = themeCbs.indexOf(cb); if (i >= 0) themeCbs.splice(i, 1); }; }
  };
  window.addEventListener('wheel', function (e) { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', function (e) { if (!(e.target.closest && e.target.closest('input, textarea'))) e.preventDefault(); });
})();
"#;

#[derive(Debug)]
enum UserEvent {
    Eval(String),
    Sidebar(bool),
    Theme(String),
    SaveState(i64),
    Alert,
    OnTop(bool),
    FitWidget(f64, f64),
    DragWidget,
    Show,
    Quit,
}

#[derive(Clone)]
struct Ctx {
    data_dir: PathBuf,
    config_file: PathBuf,
    exe: String,
    home: PathBuf,
    pc: String,
}

fn home_dir() -> PathBuf {
    std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")).map(PathBuf::from).unwrap_or_else(|| PathBuf::from("."))
}

fn dir_of(path: &str) -> Option<PathBuf> {
    let p = Path::new(path.trim());
    if p.is_dir() {
        return Some(p.to_path_buf());
    }
    p.parent().filter(|d| d.is_dir()).map(|d| d.to_path_buf())
}

fn mime(path: &str) -> &'static str {
    match path.rsplit('.').next().unwrap_or("") {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "png" => "image/png",
        "svg" => "image/svg+xml",
        "json" => "application/json",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        _ => "application/octet-stream",
    }
}

/// app://localhost/<file>  ->  files embedded in the exe (the built React app).
fn serve(_id: wry::WebViewId, req: Request<Vec<u8>>) -> Response<Cow<'static, [u8]>> {
    let rel = req.uri().path().trim_start_matches('/');
    let rel = if rel.is_empty() { "index.html" } else { rel };
    match DIST.get_file(rel) {
        Some(f) => Response::builder()
            .header(CONTENT_TYPE, mime(rel))
            .header("Access-Control-Allow-Origin", "*")
            .body(Cow::Borrowed(f.contents()))
            .unwrap(),
        None => Response::builder().status(404).header(CONTENT_TYPE, "text/plain").body(Cow::Borrowed(&b"Not found"[..])).unwrap(),
    }
}

// ── second window ("buttons only" bar): the same exe started again with --widget ──
static MONITORS: AtomicUsize = AtomicUsize::new(1);
static WIDGET: Mutex<Option<std::process::Child>> = Mutex::new(None);

fn kill_widget() {
    if let Ok(mut g) = WIDGET.lock() {
        if let Some(mut c) = g.take() {
            let _ = c.kill();
            let _ = c.wait();
        }
    }
}

fn widget_running() -> bool {
    WIDGET.lock().ok().map_or(false, |mut g| g.as_mut().map_or(false, |c| matches!(c.try_wait(), Ok(None))))
}

fn widget_run(show: bool, ctx: &Ctx) {
    kill_widget();
    if show {
        if let Ok(c) = std::process::Command::new(&ctx.exe).arg("--widget").spawn() {
            if let Ok(mut g) = WIDGET.lock() {
                *g = Some(c);
            }
        }
    }
}

// ── is the program / file / folder behind a button available on THIS pc? ──
fn expand_env(s: &str) -> String {
    let mut out = String::new();
    let mut rest = s;
    while let Some(i) = rest.find('%') {
        out.push_str(&rest[..i]);
        match rest[i + 1..].find('%') {
            Some(j) => {
                let var = &rest[i + 1..i + 1 + j];
                match std::env::var(var) {
                    Ok(v) => out.push_str(&v),
                    Err(_) => { out.push('%'); out.push_str(var); out.push('%'); }
                }
                rest = &rest[i + j + 2..];
            }
            None => { out.push_str(&rest[i..]); rest = ""; break; }
        }
    }
    out.push_str(rest);
    out
}

fn check_path(raw: &str) -> Value {
    let ok = json!({ "ok": true });
    let p = raw.trim().trim_matches('"').trim().to_string();
    if p.is_empty() { return ok; }
    // web links and other protocols (shell:, ms-settings:, steam:, mailto:...) cannot be checked here
    if let Some(i) = p.find(':') {
        if i >= 2 && !p[..i].contains(['\\', '/', ' ']) { return ok; }
    }
    let p = expand_env(&p);
    let is_path = p.contains('\\') || p.contains('/') || p.as_bytes().get(1) == Some(&b':');
    if is_path {
        // a network share that is down can block for a long time -> ask on a thread and wait a little
        let (tx, rx) = std::sync::mpsc::channel();
        let pp = p.clone();
        std::thread::spawn(move || { let _ = tx.send(Path::new(&pp).exists()); });
        return match rx.recv_timeout(std::time::Duration::from_millis(2500)) {
            Ok(true) => ok,
            Ok(false) => json!({ "ok": false, "reason": if p.starts_with("\\\\") { "unreachable" } else { "missing" } }),
            Err(_) => json!({ "ok": false, "reason": "unreachable" }),
        };
    }
    // a bare command name (notepad, chrome, wt ...): PATH, PATHEXT, then the App Paths registry
    let name = p.split_whitespace().next().unwrap_or("").to_string();
    if name.is_empty() { return ok; }
    let exts: Vec<String> = std::env::var("PATHEXT").unwrap_or_else(|_| ".COM;.EXE;.BAT;.CMD".into()).split(';').map(|e| e.to_lowercase()).collect();
    if let Some(paths) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&paths) {
            if dir.join(&name).is_file() { return ok; }
            for e in &exts {
                if dir.join(format!("{name}{e}")).is_file() { return ok; }
            }
        }
    }
    if win::app_path_exists(&name) { return ok; }
    json!({ "ok": false, "reason": "missing" })
}

fn theme_of(mode: &str) -> Option<Theme> {
    match mode {
        "dark" => Some(Theme::Dark),
        "light" => Some(Theme::Light),
        _ => None,
    }
}

/// All the commands the web page can call (same names and results as the Electron build).
fn handle(cmd: &str, a: &[Value], ctx: &Ctx, proxy: &EventLoopProxy<UserEvent>) -> Result<Value, String> {
    let s = |i: usize| a.get(i).and_then(|v| v.as_str()).unwrap_or("").to_string();
    let opt = |i: usize| a.get(i).cloned().unwrap_or(Value::Null);
    let flag = |i: usize| a.get(i).and_then(|v| v.as_bool()).unwrap_or(false);
    match cmd {
        "init" => {
            let mut data = core::load_app_data(&ctx.config_file);
            if core::ensure_example_config(&mut data, &ctx.data_dir, &ctx.home) {
                let _ = core::write_json(&ctx.config_file, &data);
            }
            Ok(json!({
                "dataDir": ctx.data_dir.to_string_lossy(), "pcName": ctx.pc, "platform": if cfg!(windows) { "win32" } else { "other" },
                "version": env!("CARGO_PKG_VERSION"), "systemDark": win::system_dark(), "appData": data
            }))
        }
        "saveData" => {
            let mut d = opt(0);
            if !d.is_object() {
                return Err("bad data".into());
            }
            // the window position is owned by the shell: never let a stale copy from the page overwrite it
            core::keep_shell_fields(&mut d, &ctx.config_file);
            core::write_json(&ctx.config_file, &d)?;
            Ok(json!({ "ok": true }))
        }
        "readConfig" => {
            let p = PathBuf::from(s(0));
            if s(0).is_empty() || !p.exists() {
                return Ok(json!({ "ok": false, "notFound": true, "error": "File not found" }));
            }
            Ok(match core::read_json(&p) {
                Ok(v) if v.is_object() => json!({ "ok": true, "data": v }),
                Ok(_) => json!({ "ok": false, "error": "config root must be a JSON object" }),
                Err(e) => json!({ "ok": false, "error": e }),
            })
        }
        "writeConfig" => Ok(match core::write_json(Path::new(&s(0)), &opt(1)) {
            Ok(()) => json!({ "ok": true }),
            Err(e) => json!({ "ok": false, "error": e }),
        }),
        "backupOnce" => Ok(json!(core::backup_once(Path::new(&s(0)), &s(1)))),
        "pickFile" | "pickFolder" => {
            let o = opt(0);
            let folder = cmd == "pickFolder";
            let title = o["title"].as_str().unwrap_or(if folder { "Select folder" } else { "Select file" }).to_string();
            let mut d = rfd::FileDialog::new().set_title(title);
            if let Some(dir) = o["defaultPath"].as_str().and_then(dir_of) {
                d = d.set_directory(dir);
            }
            let r = if folder { d.pick_folder() } else { d.pick_file() };
            Ok(r.map(|p| Value::String(p.to_string_lossy().into())).unwrap_or(Value::Null))
        }
        "pickJson" => {
            let r = rfd::FileDialog::new().set_title("Open existing config").add_filter("JSON", &["json"]).add_filter("All files", &["*"]).pick_file();
            Ok(r.map(|p| Value::String(p.to_string_lossy().into())).unwrap_or(Value::Null))
        }
        "newJson" => {
            let r = rfd::FileDialog::new().set_title("Create new config").set_file_name("my_tools.json").add_filter("JSON", &["json"]).save_file();
            Ok(match r {
                Some(p) => {
                    if !p.exists() && core::write_json(&p, &json!({})).is_err() {
                        Value::Null
                    } else {
                        Value::String(p.to_string_lossy().into())
                    }
                }
                None => Value::Null,
            })
        }
        "launch" => Ok(match win::launch(&s(0)) {
            Ok(()) => json!({ "ok": true }),
            Err(e) => json!({ "ok": false, "error": e }),
        }),
        "showInFolder" => {
            if Path::new(&s(0)).exists() {
                win::show_in_folder(&s(0));
            }
            Ok(json!(true))
        }
        "pathInfo" => {
            let (exists, is_dir) = core::path_info(&s(0));
            Ok(json!({ "exists": exists, "isDir": is_dir }))
        }
        "fileIcon" => Ok(win::file_icon(&s(0)).map(Value::String).unwrap_or(Value::Null)),
        "power" => Ok(match win::power(&s(0)) {
            Ok(()) => json!({ "ok": true }),
            Err(e) => json!({ "ok": false, "error": e }),
        }),
        "lock" => Ok(match win::lock() {
            Ok(()) => json!({ "ok": true }),
            Err(e) => json!({ "ok": false, "error": e }),
        }),
        "getStartup" => Ok(json!(win::startup_get())),
        "setStartup" => Ok(json!(win::startup_set(flag(0), &ctx.exe))),
        "setSidebar" => {
            let _ = proxy.send_event(UserEvent::Sidebar(flag(0)));
            Ok(json!(true))
        }
        "setTheme" => {
            let _ = proxy.send_event(UserEvent::Theme(s(0)));
            Ok(json!(win::system_dark()))
        }
        "pathCheck" => Ok(check_path(&s(0))),
        "fitWidget" => {
            let n = |i: usize| a.get(i).and_then(|v| v.as_f64()).unwrap_or(100.0);
            let _ = proxy.send_event(UserEvent::FitWidget(n(0), n(1)));
            Ok(Value::Null)
        }
        "dragWidget" => {
            let _ = proxy.send_event(UserEvent::DragWidget);
            Ok(Value::Null)
        }
        "setOnTop" => {
            let _ = proxy.send_event(UserEvent::OnTop(flag(0)));
            Ok(json!(true))
        }
        "monitors" => Ok(json!(MONITORS.load(std::sync::atomic::Ordering::Relaxed))),
        "widgetRun" => {
            widget_run(flag(0), ctx);
            Ok(json!(true))
        }
        "widgetRunning" => Ok(json!(widget_running())),
        "setPending" => {
            PENDING.store(flag(0), std::sync::atomic::Ordering::Relaxed);
            Ok(json!(true))
        }
        "notify" => {
            win::toast(&s(0), &s(1));
            let _ = proxy.send_event(UserEvent::Alert);
            Ok(json!(true))
        }
        "quit" => {
            let _ = proxy.send_event(UserEvent::Quit);
            Ok(Value::Null)
        }
        other => Err(format!("unknown command: {other}")),
    }
}

/// true while some note has a pending alarm: closing the window then hides it to the tray instead of quitting
static PENDING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

fn load_icon() -> Option<Icon> {
    let (rgba, w, h) = load_rgba()?;
    Icon::from_rgba(rgba, w, h).ok()
}

fn load_rgba() -> Option<(Vec<u8>, u32, u32)> {
    let bytes = include_bytes!("../assets/icon.png");
    let mut reader = png::Decoder::new(std::io::Cursor::new(&bytes[..])).read_info().ok()?;
    let mut buf = vec![0; reader.output_buffer_size()?];
    let info = reader.next_frame(&mut buf).ok()?;
    if info.color_type != png::ColorType::Rgba || info.bit_depth != png::BitDepth::Eight {
        return None;
    }
    Some((buf[..info.buffer_size()].to_vec(), info.width, info.height))
}

/// If the saved position is not on any screen any more (monitor unplugged), bring the window back.
fn ensure_visible(window: &Window) {
    let Ok(pos) = window.outer_position() else { return };
    let size = window.outer_size();
    let (cx, cy) = (pos.x + size.width as i32 / 2, pos.y + size.height as i32 / 2);
    let inside = window.available_monitors().any(|m| {
        let (p, s) = (m.position(), m.size());
        cx >= p.x && cx < p.x + s.width as i32 && cy >= p.y && cy < p.y + s.height as i32
    });
    if !inside {
        if let Some(m) = window.primary_monitor() {
            let (p, s) = (m.position(), m.size());
            window.set_inner_size(PhysicalSize::new(size.width.min(s.width), size.height.min(s.height.saturating_sub(80))));
            window.set_outer_position(PhysicalPosition::new(p.x + 80, p.y + 60));
        }
    }
}

/// Position + size of the window WITHOUT the sidebar (logical pixels), saved under this PC's name.
fn save_window_state(ctx: &Ctx, window: &Window, sidebar_open: bool) -> Result<Value, String> {
    let sf = window.scale_factor();
    let size = window.inner_size();
    let pos = window.outer_position().unwrap_or_default();
    let side = if sidebar_open { SIDEBAR_W } else { 0.0 };
    let st = json!({
        "w": ((size.width as f64 / sf) - side).max(MIN_W).round() as i64,
        "h": (size.height as f64 / sf).round() as i64,
        "x": ((pos.x as f64 / sf) + side).round() as i64,
        "y": (pos.y as f64 / sf).round() as i64,
    });
    core::persist_window_state(&ctx.config_file, &ctx.pc, &st)
}

fn save_widget_state(ctx: &Ctx, window: &Window, key: &str) {
    let sf = window.scale_factor();
    let size = window.inner_size();
    let pos = window.outer_position().unwrap_or_default();
    let st = json!({
        "w": (size.width as f64 / sf).round() as i64,
        "h": (size.height as f64 / sf).round() as i64,
        "x": (pos.x as f64 / sf).round() as i64,
        "y": (pos.y as f64 / sf).round() as i64,
    });
    let _ = core::persist_window_state(&ctx.config_file, key, &st);
}

/// Usable area (physical px) of a monitor: the primary one excludes the taskbar.
fn top_area(window: &Window, mon: &tao::monitor::MonitorHandle) -> (i32, i32, i32, i32) {
    let (p, s) = (mon.position(), mon.size());
    let primary = window.primary_monitor().map_or(false, |m| m.position() == p);
    match win::work_area() {
        Some(r) if primary && r.2 > r.0 && r.3 > r.1 => r,
        _ => (p.x, p.y, p.x + s.width as i32, p.y + s.height as i32),
    }
}

/// Size window 2 to the buttons and place it at the top of the screen.
fn fit_widget(window: &Window, w: f64, h: f64, x: Option<f64>) {
    let saved = x.map(|x| (x * window.scale_factor()).round() as i32);
    let found = saved.and_then(|px| window.available_monitors().find(|m| {
        let (p, s) = (m.position(), m.size());
        px >= p.x && px < p.x + s.width as i32
    }));
    let saved = if found.is_some() { saved } else { None };
    let Some(mon) = found.or_else(|| window.primary_monitor()) else { return };
    let (l, t, r, b) = top_area(window, &mon);
    let sf = mon.scale_factor();
    let pw = ((w * sf).ceil() as i32).min(r - l);
    let ph = ((h * sf).ceil() as i32).min(b - t);
    let px = saved.unwrap_or(l + (r - l - pw) / 2).clamp(l, r - pw);
    window.set_inner_size(PhysicalSize::new(pw as u32, ph as u32));
    window.set_outer_position(PhysicalPosition::new(px, t));
    window.set_visible(true);
}

/// After a drag: back to the top edge, keeping the horizontal place. Returns x in logical px.
fn snap_to_top(window: &Window) -> f64 {
    let pos = window.outer_position().unwrap_or_default();
    if let Some(mon) = window.current_monitor() {
        let (_, t, _, _) = top_area(window, &mon);
        if pos.y != t {
            window.set_outer_position(PhysicalPosition::new(pos.x, t));
        }
    }
    pos.x as f64 / window.scale_factor()
}

/// The window grows to the LEFT when a sidebar opens and shrinks back when it closes.
fn resize_for_sidebar(window: &Window, open: bool, was_open: &mut bool) {
    if window.is_maximized() {
        *was_open = open;
        return;
    }
    let sf = window.scale_factor();
    let add = (SIDEBAR_W * sf).round() as i32;
    let size = window.inner_size();
    let pos = window.outer_position().unwrap_or_default();
    let mon = window.current_monitor().map(|m| (m.position(), m.size()));
    if open && !*was_open {
        *was_open = true;
        window.set_min_inner_size(Some(LogicalSize::new(MIN_W + SIDEBAR_W, MIN_H)));
        let (mp, ms) = mon.unwrap_or((PhysicalPosition::new(0, 0), PhysicalSize::new(4000, 3000)));
        let new_w = (size.width as i32 + add).min(ms.width as i32);
        let mut new_x = (pos.x - add).max(mp.x);
        if new_x + new_w > mp.x + ms.width as i32 {
            new_x = mp.x + ms.width as i32 - new_w;
        }
        window.set_outer_position(PhysicalPosition::new(new_x, pos.y));
        window.set_inner_size(PhysicalSize::new(new_w as u32, size.height));
    } else if !open && *was_open {
        *was_open = false;
        window.set_min_inner_size(Some(LogicalSize::new(MIN_W, MIN_H)));
        let new_w = (size.width as i32 - add).max((MIN_W * sf) as i32);
        window.set_inner_size(PhysicalSize::new(new_w as u32, size.height));
        window.set_outer_position(PhysicalPosition::new(pos.x + add, pos.y));
    }
}

fn main() {
    let exe_path = std::env::current_exe().unwrap_or_default();
    let exe_dir = exe_path.parent().map(|p| p.to_path_buf()).unwrap_or_else(|| PathBuf::from("."));
    let mut candidates = Vec::new();
    if let Some(d) = std::env::var_os("TOOL_LAUNCHER_DATA_DIR") {
        candidates.push(PathBuf::from(d));
    }
    candidates.push(exe_dir.clone());
    if let Some(a) = std::env::var_os("APPDATA") {
        candidates.push(PathBuf::from(a).join("ToolLauncher"));
    }
    let data_dir = core::writable_dir(&candidates).unwrap_or(exe_dir);
    let ctx = Ctx {
        config_file: data_dir.join("app_config.json"),
        data_dir,
        exe: exe_path.to_string_lossy().to_string(),
        home: home_dir(),
        pc: std::env::var("TOOL_LAUNCHER_PCNAME")
            .or_else(|_| std::env::var("COMPUTERNAME"))
            .or_else(|_| std::env::var("HOSTNAME"))
            .unwrap_or_else(|_| "PC".into())
            .to_uppercase(),
    };

    let data = core::load_app_data(&ctx.config_file);
    let ws = core::window_state_for(&data, &ctx.pc).unwrap_or(Value::Null);
    let num = |k: &str, d: f64| ws.get(k).and_then(|v| v.as_f64()).unwrap_or(d);
    let (w, h) = (num("w", BASE_W).max(MIN_W), num("h", 700.0).max(MIN_H));

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    let widget_mode = std::env::args().any(|a| a == "--widget");
    MONITORS.store(event_loop.available_monitors().count().max(1), std::sync::atomic::Ordering::Relaxed);
    let widget_key = format!("{}::widget", ctx.pc);
    let mut wb = WindowBuilder::new()
        .with_title(if widget_mode { "Tool Launcher - buttons" } else { "Tool Launcher" })
        .with_window_icon(load_icon());
    if widget_mode {
        // second window: borderless bar locked to the top of the screen; the page sizes it to the buttons ("fitWidget")
        let on_top = data["settings"]["widget_on_top"].as_bool().unwrap_or(true);
        wb = wb.with_decorations(false).with_transparent(true).with_resizable(false).with_always_on_top(on_top)
            .with_inner_size(LogicalSize::new(200.0, 90.0)).with_visible(false);
        #[cfg(windows)]
        {
            use tao::platform::windows::WindowBuilderExtWindows;
            wb = wb.with_skip_taskbar(true).with_undecorated_shadow(false);
        }
    } else {
        wb = wb.with_always_on_top(data["settings"]["win1_on_top"].as_bool().unwrap_or(false)).with_inner_size(LogicalSize::new(w, h)).with_min_inner_size(LogicalSize::new(MIN_W, MIN_H));
        if ws.get("x").is_some() && ws.get("y").is_some() {
            wb = wb.with_position(LogicalPosition::new(num("x", 100.0), num("y", 60.0)));
        }
    }
    let window = wb.build(&event_loop).expect("window");
    if !widget_mode {
        ensure_visible(&window);
    }
    // saved horizontal place of window 2 (logical px); None = centred
    let mut widget_x: Option<f64> = data["window_states"][widget_key.as_str()]["x"].as_f64();
    window.set_theme(theme_of(data["settings"]["theme_mode"].as_str().unwrap_or("dark")));

    // WebView2 keeps its cache here instead of next to the exe
    let web_dir = std::env::var_os("LOCALAPPDATA")
        .map(|p| PathBuf::from(p).join("ToolLauncher").join("WebView2"))
        .unwrap_or_else(|| ctx.data_dir.join(".webview2"));
    let mut web_ctx = WebContext::new(Some(web_dir));
    let ipc_ctx = ctx.clone();
    let ipc_proxy = proxy.clone();
    let drop_proxy = proxy.clone();
    let builder = WebViewBuilder::new_with_web_context(&mut web_ctx)
        .with_initialization_script(BRIDGE_JS)
        .with_custom_protocol("app".into(), serve)
        .with_background_color(if widget_mode { (0, 0, 0, 0) } else { (28, 29, 32, 255) })
        .with_transparent(widget_mode)
        .with_drag_drop_handler(move |ev| {
            if widget_mode { return false; }
            // files dragged from Explorer onto the window -> the page makes buttons from them
            match ev {
                DragDropEvent::Enter { .. } => { let _ = drop_proxy.send_event(UserEvent::Eval("window.__tlHover(true)".into())); }
                DragDropEvent::Leave => { let _ = drop_proxy.send_event(UserEvent::Eval("window.__tlHover(false)".into())); }
                DragDropEvent::Drop { paths, .. } => {
                    let list: Vec<Value> = paths.iter().map(|p| Value::String(p.to_string_lossy().to_string())).collect();
                    let js = format!("window.__tlHover(false);window.__tlDrop({})", core::ascii_compact(&Value::Array(list)));
                    let _ = drop_proxy.send_event(UserEvent::Eval(js));
                }
                _ => {}
            }
            true
        })
        .with_ipc_handler(move |req: Request<String>| {
            let Ok(msg) = serde_json::from_str::<Value>(req.body()) else { return };
            let id = msg["id"].as_i64().unwrap_or(0);
            let cmd = msg["cmd"].as_str().unwrap_or("").to_string();
            let args = msg["args"].as_array().cloned().unwrap_or_default();
            let (ctx, proxy) = (ipc_ctx.clone(), ipc_proxy.clone());
            if cmd == "saveWindowState" {
                // needs the window, so the main thread answers it
                let _ = ipc_proxy.send_event(UserEvent::SaveState(id));
                return;
            }
            // every command runs on its own thread so dialogs / disk access never freeze the window
            std::thread::spawn(move || {
                let js = match handle(&cmd, &args, &ctx, &proxy) {
                    Ok(v) => format!("window.__tlResolve({id},true,{})", core::ascii_compact(&v)),
                    Err(e) => format!("window.__tlResolve({id},false,{})", core::ascii_compact(&Value::String(e))),
                };
                let _ = proxy.send_event(UserEvent::Eval(js));
            });
        })
        .with_url(if widget_mode { "app://localhost/index.html?widget=1" } else { "app://localhost/index.html" });
    #[cfg(windows)]
    let builder = builder.with_browser_accelerator_keys(false);
    let webview = match builder.build(&window) {
        Ok(w) => w,
        Err(e) => {
            rfd::MessageDialog::new()
                .set_level(rfd::MessageLevel::Error)
                .set_title("Tool Launcher")
                .set_description(format!(
                    "The Microsoft Edge WebView2 Runtime could not be started.\n\nInstall it from https://developer.microsoft.com/microsoft-edge/webview2/ and try again.\n\n{e}"
                ))
                .show();
            return;
        }
    };

    // follow Windows light/dark changes while the app runs
    {
        let p = proxy.clone();
        std::thread::spawn(move || {
            let mut last = win::system_dark();
            loop {
                std::thread::sleep(std::time::Duration::from_secs(2));
                let now = win::system_dark();
                if now != last {
                    last = now;
                    let _ = p.send_event(UserEvent::Eval(format!("window.__tlTheme({now})")));
                }
            }
        });
    }

    // system-tray icon: left click = show, menu = Show / Quit
    let tray_menu = tray_icon::menu::Menu::new();
    let show_item = tray_icon::menu::MenuItem::new("Show Tool Launcher", true, None);
    let quit_item = tray_icon::menu::MenuItem::new("Quit", true, None);
    let _ = tray_menu.append_items(&[&show_item, &quit_item]);
    let (show_id, quit_id) = (show_item.id().clone(), quit_item.id().clone());
    let p1 = proxy.clone();
    tray_icon::menu::MenuEvent::set_event_handler(Some(std::sync::Arc::new(move |e: tray_icon::menu::MenuEvent| {
        if e.id == show_id { let _ = p1.send_event(UserEvent::Show); } else if e.id == quit_id { let _ = p1.send_event(UserEvent::Quit); }
    })));
    let p2 = proxy.clone();
    tray_icon::TrayIconEvent::set_event_handler(Some(move |e: tray_icon::TrayIconEvent| {
        if let tray_icon::TrayIconEvent::Click { button: tray_icon::MouseButton::Left, button_state: tray_icon::MouseButtonState::Up, .. } = e {
            let _ = p2.send_event(UserEvent::Show);
        }
    }));
    let tray = if widget_mode { None } else { load_rgba()
        .and_then(|(r, w, h)| tray_icon::Icon::from_rgba(r, w, h).ok())
        .and_then(|ic| tray_icon::TrayIconBuilder::new().with_menu(Box::new(tray_menu)).with_tooltip("Tool Launcher").with_icon(ic).build().ok()) };

    let mut sidebar_open = false;
    let mut save_due: Option<Instant> = None;
    event_loop.run(move |event, _, flow| {
        let _keep_tray_alive = &tray;
        if save_due.map_or(false, |t| Instant::now() >= t) {
            save_due = None;
            if !window.is_minimized() {
                widget_x = Some(snap_to_top(&window));
                save_widget_state(&ctx, &window, &widget_key);
            }
        }
        if *flow != ControlFlow::Exit {
            *flow = save_due.map_or(ControlFlow::Wait, ControlFlow::WaitUntil);
        }
        match event {
            Event::UserEvent(UserEvent::Eval(js)) => {
                let _ = webview.evaluate_script(&js);
            }
            Event::UserEvent(UserEvent::Sidebar(open)) => resize_for_sidebar(&window, open, &mut sidebar_open),
            Event::UserEvent(UserEvent::Theme(mode)) => window.set_theme(theme_of(&mode)),
            Event::UserEvent(UserEvent::SaveState(id)) => {
                let payload = match if widget_mode { Err("second window".to_string()) } else { save_window_state(&ctx, &window, sidebar_open) } {
                    Ok(st) => json!({ "pcName": ctx.pc, "state": st }),
                    Err(e) => json!({ "pcName": ctx.pc, "error": e }),
                };
                let _ = webview.evaluate_script(&format!("window.__tlResolve({id},true,{})", core::ascii_compact(&payload)));
            }
            Event::UserEvent(UserEvent::Alert) => {
                if tray.is_some() { window.set_visible(true); window.set_minimized(false); }
                window.request_user_attention(Some(tao::window::UserAttentionType::Critical));
            }
            Event::UserEvent(UserEvent::OnTop(b)) => window.set_always_on_top(b),
            Event::UserEvent(UserEvent::FitWidget(w, h)) => {
                if widget_mode { fit_widget(&window, w, h, widget_x); }
            }
            Event::UserEvent(UserEvent::DragWidget) => { if widget_mode { let _ = window.drag_window(); } }
            // window 2 is closed by the main window killing its process, so save shortly after each move / resize
            Event::WindowEvent { event: WindowEvent::Moved(_), .. }
                if widget_mode && window.is_visible() => { save_due = Some(Instant::now() + Duration::from_millis(500)); }
            Event::UserEvent(UserEvent::Show) => { window.set_visible(true); window.set_minimized(false); window.set_focus(); }
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. }
                if tray.is_some() && PENDING.load(std::sync::atomic::Ordering::Relaxed) => { window.set_visible(false); }
            Event::UserEvent(UserEvent::Quit)
            | Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => {
                if !widget_mode {
                    if core::autosave_on(&ctx.config_file) {
                        let _ = save_window_state(&ctx, &window, sidebar_open);
                    }
                    kill_widget();
                } else if !window.is_minimized() && !window.is_maximized() {
                    save_widget_state(&ctx, &window, &widget_key);
                }
                *flow = ControlFlow::Exit;
            }
            _ => {}
        }
    });
}
