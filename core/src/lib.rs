//! Interactive Artifact authoring and bounded read-only verification.
#[cfg(not(target_arch = "wasm32"))]
mod project;
pub mod publisher;
pub mod reader;
pub mod web;
#[cfg(not(target_arch = "wasm32"))]
pub use project::{init_config, unpack};
#[cfg(not(target_arch = "wasm32"))]
use sha2::{Digest, Sha256};
#[cfg(not(target_arch = "wasm32"))]
use std::collections::BTreeMap;
#[cfg(not(target_arch = "wasm32"))]
use std::io::{self, Cursor, Write};
#[cfg(not(target_arch = "wasm32"))]
use std::path::Path;
#[cfg(not(target_arch = "wasm32"))]
use zip::{CompressionMethod, DateTime, ZipWriter, write::SimpleFileOptions};

pub const PAYLOAD: [&str; 3] = ["index.html", "main.js", "style.css"];
const MEMBER_LIMIT: usize = 8 * 1024 * 1024;
pub const EXPANDED_LIMIT: usize = 32 * 1024 * 1024;
pub const ARCHIVE_LIMIT: usize = 16 * 1024 * 1024;

#[cfg(not(target_arch = "wasm32"))]
pub fn pack(directory: &Path) -> io::Result<Vec<u8>> {
    pack_with_compression(directory, false)
}

// Small legacy projects keep their byte-identical Store representation.
#[cfg(not(target_arch = "wasm32"))]
pub fn pack_with_compression(directory: &Path, force: bool) -> io::Result<Vec<u8>> {
    let project = project::Project::load(directory)?;
    let mut entries = BTreeMap::new();
    let mut hashes = BTreeMap::new();
    let mut total = 0;
    let mut origins = std::collections::BTreeSet::new();
    for name in &project.files {
        let bytes = project::read_file(directory, project.source(name), MEMBER_LIMIT)?;
        total += bytes.len();
        if total > EXPANDED_LIMIT {
            return Err(io::Error::other("LIMIT: expanded payload exceeds 32 MiB"));
        }
        if project.profile == "web" {
            web::discover(name, &bytes, &mut origins);
        }
        hashes.insert(name, format!("{:x}", Sha256::digest(&bytes)));
        entries.insert(name.as_str(), bytes);
    }
    let manifest = project.manifest(hashes, origins)?;
    entries.insert("manifest.json", serde_json::to_vec_pretty(&manifest)?);
    archive(entries, total, force)
}

#[cfg(not(target_arch = "wasm32"))]
fn archive(entries: BTreeMap<&str, Vec<u8>>, total: usize, force: bool) -> io::Result<Vec<u8>> {
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    let options = SimpleFileOptions::default()
        .compression_method(CompressionMethod::Stored)
        .last_modified_time(DateTime::default())
        .unix_permissions(0o644);
    for (name, data) in entries {
        let mut member = options;
        if (force || total >= 256 * 1024) && data.len() >= 128 {
            // Use the same backend and level as the ZIP writer. Excessive
            // compression would trip the reader's expansion guard.
            let mut probe =
                flate2::write::DeflateEncoder::new(io::sink(), flate2::Compression::new(6));
            probe.write_all(&data)?;
            probe.try_finish()?;
            let n = probe.total_out() as usize;
            if n < data.len() && data.len() <= 100 * n {
                member = member
                    .compression_method(CompressionMethod::Deflated)
                    .compression_level(Some(6));
            }
        }
        zip.start_file(name, member)?;
        zip.write_all(&data)?;
    }
    let archive = zip.finish()?.into_inner();
    if archive.len() > ARCHIVE_LIMIT {
        return Err(io::Error::other("LIMIT: archive exceeds 16 MiB"));
    }
    reader::verify(archive.as_slice()).map_err(|e| io::Error::other(e.code()))?;
    Ok(archive)
}

pub const PREVIEW: &str = "ia-preview.png";

// Rebuild from the exact snapshot used for capture, without rereading project files.
#[cfg(not(target_arch = "wasm32"))]
pub fn embed_preview(input: &[u8], png: Vec<u8>) -> io::Result<Vec<u8>> {
    let (report, mut payload) =
        reader::web_assets(input).map_err(|e| io::Error::other(e.code()))?;
    let mut m = report.manifest;
    if m.files.contains_key(PREVIEW) || m.publisher.is_some() {
        return Err(io::Error::other("Cannot replace preview"));
    }
    m.files
        .insert(PREVIEW.into(), format!("{:x}", Sha256::digest(&png)));
    let manifest = serde_json::to_value(m)?;
    let total = report.expanded_bytes + png.len();
    payload.insert(PREVIEW.into(), png);
    payload.insert(
        "manifest.json".into(),
        serde_json::to_vec_pretty(&manifest)?,
    );
    repack(payload, total)
}

#[cfg(not(target_arch = "wasm32"))]
fn repack(mut payload: reader::Payload, total: usize) -> io::Result<Vec<u8>> {
    archive(
        payload
            .iter_mut()
            .map(|(k, v)| (k.as_str(), std::mem::take(v)))
            .collect(),
        total,
        false,
    )
}
