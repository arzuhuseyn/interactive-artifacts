//! Single-purpose, stdin-only helper for IA Player. No CLI command dispatch.
use std::io::{self, Read, Write};
use std::process::ExitCode;

use ia_preview::MAX_PACKAGE;

fn read_scene() -> Result<Vec<u8>, u8> {
    let mut input = Vec::new();
    io::stdin()
        .lock()
        .take((MAX_PACKAGE + 1) as u64)
        .read_to_end(&mut input)
        .map_err(|_| 70)?;
    ia_preview::scene_reply(&input)
}

fn main() -> ExitCode {
    if std::env::args_os().len() != 1 {
        return ExitCode::from(64);
    }
    match read_scene() {
        Ok(bytes) if io::stdout().lock().write_all(&bytes).is_ok() => ExitCode::SUCCESS,
        Ok(_) => ExitCode::from(70),
        Err(code) => ExitCode::from(code),
    }
}
