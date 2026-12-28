use std::{
    env, fs,
    io::{self, Write},
    path::Path,
    process::Command,
    thread,
    time::{Duration, Instant},
};

fn safe(text: &str) -> String {
    text.chars()
        .map(|c| match c {
            '<'
            | '>'
            | '\u{061c}'
            | '\u{200b}'..='\u{200f}'
            | '\u{2028}'..='\u{202e}'
            | '\u{2060}'..='\u{206f}'
            | '\u{feff}' => '�',
            c if c.is_control() => '�',
            _ => c,
        })
        .collect()
}

pub fn worker(mode: &str) -> io::Result<()> {
    let report =
        ia_core::reader::verify(io::stdin().lock()).map_err(|e| io::Error::other(e.code()))?;
    let mut out = io::stdout().lock();
    let m = report.manifest;
    if mode == "scene" {
        let scene = report
            .scene
            .ok_or_else(|| io::Error::other("UNSUPPORTED_PROFILE"))?;
        let normalized = serde_json::json!({"profile":m.profile,"title":m.title,"description":m.description,"scene":scene});
        serde_json::to_writer(&mut out, &normalized)?;
        return writeln!(out);
    }
    if mode != "inspect" {
        return writeln!(
            out,
            "Valid IA {} ({}, {} payload files)",
            m.format,
            m.profile,
            m.files.len()
        );
    }
    writeln!(
        out,
        "Title: {}\nDescription: {}\nVersion: {}",
        safe(&m.title),
        safe(&m.description),
        m.version
    )?;
    writeln!(
        out,
        "Format: {}\nProfile: {}\nEntry: {}",
        m.format, m.profile, m.entry
    )?;
    writeln!(
        out,
        "Network: {}\nStorage: false\nPackage SHA-256: {}",
        m.origins().map_or_else(
            || "false".to_string(),
            |o| format!("requires approval (declared origins: {})", o.join(", "))
        ),
        report.package_id
    )?;
    writeln!(
        out,
        "Archive bytes: {}\nExpanded bytes: {}\nFiles (SHA-256):",
        report.archive_bytes, report.expanded_bytes
    )?;
    if let Some(key) = report.publisher {
        writeln!(out, "Publisher SHA-256: {key}")?;
    }
    for (name, hash) in m.files {
        writeln!(out, "  {hash}  {name}")?
    }
    Ok(())
}

pub fn launch(path: &Path, mode: &str, dest: Option<&Path>) -> io::Result<()> {
    let io_error = |e: io::Error| io::Error::other(format!("IO: {e}"));
    if !fs::metadata(path).map_err(io_error)?.is_file() {
        return Err(io::Error::other("IO: expected a regular file"));
    }
    let input = fs::File::open(path).map_err(io_error)?;
    if !input.metadata().map_err(io_error)?.is_file() {
        return Err(io::Error::other("IO: expected a regular file"));
    }
    let mut command = Command::new(env::current_exe()?);
    if let Some(dir) = dest {
        command.arg("--unpack").arg(dir);
    } else {
        command.args(["--reader", mode]);
    }
    let mut child = command.env_clear().stdin(input).spawn()?;
    let deadline = Instant::now() + Duration::from_secs(10);
    loop {
        if let Some(status) = child.try_wait()? {
            match status.code() {
                Some(0) => return Ok(()),
                Some(1) => std::process::exit(1), // Child already printed its stable diagnostic.
                _ => return Err(io::Error::other("READER_FAILED")),
            }
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            child.wait()?;
            return Err(io::Error::other("READER_TIMEOUT"));
        }
        thread::sleep(Duration::from_millis(5));
    }
}

// A length-prefixed inventory followed by raw payloads in the same order.
// Nothing reaches stdout until all members have passed verification.
pub fn lab_assets() -> io::Result<()> {
    use std::io::Read;
    let mut input = Vec::new();
    io::stdin()
        .lock()
        .take((ia_preview::MAX_PACKAGE + 1) as u64)
        .read_to_end(&mut input)?;
    if input.len() > ia_preview::MAX_PACKAGE {
        return Err(io::Error::other("LIMIT"));
    }
    let (report, files) = ia_core::reader::web_assets(input.as_slice())
        .map_err(|error| io::Error::other(error.code()))?;
    let inventory: Vec<_> = files
        .iter()
        .map(|(name, bytes)| serde_json::json!([name, bytes.len(), report.manifest.files[name]]))
        .collect();
    let header = serde_json::to_vec(&serde_json::json!({
        "profile":report.manifest.profile,"origins":report.manifest.origins(),"entry":report.manifest.entry, "packageID": report.package_id, "storageID":report.storage_id(), "files":inventory
    }))?;
    let mut out = io::stdout().lock();
    out.write_all(&(header.len() as u32).to_be_bytes())?;
    out.write_all(&header)?;
    for bytes in files.values() {
        out.write_all(bytes)?;
    }
    Ok(())
}
