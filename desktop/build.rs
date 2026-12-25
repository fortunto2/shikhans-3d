//! Lists every file of the built page (SHIKHANS_DIST, or ../dist) as a table that main.rs compiles in.
use std::{env, fs, path::{Path, PathBuf}};

fn walk(dir: &Path, root: &Path, out: &mut Vec<(String, PathBuf)>) {
    for e in fs::read_dir(dir).unwrap_or_else(|e| panic!("{}: {e}. Run `npm run build` first", dir.display())) {
        let p = e.unwrap().path();
        if p.is_dir() { walk(&p, root, out) } else { out.push((p.strip_prefix(root).unwrap().to_str().unwrap().replace('\\', "/"), p)) }
    }
}

fn main() {
    println!("cargo:rerun-if-env-changed=SHIKHANS_DIST");
    let here = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let dist = fs::canonicalize(env::var("SHIKHANS_DIST").map_or(here.join("../dist"), PathBuf::from)).expect("no built page: run `npm run build` first");
    println!("cargo:rerun-if-changed={}", dist.display());
    let mut files = vec![("favicon.svg".to_string(), here.join("icon.svg"))];
    walk(&dist, &dist, &mut files);
    assert!(files.iter().any(|f| f.0 == "index.html"), "no index.html in {}", dist.display());
    files.sort();
    let rows: String = files.iter().map(|(n, p)| format!("({n:?}, include_bytes!({:?})),\n", p.to_str().unwrap())).collect();
    fs::write(Path::new(&env::var("OUT_DIR").unwrap()).join("files.rs"), format!("pub static FILES: &[(&str, &[u8])] = &[\n{rows}];\n")).unwrap();
    #[cfg(windows)]
    winresource::WindowsResource::new().set_icon("icon.ico").set("ProductName", "Shikhans 3D").set("FileDescription", "Shikhans 3D").compile().unwrap();
}
