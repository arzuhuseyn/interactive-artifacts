//! Shared normalized scene output for the Player helper and Finder extension.
pub const MAX_PACKAGE: usize = ia_core::ARCHIVE_LIMIT;
const MAX_REPLY: usize = 1_400_000;
pub fn pixels(data: &[u8]) -> Option<Vec<u8>> {
    if data.len() > 1_048_576 {
        return None;
    }
    let mut decoder = png::Decoder::new(std::io::Cursor::new(data));
    decoder.set_limits(png::Limits {
        bytes: 4 * 1024 * 1024,
    });
    decoder.set_ignore_text_chunk(true);
    decoder.set_ignore_iccp_chunk(true);
    let mut reader = decoder.read_info().ok()?;
    let info = reader.info();
    if (info.width, info.height) != (640, 400)
        || info.animation_control.is_some()
        || info.bit_depth != png::BitDepth::Eight
        || !matches!(info.color_type, png::ColorType::Rgb | png::ColorType::Rgba)
    {
        return None;
    }
    let mut frame = vec![0; reader.output_buffer_size()?];
    let output = reader.next_frame(&mut frame).ok()?;
    reader.finish().ok()?;
    if output.color_type == png::ColorType::Rgb {
        return Some(
            frame
                .as_chunks::<3>()
                .0
                .iter()
                .flat_map(|p| [p[0], p[1], p[2], 255])
                .collect(),
        );
    }
    Some(frame)
}

pub fn scene_reply(input: &[u8]) -> Result<Vec<u8>, u8> {
    if input.len() > MAX_PACKAGE {
        return Err(66);
    }
    let (report, files) = ia_core::reader::verified_assets(input).map_err(|err| match err {
        ia_core::reader::Error::Profile => 65,
        ia_core::reader::Error::Limit => 66,
        ia_core::reader::Error::Digest => 67,
        _ => 64,
    })?;
    let m = &report.manifest;
    let scene = if m.is_web() {
        // Digests select custom covers only. A new valid project gets a static
        // preview from its inventory, with no HTML execution during review.
        web_cover(&files, &report).unwrap_or_else(|| {
            let pages = m
                .files
                .keys()
                .filter(|name| name.ends_with(".html"))
                .count();
            let label = if pages == 1 {
                "1 page".to_string()
            } else {
                format!("{pages} pages")
            };
            serde_json::json!({"display":"web","output":label})
        })
    } else {
        report.scene.ok_or(65)?
    };
    let mut reply = serde_json::json!({
        "packageID": report.package_id, "profile":m.profile, "title":m.title,
        "description":m.description, "scene":scene
    });
    if m.is_web() {
        let hints = ia_core::web::access_hints(&files);
        if !hints.is_empty() {
            reply["accessHints"] = serde_json::json!(hints);
        }
    }
    if let Some(origins) = m.origins() {
        reply["origins"] = serde_json::json!(origins)
    }
    if let Some(project) = report.project {
        reply["project"] = project.into();
    }
    if let Some(publisher) = report.publisher {
        reply["publisher"] = publisher.into();
    }
    if m.files.contains_key(ia_core::PREVIEW)
        && let Some(bitmap) = files.get(ia_core::PREVIEW).and_then(|b| pixels(b))
    {
        use base64::Engine;
        reply["rgba"] = base64::engine::general_purpose::STANDARD
            .encode(bitmap)
            .into();
    }
    let bytes = serde_json::to_vec(&reply).map_err(|_| 70)?;
    if bytes.len() > MAX_REPLY {
        return Err(66);
    }
    Ok(bytes)
}

/// Return the normalized byte count or zero on rejection.
///
/// # Safety
/// Caller provides a readable input of length len and a separate writable buffer
/// of capacity cap. Both allocations must remain live throughout this call.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn ia_thumbnail_scene(
    input: *const u8,
    len: usize,
    output: *mut u8,
    cap: usize,
) -> usize {
    if input.is_null() || output.is_null() || len == 0 || len > MAX_PACKAGE {
        return 0;
    }
    std::panic::catch_unwind(|| {
        let bytes = unsafe { std::slice::from_raw_parts(input, len) };
        let Ok(reply) = scene_reply(bytes) else {
            return 0;
        };
        if reply.len() > cap {
            return 0;
        }
        unsafe { std::ptr::copy_nonoverlapping(reply.as_ptr(), output, reply.len()) };
        reply.len()
    })
    .unwrap_or(0)
}

fn web_cover(
    files: &ia_core::reader::Payload,
    report: &ia_core::reader::Report,
) -> Option<serde_json::Value> {
    use serde_json::{Value, json};
    let pins: Value = serde_json::from_str(include_str!("../../chromium/reviewed.json")).ok()?;
    if let Some((key, pin)) = pins
        .as_object()?
        .iter()
        .find(|(_, p)| p["digest"] == report.package_id || p["previousDigest"] == report.package_id)
    {
        return Some(json!({"display":key,"output":pin["preview"].as_str().unwrap_or("Web")}));
    }
    let m = &report.manifest;
    if m.entry != "index.html" || m.files.len() != 4 || report.expanded_bytes > 32 * 1024 {
        return None;
    }
    for (name, expected) in [
        (
            "index.html",
            include_bytes!("../../mcp-server/template/index.html").as_slice(),
        ),
        (
            "style.css",
            include_bytes!("../../mcp-server/template/style.css").as_slice(),
        ),
        (
            "main.js",
            include_bytes!("../../mcp-server/template/main.js").as_slice(),
        ),
    ] {
        if files.get(name)?.as_slice() != expected {
            return None;
        }
    }
    let data: Value = serde_json::from_slice(files.get("values.json")?).ok()?;
    let plain = |v: &Value, n: usize| {
        v.as_str().is_some_and(|s| !s.trim().is_empty() && s.chars().count()<=n &&
        !s.chars().any(|c| c.is_control() || matches!(c,'<'|'>'|'\u{61c}'|'\u{200b}'..='\u{200f}'|'\u{2028}'..='\u{202e}'|'\u{2060}'..='\u{206f}'|'\u{feff}')))
    };
    if data["title"] != m.title
        || data["description"] != m.description
        || !plain(&data["title"], 100)
        || !plain(&data["description"], 500)
        || !plain(&data["output"], 48)
    {
        return None;
    }
    let grid = match data["display"].as_str()? {
        "number" => false,
        "grid" => true,
        _ => return None,
    };
    let fields = data["controls"].as_array()?;
    if !(1..=4).contains(&fields.len()) || (grid && fields.len() < 2) {
        return None;
    }
    let mut total = 0_i64;
    for (i, c) in fields.iter().enumerate() {
        let (min, max, x) = (
            c["min"].as_i64()?,
            c["max"].as_i64()?,
            c["initial"].as_i64()?,
        );
        if min < 0
            || max > 1000
            || min >= max
            || !(min..=max).contains(&x)
            || !plain(&c["label"], 32)
            || !matches!(c["kind"].as_str()?, "slider" | "stepper")
            || (grid && i < 2 && (min < 1 || max > 24 || (i == 1 && c["op"] != "multiply")))
        {
            return None;
        }
        total = match (i, c["op"].as_str()?) {
            (0, "start") => x,
            (0, _) => return None,
            (_, "multiply") => total * x,
            (_, "subtract") => total - x,
            (_, "add") => total + x,
            _ => return None,
        };
    }
    Some(json!({"display":"calculator","output":total.to_string()}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bounded_thumbnail_reply() {
        let input = include_bytes!("../../examples/gust.ia");
        let mut output = vec![0; MAX_REPLY];
        let mut render = |data: &[u8], cap| unsafe {
            ia_thumbnail_scene(data.as_ptr(), data.len(), output.as_mut_ptr(), cap)
        };
        assert_eq!(render(input, 1), 0);
        assert_eq!(render(&input[..30], MAX_REPLY), 0);
        assert!(render(include_bytes!("../../fixtures/counter.ia"), MAX_REPLY) > 0);
        assert_eq!(render(&vec![0; MAX_PACKAGE + 1], MAX_REPLY), 0);
        let len = render(input, MAX_REPLY);
        assert_eq!(&output[..len], scene_reply(input).unwrap());
    }
}
