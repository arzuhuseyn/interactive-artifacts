use super::{Error::*, Result};
use crate::MEMBER_LIMIT;
use std::collections::BTreeMap;

pub(super) struct Member<'a> {
    pub data: &'a [u8],
    pub size: usize,
    pub deflated: bool,
    pub crc: u32,
}

// All field offsets below are inside fixed-size headers checked by take().
fn word(h: &[u8], i: usize) -> usize {
    u16::from_le_bytes([h[i], h[i + 1]]) as usize
}
fn long(h: &[u8], i: usize) -> u32 {
    u32::from_le_bytes([h[i], h[i + 1], h[i + 2], h[i + 3]])
}
fn take<'a>(bytes: &mut &'a [u8], n: usize) -> Result<&'a [u8]> {
    let (head, rest) = bytes.split_at_checked(n).ok_or(Container)?;
    *bytes = rest;
    Ok(head)
}

pub(super) fn path_ok(path: &str) -> bool {
    web_path_ok(path)
        && path
            .split('/')
            .all(|s| s.as_bytes()[0].is_ascii_alphanumeric())
        && path.bytes().all(|c| {
            c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, b'.' | b'_' | b'-' | b'/')
        })
}

pub(super) fn web_path_ok(path: &str) -> bool {
    path.len() <= 160
        && path.split('/').count() <= 8
        && path.split('/').all(|s| {
            let lower = s.to_ascii_lowercase();
            let base = lower.split('.').next().unwrap_or_default().trim_end();
            let device = matches!(base, "con" | "prn" | "aux" | "nul")
                || matches!(
                    base.as_bytes(),
                    [b'c', b'o', b'm', b'1'..=b'9'] | [b'l', b'p', b't', b'1'..=b'9']
                );
            !device
                && !s.ends_with(['.', ' '])
                && s.bytes().enumerate().all(|(i, b)| {
                    b.is_ascii_alphabetic()
                        || matches!(b, b'_' | b'@' | b'-')
                        || b.is_ascii_digit()
                        || (i > 0 && matches!(b, b'.' | b'+' | b' '))
                })
                && !s.is_empty()
        })
}

pub(super) fn parse(bytes: &[u8]) -> Result<BTreeMap<&str, Member<'_>>> {
    let (body, end) = bytes.split_at(bytes.len().checked_sub(22).ok_or(Container)?);
    let count = word(end, 10);
    if &end[..4] != b"PK\x05\x06"
        || long(end, 4) != 0
        || word(end, 8) != count
        || word(end, 20) != 0
    {
        return Err(Container);
    }
    if count > 128 {
        return Err(Limit);
    }
    let (local, mut central) = body
        .split_at_checked(long(end, 16) as usize)
        .ok_or(Container)?;
    if central.len() != long(end, 12) as usize {
        return Err(Container);
    }
    let mut records = Vec::with_capacity(count);
    for _ in 0..count {
        let h = take(&mut central, 46)?;
        let flags = word(h, 8);
        let method = word(h, 10);
        let attrs = long(h, 38);
        if &h[..4] != b"PK\x01\x02"
            || word(h, 6) > 20
            || !matches!(method, 0 | 8)
            || flags & !(if method == 8 { 0x806 } else { 0x800 }) != 0
            || word(h, 30) != 0
            || word(h, 32) != 0
            || word(h, 34) != 0
            || attrs & 0x18 != 0
            || !matches!(attrs >> 28, 0 | 8)
        {
            return Err(Container);
        }
        let name = take(&mut central, word(h, 28))?;
        records.push((long(h, 42) as usize, h, name));
    }
    if !central.is_empty() {
        return Err(Container);
    }
    // Central order may vary. Every byte before it must belong to exactly one record.
    records.sort_unstable_by_key(|r| r.0);
    let mut remaining = local;
    let mut members = BTreeMap::new();
    for (offset, h, name) in records {
        if offset != local.len() - remaining.len() {
            return Err(Container);
        }
        let header = take(&mut remaining, 30)?;
        if &header[..4] != b"PK\x03\x04"
            || header[4..28] != h[6..30]
            || word(header, 28) != 0
            || take(&mut remaining, name.len())? != name
        {
            return Err(Container);
        }
        let data = take(&mut remaining, long(h, 20) as usize)?;
        let size = long(h, 24) as usize;
        let deflated = word(h, 10) == 8;
        if !deflated && size != data.len() {
            return Err(Container);
        }
        let path = std::str::from_utf8(name).map_err(|_| Path)?;
        if !web_path_ok(path)
            || members
                .insert(
                    path,
                    Member {
                        data,
                        size,
                        deflated,
                        crc: long(h, 16),
                    },
                )
                .is_some()
        {
            return Err(Path);
        }
    }
    if !remaining.is_empty() {
        return Err(Container);
    }
    let mut total = 0;
    for (&name, m) in &members {
        if m.size > MEMBER_LIMIT
            || (name == "manifest.json" && m.size > 65536)
            || m.size > 100 * m.data.len().max(1)
        {
            return Err(Limit);
        }
        total += m.size;
        if total > crate::EXPANDED_LIMIT {
            return Err(Limit);
        }
    }
    Ok(members)
}
