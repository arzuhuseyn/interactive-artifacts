use super::write_new;
use serde_json::json;
use std::{fs, io, path::Path, time::Duration};

pub fn init(dir: &Path, kind: &str) -> io::Result<()> {
    let (main, vendor) = match kind {
        "react" => (
            include_str!("../templates/react/main.js"),
            include_str!("../templates/react/vendor.js"),
        ),
        "vue" => (
            include_str!("../templates/vue/main.js"),
            include_str!("../templates/vue/vendor.js"),
        ),
        _ => return Err(io::Error::other("Choose vanilla, react or vue")),
    };
    fs::create_dir(dir)?;
    let config = json!({"profile":"offline-web","title":format!("{kind} studio"),"description":"Offline counter","version":"1.0.0","entry":"index.html","files":["index.html","main.js","style.css","vendor.js"]});
    for (name, data) in [
        ("index.html", include_str!("../templates/index.html")),
        ("main.js", main),
        ("vendor.js", vendor),
        ("style.css", include_str!("../starter/style.css")),
    ] {
        write_new(&dir.join(name), data.as_bytes())?;
    }
    write_new(&dir.join(".ia.json"), config.to_string().as_bytes())
}

fn publish(path: &Path, data: &[u8]) -> io::Result<()> {
    match write_new(path, data) {
        Err(e) if e.kind() == io::ErrorKind::AlreadyExists => {
            let m = path.symlink_metadata()?;
            if m.is_file() && m.len() == data.len() as u64 && fs::read(path)? == data {
                Ok(())
            } else {
                Err(e)
            }
        }
        result => result,
    }
}

fn build(dir: &Path, data: &[u8], launch: bool) -> io::Result<()> {
    let scene = ia_preview::scene_reply(data)
        .map_err(|code| io::Error::other(format!("Player validation failed ({code})")))?;
    let model: serde_json::Value = serde_json::from_slice(&scene)?;
    let id = model["packageID"].as_str().unwrap();
    let title = model["title"]
        .as_str()
        .unwrap()
        .chars()
        .take(26)
        .collect::<String>()
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;");
    let size = data.len();
    let svg = format!(
        r##"<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
<rect width="640" height="360" rx="26" fill="#121833"/>
<circle cx="548" cy="72" r="44" fill="#{}"/>
<g fill="#e2fcff" font-family="system-ui"><text x="44" y="80" font-size="22">IA / INTERACTIVE</text>
<text x="44" y="210" font-size="32">{title}</text><text x="44" y="303" font-size="18">{size} bytes · {}</text></g></svg>"##,
        &id[..6],
        &id[..12]
    );
    let out = dir.join(".ia-build");
    match fs::create_dir(&out) {
        Err(e) if e.kind() == io::ErrorKind::AlreadyExists && out.symlink_metadata()?.is_dir() => {}
        other => other?,
    }
    let path = out.join(format!("{id}.ia"));
    let png = if model.get("rgba").is_some() {
        let (_, mut assets) =
            ia_core::reader::web_assets(data).map_err(|e| io::Error::other(e.code()))?;
        assets.remove(ia_core::PREVIEW)
    } else {
        None
    };
    let ext = if png.is_some() { "png" } else { "svg" };
    let preview = out.join(format!("{id}.{ext}"));
    publish(&path, data)?;
    publish(&preview, png.as_deref().unwrap_or(svg.as_bytes()))?;
    println!("{}", json!({"path":path,"preview":preview,"packageID":id}));
    if launch
        && cfg!(target_os = "macos")
        && !std::process::Command::new("/usr/bin/open")
            .arg(path)
            .status()?
            .success()
    {
        return Err(io::Error::other("Could not open artifact"));
    }
    Ok(())
}

pub fn run(dir: &Path, watch: bool, launch: bool, capture: bool) -> io::Result<()> {
    let dir = dir.canonicalize()?;
    let mut previous = Vec::new();
    let mut error = String::new();
    loop {
        let result = ia_core::pack(&dir).and_then(|bytes| {
            if previous != bytes {
                let report = ia_core::reader::verify(bytes.as_slice())
                    .map_err(|e| io::Error::other(e.code()))?;
                let mut embedded = None;
                if report.manifest.profile == "offline-web" {
                    if report.manifest.files.contains_key(ia_core::PREVIEW) {
                        let (_, files) = ia_core::reader::web_assets(bytes.as_slice())
                            .map_err(|e| io::Error::other(e.code()))?;
                        if ia_preview::pixels(&files[ia_core::PREVIEW]).is_none() {
                            return Err(io::Error::other(
                                "ia-preview.png must be a static 640×400 RGB/RGBA PNG up to 1 MiB",
                            ));
                        }
                    } else if capture {
                        match super::preview::capture(&bytes)
                            .and_then(|png| ia_core::embed_preview(&bytes, png))
                        {
                            Ok(data) => embedded = Some(data),
                            Err(e) => eprintln!("Using static fallback ({e})"),
                        }
                    }
                }
                build(&dir, embedded.as_deref().unwrap_or(&bytes), launch)?;
                previous = bytes;
            }
            Ok(())
        });
        if !watch {
            return result;
        }
        match result {
            Err(e) if e.to_string() != error => {
                error = e.to_string();
                eprintln!("{error}");
            }
            Ok(()) => error.clear(),
            _ => {}
        }
        std::thread::sleep(Duration::from_millis(500));
    }
}
