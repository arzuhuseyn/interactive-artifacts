use std::{
    io::{self, Read, Seek, Write},
    process::Command,
    time::{Duration, Instant},
};

// The trusted author tool is located relative to iactl, never the project.
pub fn capture(bytes: &[u8]) -> io::Result<Vec<u8>> {
    let exe = std::env::current_exe()?;
    let root = exe.parent().unwrap();
    let helper = root.join("IA Chromium Lab.app/Contents/MacOS/Electron");
    let helper = if helper.is_file() {
        helper
    } else if root.ends_with("target/debug") || root.ends_with("target/release") {
        root.join("../../.build/IA Chromium Lab.app/Contents/MacOS/Electron")
    } else {
        return Err(io::Error::other("Install IA Chromium Lab beside iactl"));
    };
    let mut input = tempfile::tempfile()?;
    input.write_all(bytes)?;
    input.rewind()?;
    let mut output = tempfile::tempfile()?;
    let mut child = Command::new(helper)
        .arg("--ia-capture")
        .env_clear()
        .stdin(input)
        .stdout(output.try_clone()?)
        .spawn()?;
    let deadline = Instant::now() + Duration::from_secs(12);
    loop {
        if let Some(status) = child.try_wait()? {
            if !status.success() {
                return Err(io::Error::other("capture failed"));
            }
            break;
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            child.wait()?;
            return Err(io::Error::other("capture timed out"));
        }
        std::thread::sleep(Duration::from_millis(30));
    }
    output.rewind()?;
    let mut png = Vec::new();
    output.take(1048577).read_to_end(&mut png)?;
    if ia_preview::pixels(&png).is_none() {
        return Err(io::Error::other("invalid capture"));
    }
    Ok(png)
}
