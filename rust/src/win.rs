//! Windows-only helpers: launching, shell icons, power, startup, theme.
#![allow(clippy::missing_safety_doc)]

#[cfg(windows)]
mod imp {
    use base64::Engine;
    use std::ffi::{c_void, OsStr};
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    use windows::core::PCWSTR;
    use windows::Win32::Graphics::Gdi::{
        DeleteObject, GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP, BITMAPINFO, BITMAPINFOHEADER, BI_RGB,
        DIB_RGB_COLORS, HGDIOBJ,
    };
    use windows::Win32::Storage::FileSystem::{FILE_ATTRIBUTE_NORMAL, FILE_FLAGS_AND_ATTRIBUTES};
    use windows::Win32::UI::Shell::{ShellExecuteW, SHGetFileInfoW, SHFILEINFOW, SHGFI_ICON, SHGFI_USEFILEATTRIBUTES};
    use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo, HICON, ICONINFO, SW_SHOWNORMAL};
    use winreg::enums::{HKEY_CURRENT_USER, KEY_READ, KEY_WRITE};
    use winreg::RegKey;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const RUN_KEY: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";

    fn wide(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(Some(0)).collect()
    }

    /// Opens a file / folder / program / web address the way double-clicking it in Explorer would.
    pub fn launch(path: &str) -> Result<(), String> {
        let p = path.trim().trim_matches('"');
        if p.is_empty() {
            return Err("No path".into());
        }
        let target = if p.to_lowercase().starts_with("www.") { format!("https://{p}") } else { p.to_string() };
        let (op, file) = (wide("open"), wide(&target));
        let r = unsafe { ShellExecuteW(None, PCWSTR(op.as_ptr()), PCWSTR(file.as_ptr()), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL) };
        let code = r.0 as isize;
        if code > 32 {
            return Ok(());
        }
        Err(match code {
            2 => "The system cannot find the file specified.".into(),
            3 => "The system cannot find the path specified.".into(),
            5 => "Access is denied.".into(),
            31 => "There is no program associated with this file type.".into(),
            c => format!("Windows could not open it (error {c})."),
        })
    }

    pub fn show_in_folder(path: &str) {
        let _ = Command::new("explorer.exe").raw_arg(format!("/select,\"{}\"", path.replace('/', "\\"))).spawn();
    }

    unsafe fn hicon_to_rgba(icon: HICON) -> Option<(Vec<u8>, u32, u32)> {
        let mut info = ICONINFO::default();
        GetIconInfo(icon, &mut info).ok()?;
        let free = |i: &ICONINFO| {
            if !i.hbmColor.is_invalid() {
                let _ = DeleteObject(HGDIOBJ(i.hbmColor.0));
            }
            if !i.hbmMask.is_invalid() {
                let _ = DeleteObject(HGDIOBJ(i.hbmMask.0));
            }
        };
        if info.hbmColor.is_invalid() {
            free(&info);
            return None;
        }
        let mut bm = BITMAP::default();
        GetObjectW(HGDIOBJ(info.hbmColor.0), std::mem::size_of::<BITMAP>() as i32, Some(&mut bm as *mut _ as *mut c_void));
        let (w, h) = (bm.bmWidth, bm.bmHeight);
        if w <= 0 || h <= 0 {
            free(&info);
            return None;
        }
        let hdc = GetDC(None);
        let read = |hbm: windows::Win32::Graphics::Gdi::HBITMAP| -> Vec<u8> {
            let mut bi = BITMAPINFO::default();
            bi.bmiHeader = BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -h, // top-down
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            };
            let mut buf = vec![0u8; (w * h * 4) as usize];
            GetDIBits(hdc, hbm, 0, h as u32, Some(buf.as_mut_ptr() as *mut c_void), &mut bi, DIB_RGB_COLORS);
            buf
        };
        let mut color = read(info.hbmColor);
        let has_alpha = color.chunks_exact(4).any(|p| p[3] != 0);
        let mask = if !has_alpha && !info.hbmMask.is_invalid() { Some(read(info.hbmMask)) } else { None };
        ReleaseDC(None, hdc);
        free(&info);
        for (i, px) in color.chunks_exact_mut(4).enumerate() {
            px.swap(0, 2); // BGRA -> RGBA
            if let Some(m) = &mask {
                px[3] = if m[i * 4] > 127 { 0 } else { 255 }; // AND mask: white = transparent
            }
        }
        Some((color, w as u32, h as u32))
    }

    /// The icon Windows shows for a file / folder / web address, as a PNG data URL.
    pub fn file_icon(path: &str) -> Option<String> {
        let p = path.trim().trim_matches('"');
        let low = p.to_lowercase();
        let (name, attrs, flags) = if p.is_empty() {
            ("file.txt".to_string(), FILE_ATTRIBUTE_NORMAL.0, SHGFI_ICON | SHGFI_USEFILEATTRIBUTES)
        } else if low.contains("://") || low.starts_with("www.") {
            ("page.html".to_string(), FILE_ATTRIBUTE_NORMAL.0, SHGFI_ICON | SHGFI_USEFILEATTRIBUTES)
        } else if !p.starts_with("\\\\") && std::path::Path::new(p).exists() {
            (p.to_string(), 0, SHGFI_ICON)
        } else {
            let ext = std::path::Path::new(p).extension()?.to_string_lossy().to_string();
            (format!("file.{ext}"), FILE_ATTRIBUTE_NORMAL.0, SHGFI_ICON | SHGFI_USEFILEATTRIBUTES)
        };
        let wname = wide(&name);
        let mut sfi = SHFILEINFOW::default();
        let ok = unsafe {
            SHGetFileInfoW(PCWSTR(wname.as_ptr()), FILE_FLAGS_AND_ATTRIBUTES(attrs), Some(&mut sfi), std::mem::size_of::<SHFILEINFOW>() as u32, flags)
        };
        if ok == 0 || sfi.hIcon.is_invalid() {
            return None;
        }
        let img = unsafe { hicon_to_rgba(sfi.hIcon) };
        unsafe { let _ = DestroyIcon(sfi.hIcon); }
        let (rgba, w, h) = img?;
        let mut png_bytes = Vec::new();
        {
            let mut enc = png::Encoder::new(&mut png_bytes, w, h);
            enc.set_color(png::ColorType::Rgba);
            enc.set_depth(png::BitDepth::Eight);
            let mut wr = enc.write_header().ok()?;
            wr.write_image_data(&rgba).ok()?;
        }
        Some(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(png_bytes)))
    }

    fn run_hidden(cmd: &str, args: &[&str]) -> Result<(), String> {
        Command::new(cmd).args(args).creation_flags(CREATE_NO_WINDOW).spawn().map(|_| ()).map_err(|e| e.to_string())
    }
    pub fn power(action: &str) -> Result<(), String> {
        match action {
            "sleep" => run_hidden("rundll32.exe", &["powrprof.dll,SetSuspendState", "0,1,0"]),
            "signout" => run_hidden("shutdown", &["/l"]),
            "restart" => run_hidden("shutdown", &["/r", "/t", "0"]),
            "shutdown" => run_hidden("shutdown", &["/s", "/t", "0"]),
            _ => Err("Unknown action".into()),
        }
    }
    pub fn lock() -> Result<(), String> {
        run_hidden("rundll32.exe", &["user32.dll,LockWorkStation"])
    }
    /// Windows toast notification (through PowerShell's own app id, so it works for an unpackaged exe).
    pub fn toast(title: &str, body: &str) {
        let script = "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null; \
$t = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02); \
$n = $t.GetElementsByTagName('text'); \
$n.Item(0).AppendChild($t.CreateTextNode($env:TL_TITLE)) | Out-Null; \
$n.Item(1).AppendChild($t.CreateTextNode($env:TL_BODY)) | Out-Null; \
$toast = [Windows.UI.Notifications.ToastNotification]::new($t); \
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe').Show($toast)";
        let _ = Command::new("powershell.exe")
            .args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", script])
            .env("TL_TITLE", title)
            .env("TL_BODY", body)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();
    }

    /// Is `name` ("chrome" / "chrome.exe") registered under App Paths? (programs that are not on PATH)
    pub fn app_path_exists(name: &str) -> bool {
        use winreg::enums::HKEY_LOCAL_MACHINE;
        let base = "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\";
        let names = if name.to_lowercase().ends_with(".exe") { vec![name.to_string()] } else { vec![format!("{name}.exe"), name.to_string()] };
        for hive in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
            let root = RegKey::predef(hive);
            for n in &names {
                if root.open_subkey_with_flags(format!("{base}{n}"), KEY_READ).is_ok() { return true; }
            }
        }
        false
    }

    /// Usable desktop area of the primary monitor (the screen minus the taskbar): left, top, right, bottom in pixels.
    pub fn work_area() -> Option<(i32, i32, i32, i32)> {
        use windows::Win32::Foundation::RECT;
        use windows::Win32::UI::WindowsAndMessaging::{SystemParametersInfoW, SPI_GETWORKAREA, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS};
        let mut r = RECT::default();
        unsafe {
            SystemParametersInfoW(SPI_GETWORKAREA, 0, Some(&mut r as *mut RECT as *mut core::ffi::c_void), SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0)).ok()?;
        }
        Some((r.left, r.top, r.right, r.bottom))
    }

    pub fn startup_get() -> bool {
        RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey_with_flags(RUN_KEY, KEY_READ)
            .and_then(|k| k.get_value::<String, _>("ToolLauncher"))
            .is_ok()
    }
    pub fn startup_set(on: bool, exe: &str) -> bool {
        if let Ok(k) = RegKey::predef(HKEY_CURRENT_USER).open_subkey_with_flags(RUN_KEY, KEY_READ | KEY_WRITE) {
            if on {
                let _ = k.set_value("ToolLauncher", &format!("\"{exe}\""));
            } else {
                let _ = k.delete_value("ToolLauncher");
            }
        }
        startup_get()
    }
    /// Windows "app mode" = dark?
    pub fn system_dark() -> bool {
        RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey_with_flags("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize", KEY_READ)
            .and_then(|k| k.get_value::<u32, _>("AppsUseLightTheme"))
            .map(|v| v == 0)
            .unwrap_or(true)
    }
}

#[cfg(windows)]
pub use imp::*;

// Not Windows: harmless stubs so the project still type-checks on other systems.
#[cfg(not(windows))]
mod stub {
    pub fn launch(_: &str) -> Result<(), String> { Err("Only available on Windows".into()) }
    pub fn show_in_folder(_: &str) {}
    pub fn file_icon(_: &str) -> Option<String> { None }
    pub fn power(_: &str) -> Result<(), String> { Err("Power actions are only available on Windows".into()) }
    pub fn lock() -> Result<(), String> { Err("Lock is only available on Windows".into()) }
    pub fn toast(_: &str, _: &str) {}
    pub fn startup_get() -> bool { false }
    pub fn app_path_exists(_: &str) -> bool { false }
    pub fn work_area() -> Option<(i32, i32, i32, i32)> { None }
    pub fn startup_set(_: bool, _: &str) -> bool { false }
    pub fn system_dark() -> bool { true }
}
#[cfg(not(windows))]
pub use stub::*;
