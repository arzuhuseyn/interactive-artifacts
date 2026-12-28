//! IA 0.4 origin declarations are review hints, never authorization.
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Network {
    pub origins: Vec<String>,
}

impl Network {
    pub fn valid(&self) -> bool {
        self.origins.len() <= 64
            && self.origins.iter().all(|s| origin(s).as_ref() == Some(s))
            && self.origins.iter().collect::<BTreeSet<_>>().len() == self.origins.len()
    }
}

// Use the same restricted canonical spelling in the packer and all readers.
// Network transports must separately resolve and check every destination.
pub fn origin(value: &str) -> Option<String> {
    let (scheme, authority) = value.split_once("://")?;
    if !matches!(scheme, "https" | "wss") || authority.len() > 259 {
        return None;
    }
    let (host, port) = match authority.split_once(':') {
        Some((host, digits))
            if !digits.is_empty() && digits.bytes().all(|b| b.is_ascii_digit()) =>
        {
            (host, digits.parse::<u16>().ok()?)
        }
        Some(_) => return None,
        None => (authority, 443),
    };
    let host = host.to_ascii_lowercase();
    let tld = host.rsplit_once('.')?.1;
    if port == 0
        || host.len() > 253
        || matches!(
            tld,
            "local" | "localhost" | "internal" | "lan" | "home" | "arpa"
        )
        || !tld.starts_with(|c: char| c.is_ascii_alphabetic())
        || host.split('.').any(|label| {
            label.is_empty()
                || label.len() > 63
                || label.starts_with('-')
                || label.ends_with('-')
                || !label
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        })
    {
        return None;
    }
    Some(if port == 443 {
        format!("{scheme}://{host}")
    } else {
        format!("{scheme}://{host}:{port}")
    })
}

#[cfg(not(target_arch = "wasm32"))]
pub(crate) fn discover(name: &str, bytes: &[u8], out: &mut BTreeSet<String>) {
    if !matches!(
        name.rsplit('.')
            .next()
            .unwrap_or_default()
            .to_ascii_lowercase()
            .as_str(),
        "html" | "htm" | "js" | "mjs" | "css" | "svg" | "json" | "webmanifest"
    ) {
        return;
    }
    let Ok(source) = std::str::from_utf8(bytes) else {
        return;
    };
    for (i, _) in source.match_indices("//") {
        let before = &source[..i];
        let scheme = if before.ends_with("wss:") {
            "wss"
        } else if before.ends_with("https:") || before.ends_with(['"', '\'', '(', '`']) {
            "https"
        } else {
            continue;
        };
        let tail = &source.as_bytes()[i + 2..];
        let n = tail
            .iter()
            .take(260)
            .take_while(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'.' | b':'))
            .count();
        if tail.get(n).is_some_and(|b| {
            !matches!(
                b,
                b'/' | b'?'
                    | b'#'
                    | b'"'
                    | b'\''
                    | b'`'
                    | b')'
                    | b' '
                    | b'\n'
                    | b'\r'
                    | b'\t'
                    | b'<'
            )
        }) {
            continue;
        }
        if let Some(s) = origin(&format!("{scheme}://{}", &source[i + 2..i + 2 + n])) {
            out.insert(s);
            if out.len() > 64 {
                return;
            }
        }
    }
}

pub fn asset(path: &str) -> bool {
    matches!(
        path.rsplit_once('.')
            .map(|(_, x)| x.to_ascii_lowercase())
            .as_deref(),
        Some(
            "html"
                | "htm"
                | "js"
                | "mjs"
                | "css"
                | "json"
                | "webmanifest"
                | "png"
                | "jpg"
                | "jpeg"
                | "gif"
                | "avif"
                | "ico"
                | "svg"
                | "webp"
                | "woff2"
                | "woff"
                | "ttf"
                | "otf"
                | "mp3"
                | "wav"
                | "ogg"
                | "m4a"
                | "mp4"
                | "webm"
                | "wasm"
                | "txt"
                | "csv"
                | "vtt"
                | "xml"
                | "glb"
                | "gltf"
                | "bin"
        )
    )
}
