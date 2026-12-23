// Links the Windows resource file (exe icon + manifest) when building for Windows.
// assets/app.res is made from assets/app.rc with `zig rc` (or `rc.exe` / `windres` on Windows).
fn main() {
    println!("cargo:rerun-if-changed=assets/app.res");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let res = std::path::Path::new(&std::env::var("CARGO_MANIFEST_DIR").unwrap()).join("assets/app.res");
        if res.exists() {
            println!("cargo:rustc-link-arg-bins={}", res.display());
        }
    }
}
