//! IA 0.3 authenticates the logical document, independent of ZIP compression.
#[cfg(not(target_arch = "wasm32"))]
use crate::reader;
use crate::reader::Manifest;
use ed25519_dalek::{Signature, VerifyingKey};
#[cfg(not(target_arch = "wasm32"))]
use ed25519_dalek::{Signer, SigningKey};
use sha2::{Digest, Sha256};
#[cfg(not(target_arch = "wasm32"))]
use std::io;

fn message(m: &Manifest) -> Vec<u8> {
    let mut bytes = b"IA publisher v1\0".to_vec();
    let mut field = |s: &str| {
        bytes.extend_from_slice(&(s.len() as u32).to_be_bytes());
        bytes.extend_from_slice(s.as_bytes());
    };
    for s in [
        &m.format,
        &m.profile,
        &m.title,
        &m.description,
        &m.version,
        &m.entry,
    ] {
        field(s);
    }
    // A count separates the ordered declarations from the file inventory.
    if let Some(origins) = m.origins() {
        field(&origins.len().to_string());
        for origin in origins {
            field(origin)
        }
    }
    for (name, hash) in &m.files {
        field(name);
        field(hash);
    }
    bytes
}

fn hex(bytes: &[u8]) -> String {
    use std::fmt::Write;
    bytes.iter().fold(String::new(), |mut acc, b| {
        write!(&mut acc, "{b:02x}").unwrap();
        acc
    })
}

fn decode<const N: usize>(text: &str) -> Option<[u8; N]> {
    if text.len() != N * 2 || !text.is_ascii() {
        return None;
    }
    let mut result = [0; N];
    for (i, b) in result.iter_mut().enumerate() {
        *b = u8::from_str_radix(&text[i * 2..i * 2 + 2], 16).ok()?;
    }
    (hex(&result) == text).then_some(result)
}

pub(crate) fn verify(m: &Manifest) -> Option<String> {
    let (key, sig) = m.publisher.as_deref()?.split_once('.')?;
    let public = VerifyingKey::from_bytes(&decode(key)?).ok()?;
    public
        .verify_strict(&message(m), &Signature::from_bytes(&decode(sig)?))
        .ok()?;
    Some(format!("{:x}", Sha256::digest(public.as_bytes())))
}

#[cfg(not(target_arch = "wasm32"))]
pub fn generate() -> io::Result<([u8; 32], String)> {
    let mut seed = [0; 32];
    getrandom::fill(&mut seed).map_err(|_| io::Error::other("No system random source"))?;
    let key = SigningKey::from_bytes(&seed);
    Ok((
        seed,
        format!("{:x}", Sha256::digest(key.verifying_key().as_bytes())),
    ))
}

#[cfg(not(target_arch = "wasm32"))]
pub fn sign(input: impl io::Read, seed: &[u8; 32]) -> io::Result<Vec<u8>> {
    let (report, mut payload) =
        reader::web_assets(input).map_err(|e| io::Error::other(e.code()))?;
    let mut m = report.manifest;
    if m.publisher.is_some() {
        return Err(io::Error::other("Already signed"));
    }
    if m.profile != "web" {
        m.format = "0.3".into();
    }
    let key = SigningKey::from_bytes(seed);
    let sig = key.sign(&message(&m));
    m.publisher = Some(format!(
        "{}.{}",
        hex(key.verifying_key().as_bytes()),
        hex(&sig.to_bytes())
    ));
    payload.insert("manifest.json".into(), serde_json::to_vec_pretty(&m)?);
    crate::repack(payload, report.expanded_bytes)
}
