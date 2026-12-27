//! Lists every file of the built page (SHIHANS_DIST, or ../dist) as a table that main.rs compiles in.
use std::{
    env, fs,
    path::{Path, PathBuf},
};

fn walk(dir: &Path, root: &Path, out: &mut Vec<(String, PathBuf)>) {
    for e in fs::read_dir(dir)
        .unwrap_or_else(|e| panic!("{}: {e}. Run `npm run build` first", dir.display()))
    {
        let p = e.unwrap().path();
        if p.is_dir() {
            walk(&p, root, out)
        } else {
            out.push((
                p.strip_prefix(root)
                    .unwrap()
                    .to_str()
                    .unwrap()
                    .replace('\\', "/"),
                p,
            ))
        }
    }
}

fn main() {
    println!("cargo:rerun-if-env-changed=SHIHANS_DIST");
    let here = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let dist =
        fs::canonicalize(env::var("SHIHANS_DIST").map_or(here.join("../dist"), PathBuf::from))
            .expect("no built page: run `npm run build` first");
    println!("cargo:rerun-if-changed={}", dist.display());
    let mut files = vec![("favicon.svg".to_string(), here.join("icon.svg"))];
    walk(&dist, &dist, &mut files);
    assert!(
        files.iter().any(|f| f.0 == "index.html"),
        "no index.html in {}",
        dist.display()
    );
    files.sort();
    let rows: String = files
        .iter()
        .map(|(n, p)| format!("({n:?}, include_bytes!({:?})),\n", p.to_str().unwrap()))
        .collect();
    fs::write(
        Path::new(&env::var("OUT_DIR").unwrap()).join("files.rs"),
        format!("pub static FILES: &[(&str, &[u8])] = &[\n{rows}];\n"),
    )
    .unwrap();
    // Windows built on another system: the icon and the name through zig's resource compiler, the same zig that links it.
    if !cfg!(windows) && env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let out = PathBuf::from(env::var("OUT_DIR").unwrap());
        let (rc, res) = (out.join("shihans.rc"), out.join("shihans.res"));
        let row = |k: &str| format!("VALUE \"{k}\", \"Shihans 3D\"\n");
        fs::write(&rc, format!("1 ICON {:?}\n1 VERSIONINFO\nFILEVERSION 1,0,0,0\nPRODUCTVERSION 1,0,0,0\nBEGIN\nBLOCK \"StringFileInfo\" BEGIN BLOCK \"040904b0\" BEGIN\n{}{}END END\nBLOCK \"VarFileInfo\" BEGIN VALUE \"Translation\", 0x409, 1200 END\nEND\n", here.join("icon.ico").to_str().unwrap(), row("ProductName"), row("FileDescription"))).unwrap();
        let done = std::process::Command::new("zig")
            .args(["rc", "/fo"])
            .arg(&res)
            .arg("--")
            .arg(&rc)
            .status()
            .expect("zig is not installed");
        assert!(done.success(), "zig rc failed");
        println!("cargo:rustc-link-arg={}", res.display());
    }
    #[cfg(windows)]
    winresource::WindowsResource::new()
        .set_icon("icon.ico")
        .set("ProductName", "Shihans 3D")
        .set("FileDescription", "Shihans 3D")
        .compile()
        .unwrap();
}
