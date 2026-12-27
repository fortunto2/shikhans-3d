//! The whole page in one file, for people whose network does not let the site through (Rustam, 2026-12-26): hand it over on a
//! stick or in a messenger. It serves the files it carries to this computer only (127.0.0.1) and opens them in a window of
//! Edge, Chrome or another Chromium with the strong graphics card asked for, which a page by itself cannot do on Windows.
//! It needs no network, sends nothing anywhere, and ends when the window is closed.
#![cfg_attr(windows, windows_subsystem = "windows")]

use std::io::{BufRead, BufReader, Read, Result, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::atomic::{AtomicU32, Ordering::Relaxed};
use std::{env, thread, time::Duration};

include!(concat!(env!("OUT_DIR"), "/files.rs"));

const PORT: u16 = 47710; // always the same where it is free: the browser keeps settings and compiled shaders by address
const NAME: &str = "Shihans3D";
/// Seconds without a word from the page before the program ends. A browser wakes a hidden window once a minute.
const SILENCE: u32 = 150;
static QUIET: AtomicU32 = AtomicU32::new(0);
static HEARD: AtomicU32 = AtomicU32::new(0);
const PULSE: &str =
    "<script>{const f=()=>fetch('/alive').catch(()=>{});f();setInterval(f,15e3)}</script></body>";

fn kind(name: &str) -> &'static str {
    match name.rsplit('.').next().unwrap_or("") {
        "html" => "text/html; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json",
        "txt" => "text/plain; charset=utf-8",
        "svg" => "image/svg+xml",
        "jpg" => "image/jpeg",
        "png" => "image/png",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "woff2" => "font/woff2",
        "wasm" => "application/wasm",
        "m4a" => "audio/mp4",
        "mp3" => "audio/mpeg",
        "ogg" => "audio/ogg",
        _ => "application/octet-stream",
    }
}

/// `bytes=a-b`, `bytes=a-` or `bytes=-n` as a half-open range inside `len`. Safari plays no sound without it.
fn range(value: &str, len: usize) -> Option<(usize, usize)> {
    let (a, b) = value.trim().strip_prefix("bytes=")?.split_once('-')?;
    let (from, to) = match (a.trim(), b.trim()) {
        ("", n) => (len.saturating_sub(n.parse().ok()?), len),
        (a, "") => (a.parse().ok()?, len),
        (a, b) => (
            a.parse().ok()?,
            b.parse::<usize>().ok()?.saturating_add(1).min(len),
        ),
    };
    (from < to).then_some((from, to))
}

fn reply(s: &mut TcpStream, status: &str, extra: &str, body: &[u8], with_body: bool) -> Result<()> {
    write!(
        s,
        "HTTP/1.1 {status}\r\nContent-Length: {}\r\nCache-Control: no-store\r\n{extra}\r\n",
        body.len()
    )?;
    if with_body {
        s.write_all(body)?
    }
    s.flush()
}

fn serve(stream: TcpStream) -> Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(60)))?;
    stream.set_nodelay(true)?;
    let (mut out, mut lines) = (stream.try_clone()?, BufReader::new(stream));
    loop {
        let mut first = String::new();
        if lines.by_ref().take(8192).read_line(&mut first)? == 0 {
            return Ok(());
        }
        let (mut part, mut close) = (None, false);
        loop {
            let mut h = String::new();
            if lines.by_ref().take(8192).read_line(&mut h)? == 0 || h.trim().is_empty() {
                break;
            }
            if let Some((k, v)) = h.split_once(':') {
                if k.eq_ignore_ascii_case("range") {
                    part = Some(v.trim().to_string())
                }
                if k.eq_ignore_ascii_case("connection") {
                    close = v.trim().eq_ignore_ascii_case("close")
                }
            }
        }
        let mut words = first.split_whitespace();
        let (verb, target) = (words.next().unwrap_or(""), words.next().unwrap_or("/"));
        if verb != "GET" && verb != "HEAD" {
            return reply(&mut out, "405 Method Not Allowed", "", b"", false);
        }
        let path = target
            .split(['?', '#'])
            .next()
            .unwrap_or("/")
            .trim_start_matches('/');
        let name = if path.is_empty() { "index.html" } else { path };
        if name == "alive" {
            QUIET.store(0, Relaxed);
            HEARD.fetch_add(1, Relaxed);
            reply(
                &mut out,
                "200 OK",
                "Content-Type: text/plain\r\n",
                NAME.as_bytes(),
                verb == "GET",
            )?;
        } else if name == "heard" {
            // for the test of the built file: how often the page has spoken
            reply(
                &mut out,
                "200 OK",
                "Content-Type: text/plain\r\n",
                HEARD.load(Relaxed).to_string().as_bytes(),
                verb == "GET",
            )?;
        } else if name.starts_with("fly") {
            // the older, light page lives on the site only
            reply(
                &mut out,
                "302 Found",
                "Location: https://shihans3d.com/fly/\r\n",
                b"",
                false,
            )?;
        } else if name == "hold" || name == "hold/" {
            // the game is the second page of the same build
            let query = target.split_once('?').map_or(String::new(), |(_, q)| {
                format!("?{}", q.split('#').next().unwrap_or(""))
            });
            reply(
                &mut out,
                "302 Found",
                &format!("Location: /hold.html{query}\r\n"),
                b"",
                false,
            )?;
        } else if let Ok(i) = FILES.binary_search_by(|f| f.0.cmp(name)) {
            let head = format!("Content-Type: {}\r\nAccept-Ranges: bytes\r\n", kind(name));
            let body = FILES[i].1;
            if name.ends_with(".html") {
                // (every page: without it the program takes a silent window for a closed one and ends under the player)
                reply(
                    &mut out,
                    "200 OK",
                    &head,
                    String::from_utf8_lossy(body)
                        .replacen("</body>", PULSE, 1)
                        .as_bytes(),
                    verb == "GET",
                )?;
            } else if let Some((a, b)) = part.as_deref().and_then(|v| range(v, body.len())) {
                reply(
                    &mut out,
                    "206 Partial Content",
                    &format!(
                        "{head}Content-Range: bytes {a}-{}/{}\r\n",
                        b - 1,
                        body.len()
                    ),
                    &body[a..b],
                    verb == "GET",
                )?;
            } else {
                reply(&mut out, "200 OK", &head, body, verb == "GET")?;
            }
        } else if name.starts_with("hold/") {
            // (after the files: the game's own lie in hold/ too) its text route, film and council live on the site only
            reply(
                &mut out,
                "302 Found",
                &format!("Location: https://shihans3d.com/{name}\r\n"),
                b"",
                false,
            )?;
        } else {
            reply(&mut out, "404 Not Found", "", b"", false)?;
        }
        if close {
            return Ok(());
        }
    }
}

/// Is it this very program that already answers there (started twice)?
fn ours(port: u16) -> bool {
    let ask = || -> Result<bool> {
        let mut s =
            TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_millis(400))?;
        s.set_read_timeout(Some(Duration::from_millis(800)))?;
        s.write_all(b"GET /alive HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n")?;
        let mut t = String::new();
        s.read_to_string(&mut t)?;
        Ok(t.ends_with(NAME))
    };
    ask().unwrap_or(false)
}

fn browsers() -> Vec<PathBuf> {
    let var = |k: &str| env::var_os(k).map(PathBuf::from);
    if let Some(p) = var("SHIHANS_BROWSER") {
        return vec![p];
    }
    let mut v = Vec::new();
    if cfg!(windows) {
        for exe in [
            r"Microsoft\Edge\Application\msedge.exe",
            r"Google\Chrome\Application\chrome.exe",
            r"Yandex\YandexBrowser\Application\browser.exe",
        ] {
            v.extend(
                ["ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"]
                    .iter()
                    .filter_map(|k| var(k))
                    .map(|d| d.join(exe)),
            );
        }
    } else if cfg!(target_os = "macos") {
        for app in [
            "Google Chrome",
            "Microsoft Edge",
            "Yandex",
            "Brave Browser",
            "Chromium",
        ] {
            v.push(format!("/Applications/{app}.app/Contents/MacOS/{app}").into())
        }
    } else {
        for exe in [
            "google-chrome",
            "google-chrome-stable",
            "chromium",
            "chromium-browser",
            "microsoft-edge",
        ] {
            v.push(PathBuf::from("/usr/bin").join(exe))
        }
    }
    v.retain(|p| p.is_file());
    v
}

/// A folder of its own for the browser: a switch counts only for a browser started with it, and an open Edge would swallow it.
fn profile() -> PathBuf {
    let home = |rest: &str| env::var_os("HOME").map(|h| PathBuf::from(h).join(rest));
    let base = if cfg!(windows) {
        env::var_os("LOCALAPPDATA").map(PathBuf::from)
    } else if cfg!(target_os = "macos") {
        home("Library/Application Support")
    } else {
        home(".local/share")
    };
    base.unwrap_or_else(env::temp_dir).join(NAME)
}

fn open(url: &str) -> Option<Child> {
    for b in browsers() {
        let child = Command::new(b)
            .arg(format!("--app={url}"))
            .arg(format!("--user-data-dir={}", profile().display()))
            .args([
                "--no-first-run",
                "--no-default-browser-check",
                "--start-maximized",
                "--force_high_performance_gpu",
                "--force-high-performance-gpu",
            ])
            .spawn();
        if let Ok(c) = child {
            return Some(c);
        }
    }
    let (cmd, args): (&str, &[&str]) = if cfg!(windows) {
        ("cmd", &["/c", "start", ""])
    } else if cfg!(target_os = "macos") {
        ("open", &[])
    } else {
        ("xdg-open", &[])
    };
    let _ = Command::new(cmd).args(args).arg(url).spawn();
    None
}

fn main() {
    let only_serve = env::args().any(|a| a == "--serve");
    let mut found = None;
    for port in PORT..PORT + 20 {
        if let Ok(l) = TcpListener::bind(("127.0.0.1", port)) {
            found = Some((l, port));
            break;
        }
        if ours(port) {
            open(&format!("http://127.0.0.1:{port}/"));
            return;
        }
    }
    let (listener, port) = found.expect("no free port on this computer");
    let url = format!("http://127.0.0.1:{port}/");
    println!("{url}");
    thread::spawn(move || {
        for s in listener.incoming().flatten() {
            thread::spawn(move || {
                let _ = serve(s);
            });
        }
    });
    if only_serve {
        loop {
            thread::park()
        }
    }
    let mut window = open(&url);
    loop {
        // counted in steps, not by the clock: a laptop that slept has not been silent
        thread::sleep(Duration::from_secs(1));
        let quiet = QUIET.fetch_add(1, Relaxed);
        if let Some(c) = &mut window {
            if !matches!(c.try_wait(), Ok(None)) {
                window = None;
                if HEARD.load(Relaxed) > 0 {
                    QUIET.store(SILENCE - 20, Relaxed)
                } // closed; a page that lives elsewhere speaks within 15 s
            }
        } else if quiet
            > if HEARD.load(Relaxed) > 0 {
                SILENCE
            } else {
                600
            }
        {
            return;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ranges() {
        assert_eq!(range("bytes=0-1", 10), Some((0, 2)));
        assert_eq!(range("bytes=4-", 10), Some((4, 10)));
        assert_eq!(range("bytes=-3", 10), Some((7, 10)));
        assert_eq!(range("bytes=5-99", 10), Some((5, 10)));
        assert_eq!(range("bytes=10-", 10), None);
        assert_eq!(range("lines=1-2", 10), None);
    }

    #[test]
    fn the_page_is_inside() {
        assert!(
            FILES.windows(2).all(|w| w[0].0 < w[1].0),
            "sorted, or the search misses"
        );
        for name in ["index.html", "hold.html"] {
            let page = FILES
                .iter()
                .find(|f| f.0 == name)
                .unwrap_or_else(|| panic!("no {name}"))
                .1;
            assert!(
                String::from_utf8_lossy(page).contains("</body>"),
                "the pulse has no place to go in {name}"
            );
        }
    }
}
