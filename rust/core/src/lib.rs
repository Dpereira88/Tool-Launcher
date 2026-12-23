//! Pure logic of the Tool Launcher host: config files, settings defaults, example config.
//! No windowing code in here, so it can be unit-tested on any OS.
use serde_json::{json, Map, Value};
use std::fs;
use std::path::{Path, PathBuf};

/// JSON text like Python's `json.dump(indent=4, ensure_ascii=True)`:
/// non-ASCII characters become \uXXXX, so the files stay readable by the old Python app.
pub fn ascii_json(v: &Value) -> String {
    let mut buf = Vec::new();
    let fmt = serde_json::ser::PrettyFormatter::with_indent(b"    ");
    let mut ser = serde_json::Serializer::with_formatter(&mut buf, fmt);
    serde::Serialize::serialize(v, &mut ser).expect("serialise json");
    let s = String::from_utf8(buf).expect("utf8");
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        if (c as u32) < 0x80 {
            out.push(c);
        } else {
            let mut units = [0u16; 2];
            for u in c.encode_utf16(&mut units) {
                out.push_str(&format!("\\u{:04x}", u));
            }
        }
    }
    out
}

/// Compact JSON with non-ASCII escaped (safe to paste into a JavaScript call).
pub fn ascii_compact(v: &Value) -> String {
    let s = serde_json::to_string(v).expect("serialise json");
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        if (c as u32) < 0x80 {
            out.push(c);
        } else {
            let mut units = [0u16; 2];
            for u in c.encode_utf16(&mut units) {
                out.push_str(&format!("\\u{:04x}", u));
            }
        }
    }
    out
}

pub fn read_json(path: &Path) -> Result<Value, String> {
    let text = fs::read_to_string(path).map_err(|e| e.to_string())?;
    serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|e| e.to_string())
}

pub fn write_json(path: &Path, v: &Value) -> Result<(), String> {
    fs::write(path, ascii_json(v)).map_err(|e| e.to_string())
}

pub fn default_settings() -> Map<String, Value> {
    let v = json!({
        "font_size": 13, "text_anchor": "center",
        "topic_color": "#3a7ebf", "topic_font": "bold", "subtopic_color": "", "subtopic_font": "italic",
        "btn_columns": 3, "btn_square": true, "btn_height": 72,
        "theme_mode": "dark", "layout_version": 2, "scroll_speed": 2
    });
    v.as_object().cloned().unwrap()
}

/// Loads app_config.json (defaults + migration of the old layout). A corrupt file is kept as `.corrupt-<time>`.
pub fn load_app_data(config_file: &Path) -> Value {
    let mut data: Value = json!({ "configs_list": [], "settings": Value::Object(default_settings()) });
    if config_file.exists() {
        match read_json(config_file) {
            Ok(v) if v.is_object() => data = v,
            _ => {
                let stamp = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
                let mut bak = config_file.as_os_str().to_owned();
                bak.push(format!(".corrupt-{stamp}"));
                let _ = fs::copy(config_file, PathBuf::from(bak));
            }
        }
    }
    let obj = data.as_object_mut().unwrap();
    if !obj.get("configs_list").map(|v| v.is_array()).unwrap_or(false) {
        obj.insert("configs_list".into(), json!([]));
    }
    let mut st = obj.get("settings").and_then(|v| v.as_object().cloned()).unwrap_or_default();
    let layout = st.get("layout_version").and_then(|v| v.as_i64()).unwrap_or(1);
    if layout < 2 {
        st.insert("btn_columns".into(), json!(3));
        st.insert("btn_square".into(), json!(true));
        st.insert("text_anchor".into(), json!("center"));
        st.insert("layout_version".into(), json!(2));
    }
    for (k, v) in default_settings() {
        st.entry(k).or_insert(v);
    }
    obj.insert("settings".into(), Value::Object(st));
    data
}

pub fn unique_name(list: &[Value], name: &str) -> String {
    let taken: Vec<&str> = list.iter().filter_map(|c| c.get("name").and_then(|n| n.as_str())).collect();
    let mut n = name.to_string();
    let mut i = 2;
    while taken.contains(&n.as_str()) {
        n = format!("{name} ({i})");
        i += 1;
    }
    n
}

fn example_tool(pos: u32, name: &str, path: &str, icon: &str) -> Value {
    json!({
        "name": name, "path": path, "pos_id": pos.to_string(), "color": "#3a7ebf", "btn_color": "",
        "text_color": "", "icon_color": "", "invert": false, "icon_size": 0, "text_size": 0,
        "bar_width": 22, "bar_height": 3, "icon": icon, "icon_mode": "both", "wide": false
    })
}

/// First run with no config at all: create "Examples" (Explorer folder + google.pt). Never overwrites a file.
pub fn ensure_example_config(data: &mut Value, data_dir: &Path, home: &Path) -> bool {
    let list = data["configs_list"].as_array_mut().unwrap();
    if !list.is_empty() {
        return false;
    }
    let tools = json!({ "Examples": { "": [
        example_tool(1, "Open folder (Explorer)", &home.to_string_lossy(), "📁"),
        example_tool(2, "Google", "https://www.google.pt", "🌐"),
    ] } });
    for folder in [data_dir.to_path_buf(), home.join("ToolLauncher")] {
        if fs::create_dir_all(&folder).is_err() {
            continue;
        }
        let p = folder.join("examples_config.json");
        if !p.exists() && write_json(&p, &tools).is_err() {
            continue;
        }
        let name = unique_name(list, "Examples");
        list.push(json!({ "name": name, "path": p.to_string_lossy() }));
        return true;
    }
    false
}

pub fn backup_once(path: &Path, suffix: &str) -> bool {
    let mut b = path.as_os_str().to_owned();
    b.push(suffix);
    let b = PathBuf::from(b);
    if b.exists() {
        return true;
    }
    fs::copy(path, b).is_ok()
}

/// (exists, is_dir). UNC paths are never touched (they can block for a long time).
pub fn path_info(p: &str) -> (bool, bool) {
    let p = p.trim().trim_matches('"');
    if p.is_empty() || p.starts_with("\\\\") {
        return (false, false);
    }
    match fs::metadata(p) {
        Ok(m) => (true, m.is_dir()),
        Err(_) => (false, false),
    }
}

// ───────────── window position / size, remembered per computer name ─────────────

/// UTC time as ISO-8601 text (no external crate needed).
pub fn iso_now() -> String {
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) as i64;
    let (days, rem) = (secs.div_euclid(86_400), secs.rem_euclid(86_400));
    // civil-from-days (Howard Hinnant)
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + if m <= 2 { 1 } else { 0 };
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z", rem / 3600, rem % 3600 / 60, rem % 60)
}

/// The window state of this PC, or the old single `window_state` when this PC has none yet.
pub fn window_state_for(data: &Value, pc: &str) -> Option<Value> {
    data.get("window_states").and_then(|m| m.get(pc)).filter(|v| v.is_object()).cloned()
        .or_else(|| data.get("window_state").filter(|v| v.is_object()).cloned())
}

/// Stores `{w,h,x,y}` under this PC's name (other PCs are left alone) and also in the old
/// `window_state` key so the Python version keeps working. Returns the saved entry.
pub fn persist_window_state(config_file: &Path, pc: &str, st: &Value) -> Result<Value, String> {
    let mut data = read_json(config_file).unwrap_or_else(|_| json!({ "configs_list": [], "settings": {} }));
    if !data.is_object() {
        data = json!({ "configs_list": [], "settings": {} });
    }
    let pick = |k: &str| st.get(k).cloned().unwrap_or(Value::Null);
    let plain = json!({ "w": pick("w"), "h": pick("h"), "x": pick("x"), "y": pick("y") });
    let mut saved = plain.clone();
    saved["saved_at"] = json!(iso_now());
    let states = data.as_object_mut().unwrap().entry("window_states").or_insert_with(|| json!({}));
    if !states.is_object() {
        *states = json!({});
    }
    states[pc] = saved.clone();
    data["window_state"] = plain;
    write_json(config_file, &data)?;
    Ok(saved)
}

/// "Save automatically when closing" (default: on).
pub fn autosave_on(config_file: &Path) -> bool {
    match read_json(config_file) {
        Ok(d) => d["settings"]["window_autosave"].as_bool().unwrap_or(true),
        Err(_) => true,
    }
}

/// The page may save app_config.json at any time, but the window fields belong to the shell:
/// copy them from the file on disk over whatever the page sent.
pub fn keep_shell_fields(new_data: &mut Value, config_file: &Path) {
    let disk = read_json(config_file).ok();
    if let Some(obj) = new_data.as_object_mut() {
        obj.remove("window_states");
        obj.remove("window_state");
        if let Some(d) = disk {
            for k in ["window_states", "window_state"] {
                if let Some(v) = d.get(k) {
                    obj.insert(k.into(), v.clone());
                }
            }
        }
    }
}

/// Folder for app_config.json: the program's folder if it is writable, otherwise `fallback`.
pub fn writable_dir(candidates: &[PathBuf]) -> Option<PathBuf> {
    for d in candidates {
        if fs::create_dir_all(d).is_err() {
            continue;
        }
        let t = d.join(".tl-write-test");
        if fs::write(&t, b"x").is_ok() {
            let _ = fs::remove_file(&t);
            return Some(d.clone());
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("tlcore-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn ascii_escapes_like_python() {
        let v = json!({ "a": "café 😀 ok", "n": 1 });
        let s = ascii_json(&v);
        assert!(s.is_ascii());
        assert!(s.contains("caf\\u00e9"));
        assert!(s.contains("\\ud83d\\ude00")); // surrogate pair, same as Python
        assert!(s.contains("    \"a\"")); // 4-space indent
        assert_eq!(serde_json::from_str::<Value>(&s).unwrap(), v);
    }

    #[test]
    fn compact_is_ascii_and_single_line() {
        let s = ascii_compact(&json!({ "e": "😀\u{2028}x" }));
        assert!(s.is_ascii() && !s.contains('\n'));
        assert_eq!(serde_json::from_str::<Value>(&s).unwrap()["e"], "😀\u{2028}x");
    }

    #[test]
    fn defaults_and_migration() {
        let d = tmp("mig");
        let f = d.join("app_config.json");
        fs::write(&f, "\u{feff}{\"configs_list\":[{\"name\":\"A\",\"path\":\"x\"}],\"settings\":{\"btn_columns\":5,\"font_size\":9}}").unwrap();
        let data = load_app_data(&f);
        let st = &data["settings"];
        assert_eq!(st["btn_columns"], 3); // old layout -> migrated
        assert_eq!(st["font_size"], 9); // user value kept
        assert_eq!(st["scroll_speed"], 2); // new default added
        assert_eq!(st["layout_version"], 2);
        // new layout is NOT migrated again
        fs::write(&f, "{\"settings\":{\"layout_version\":2,\"btn_columns\":5}}").unwrap();
        assert_eq!(load_app_data(&f)["settings"]["btn_columns"], 5);
    }

    #[test]
    fn corrupt_file_is_kept_and_defaults_used() {
        let d = tmp("bad");
        let f = d.join("app_config.json");
        fs::write(&f, "{ not json").unwrap();
        let data = load_app_data(&f);
        assert_eq!(data["configs_list"].as_array().unwrap().len(), 0);
        let n = fs::read_dir(&d).unwrap().filter(|e| e.as_ref().unwrap().file_name().to_string_lossy().contains(".corrupt-")).count();
        assert_eq!(n, 1);
    }

    #[test]
    fn example_config_first_run_only() {
        let d = tmp("ex");
        let home = tmp("home");
        let mut data = load_app_data(&d.join("app_config.json"));
        assert!(ensure_example_config(&mut data, &d, &home));
        let cfg = &data["configs_list"][0];
        assert_eq!(cfg["name"], "Examples");
        let tools = read_json(Path::new(cfg["path"].as_str().unwrap())).unwrap();
        assert_eq!(tools["Examples"][""].as_array().unwrap().len(), 2);
        assert_eq!(tools["Examples"][""][1]["path"], "https://www.google.pt");
        assert!(!ensure_example_config(&mut data, &d, &home)); // already has a config
        assert_eq!(unique_name(data["configs_list"].as_array().unwrap(), "Examples"), "Examples (2)");
    }

    #[test]
    fn backup_is_made_once() {
        let d = tmp("bak");
        let f = d.join("a.json");
        fs::write(&f, "1").unwrap();
        assert!(backup_once(&f, ".with_subcategories.bak"));
        fs::write(&f, "2").unwrap();
        assert!(backup_once(&f, ".with_subcategories.bak"));
        assert_eq!(fs::read_to_string(d.join("a.json.with_subcategories.bak")).unwrap(), "1");
    }

    #[test]
    fn window_state_per_pc() {
        let d = tmp("win");
        let f = d.join("app_config.json");
        write_json(&f, &json!({ "configs_list": [], "settings": {}, "window_state": { "w": 450, "h": 760, "x": 1, "y": 2 } })).unwrap();
        let data = read_json(&f).unwrap();
        assert_eq!(window_state_for(&data, "PC-A").unwrap()["w"], 450); // nothing for this PC yet -> old single state
        let a = persist_window_state(&f, "PC-A", &json!({ "w": 520, "h": 640, "x": 320, "y": 40 })).unwrap();
        assert!(a["saved_at"].as_str().unwrap().ends_with('Z'));
        persist_window_state(&f, "PC-B", &json!({ "w": 500, "h": 600, "x": 300, "y": 100 })).unwrap();
        let data = read_json(&f).unwrap();
        assert_eq!(window_state_for(&data, "PC-A").unwrap()["w"], 520);
        assert_eq!(window_state_for(&data, "PC-B").unwrap()["h"], 600);
        assert_eq!(data["window_state"]["w"], 500); // last saved, kept for the Python app
        assert_eq!(window_state_for(&data, "PC-C").unwrap()["w"], 500); // new PC -> last saved
        assert!(data["configs_list"].is_array() && data["settings"].is_object()); // nothing else was lost
    }

    #[test]
    fn autosave_flag_and_shell_fields() {
        let d = tmp("auto");
        let f = d.join("app_config.json");
        assert!(autosave_on(&f)); // no file -> on
        write_json(&f, &json!({ "settings": { "window_autosave": false }, "window_states": { "X": { "w": 1 } }, "window_state": { "w": 1 } })).unwrap();
        assert!(!autosave_on(&f));
        let mut page_copy = json!({ "settings": { "a": 1 }, "window_states": { "X": { "w": 999 } }, "window_state": { "w": 999 } });
        keep_shell_fields(&mut page_copy, &f);
        assert_eq!(page_copy["window_states"]["X"]["w"], 1); // the page's stale copy is ignored
        assert_eq!(page_copy["window_state"]["w"], 1);
        assert_eq!(page_copy["settings"]["a"], 1);
    }

    #[test]
    fn iso_now_shape() {
        let t = iso_now();
        assert_eq!(t.len(), 20);
        assert!(t.starts_with("20") && &t[10..11] == "T");
    }

    #[test]
    fn path_info_rules() {
        let d = tmp("pi");
        assert_eq!(path_info(d.to_str().unwrap()), (true, true));
        assert_eq!(path_info("\\\\server\\share\\x"), (false, false));
        assert_eq!(path_info(""), (false, false));
        assert_eq!(path_info("/definitely/not/here"), (false, false));
    }
}
