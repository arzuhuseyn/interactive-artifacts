//! Read a single bounded snapshot. Never extract files or interpret payload code.
mod container;
pub mod html;
pub(crate) mod manifest;

use crate::ARCHIVE_LIMIT;
use container::Member;
use flate2::{Decompress, FlushDecompress, Status};
pub use manifest::Manifest;
use sha2::{Digest as _, Sha256};
use std::io::Read;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Error {
    Io,
    Container,
    Path,
    Limit,
    Manifest,
    Inventory,
    Digest,
    Profile,
    InvalidScene,
}
use Error::*;
impl Error {
    pub fn code(self) -> &'static str {
        match self {
            InvalidScene => "BAD_SCENE",
            Io => "IO",
            Container => "BAD_CONTAINER",
            Path => "BAD_PATH",
            Limit => "LIMIT",
            Manifest => "BAD_MANIFEST",
            Inventory => "INVENTORY",
            Digest => "DIGEST",
            Profile => "UNSUPPORTED_PROFILE",
        }
    }
}
type Result<T> = std::result::Result<T, Error>;
pub struct Report {
    pub publisher: Option<String>,
    pub project: Option<String>,
    pub scene: Option<serde_json::Value>,
    pub manifest: Manifest,
    pub package_id: String,
    pub archive_bytes: usize,
    pub expanded_bytes: usize,
}

fn stream(member: &Member, mut consume: impl FnMut(&[u8])) -> Result<()> {
    let mut crc = crc32fast::Hasher::new();
    let mut prefix = Vec::with_capacity(4);
    let mut update = |chunk: &[u8]| {
        prefix.extend_from_slice(&chunk[..chunk.len().min(4 - prefix.len())]);
        crc.update(chunk);
        consume(chunk);
    };
    if member.deflated {
        let mut decoder = Decompress::new(false);
        let mut buffer = [0; 16384];
        loop {
            let (start, out) = (decoder.total_in() as usize, decoder.total_out() as usize);
            let budget = buffer.len().min(member.size - out + 1);
            let status = decoder
                .decompress(
                    &member.data[start..],
                    &mut buffer[..budget],
                    FlushDecompress::None,
                )
                .map_err(|_| Container)?;
            let end = decoder.total_out() as usize;
            if end > member.size {
                return Err(Limit);
            }
            update(&buffer[..end - out]);
            let used = decoder.total_in() as usize;
            if status == Status::StreamEnd {
                if end != member.size || used != member.data.len() {
                    return Err(Container);
                }
                break;
            }
            if used == start && end == out {
                return Err(Container);
            }
        }
    } else {
        for chunk in member.data.chunks(16384) {
            update(chunk)
        }
    }
    if matches!(
        prefix.as_slice(),
        b"PK\x03\x04" | b"PK\x05\x06" | b"PK\x07\x08"
    ) {
        return Err(Container);
    }
    if crc.finalize() != member.crc {
        return Err(Digest);
    }
    Ok(())
}

pub fn verify(input: impl Read) -> Result<Report> {
    verify_with(input, None)
}

pub type Payload = std::collections::BTreeMap<String, Vec<u8>>;

/// Return the exact verified byte inventory without creating any files.
pub fn verified_assets(input: impl Read) -> Result<(Report, Payload)> {
    let mut payload = Payload::new();
    let report = verify_with(input, Some(&mut payload))?;
    Ok((report, payload))
}

pub fn web_assets(input: impl Read) -> Result<(Report, Payload)> {
    let (report, payload) = verified_assets(input)?;
    if !report.manifest.is_web() {
        return Err(Profile);
    }
    Ok((report, payload))
}

pub(crate) fn verify_with(input: impl Read, mut capture: Option<&mut Payload>) -> Result<Report> {
    let mut bytes = Vec::new();
    input
        .take(ARCHIVE_LIMIT as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| Io)?;
    if bytes.len() > ARCHIVE_LIMIT {
        return Err(Limit);
    }
    let mut members = container::parse(&bytes)?;
    let root = members.remove("manifest.json").ok_or(Inventory)?;
    let mut raw = Vec::with_capacity(root.size);
    stream(&root, |chunk| raw.extend_from_slice(chunk))?;
    let manifest = manifest::parse(&raw)?;
    if manifest.profile != "web" && members.keys().any(|name| !container::path_ok(name)) {
        return Err(Path);
    }
    if !manifest.files.contains_key(&manifest.entry)
        || !members
            .keys()
            .copied()
            .eq(manifest.files.keys().map(String::as_str))
    {
        return Err(Inventory);
    }
    let interactive = manifest.profile == html::PROFILE;
    let mut page = Payload::new();
    if interactive
        && !manifest
            .files
            .keys()
            .map(String::as_str)
            .eq(["index.html", "main.js"])
    {
        return Err(Inventory);
    }
    let mut scene = None;
    let mut project = None;
    let mut expanded_bytes = raw.len();
    for (name, member) in members {
        expanded_bytes += member.size;
        let mut hash = Sha256::new();
        if interactive && member.size > html::MAX_BYTES {
            return Err(Limit);
        }
        let identity =
            name == "ia-project.json" && member.size <= 1024 && manifest.publisher.is_some();
        let mut data =
            (identity || interactive || capture.is_some()).then(|| Vec::with_capacity(member.size));
        stream(&member, |chunk| {
            hash.update(chunk);
            if let Some(buf) = &mut data {
                buf.extend_from_slice(chunk)
            }
        })?;
        if format!("{:x}", hash.finalize()) != manifest.files[name] {
            return Err(Digest);
        }
        if identity {
            #[derive(serde::Deserialize)]
            #[serde(deny_unknown_fields)]
            struct Identity {
                id: String,
            }
            if let Some(raw) = data.as_deref()
                && raw.iter().find(|c| !c.is_ascii_whitespace()) == Some(&b'{')
                && let Ok(value) = serde_json::from_slice::<Identity>(raw)
                && (1..=64).contains(&value.id.len())
                && value.id.bytes().all(|c| {
                    c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, b'.' | b'-' | b'_')
                })
            {
                project = Some(value.id);
            }
        }
        if interactive {
            page.insert(name.to_owned(), data.as_ref().ok_or(InvalidScene)?.clone());
        }
        if let (Some(payload), Some(bytes)) = (capture.as_mut(), data) {
            payload.insert(name.to_owned(), bytes);
        }
    }
    if interactive {
        scene = Some(html::parse(&page["index.html"], &page["main.js"])?);
    }
    let supported = match manifest.format.as_str() {
        "0.4" => manifest.profile == "web",
        "0.1" => !manifest.files.keys().any(|name| manifest::media(name)),
        "0.2" => !interactive,
        "0.3" => !interactive && manifest.publisher.is_some(),
        _ => false,
    };
    if !supported
        || (manifest.profile == "web") != (manifest.format == "0.4")
        || (!interactive && !manifest.is_web())
    {
        return Err(Profile);
    }
    let publisher = if manifest.publisher.is_some() {
        Some(crate::publisher::verify(&manifest).ok_or(Digest)?)
    } else {
        None
    };
    Ok(Report {
        project,
        publisher,
        scene,
        manifest,
        package_id: format!("{:x}", Sha256::digest(&bytes)),
        archive_bytes: bytes.len(),
        expanded_bytes,
    })
}

impl Report {
    pub fn storage_id(&self) -> String {
        match (&self.publisher, &self.project) {
            // New web projects have a separate storage namespace so remote
            // scripts cannot inherit data saved by legacy offline projects.
            (Some(key), Some(id)) if self.manifest.profile == "web" => format!(
                "{:x}",
                Sha256::digest(format!("IA storage web v1\0{key}\0{id}"))
            ),
            (Some(key), Some(id)) => format!(
                "{:x}",
                Sha256::digest(format!("IA storage v1\0{key}\0{id}"))
            ),
            _ => self.package_id.clone(),
        }
    }
}
