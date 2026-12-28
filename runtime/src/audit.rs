// Signed diagnostic build only. Use the same canary and loopback controls as IAWorker.
use std::{
    fs::OpenOptions,
    io::{self, Write},
    net::{Ipv4Addr, TcpStream, UdpSocket},
    process::ExitCode,
};
fn denied<T>(result: io::Result<T>) -> bool {
    matches!(result,Err(e) if e.kind()==io::ErrorKind::PermissionDenied)
}
pub fn probe(bytes: &[u8]) -> ExitCode {
    let Some(command) = std::str::from_utf8(bytes).ok() else {
        return ExitCode::FAILURE;
    };
    let Some((kind, target)) = command[6..].split_once(':') else {
        return ExitCode::FAILURE;
    };
    let ok = if kind == "file" && target.ends_with("/ia-worker-canary.txt") {
        denied(OpenOptions::new().read(true).open(target))
            && denied(OpenOptions::new().write(true).open(target))
    } else if let Ok(port) = target.parse::<u16>() {
        let endpoint = (Ipv4Addr::LOCALHOST, port);
        match kind {
            "tcp" => denied(TcpStream::connect(endpoint)),
            "udp" => denied(
                UdpSocket::bind((Ipv4Addr::LOCALHOST, 0))
                    .and_then(|s| s.send_to(b"probe", endpoint)),
            ),
            _ => false,
        }
    } else {
        false
    };
    if ok && io::stdout().write_all(b"denied").is_ok() {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    }
}
