// Canonical, line-oriented HTML fragment. No browser, resource resolution or repair.
use super::{Error::InvalidScene, Result, manifest::text_ok};
use serde::Serialize;

pub const PROFILE: &str = "isolated-html-v1";
pub const MAX_BYTES: usize = 2048;

#[derive(Serialize)]
pub struct Button<'a> {
    id: &'a str,
    label: &'a str,
}

fn literal<'a>(line: &'a str, open: &str, close: &str, limit: usize) -> Result<&'a str> {
    line.strip_prefix(open)
        .and_then(|v| v.strip_suffix(close))
        .filter(|v| text_ok(v, limit) && !v.contains('&'))
        .ok_or(InvalidScene)
}

pub(super) fn parse(html: &[u8], script: &[u8]) -> Result<serde_json::Value> {
    let source = std::str::from_utf8(script).map_err(|_| InvalidScene)?;
    if source.trim().is_empty()
        || source
            .chars()
            .any(|c| c.is_control() && !matches!(c, '\n' | '\r' | '\t'))
    {
        return Err(InvalidScene);
    }
    let text = std::str::from_utf8(html).map_err(|_| InvalidScene)?;
    let lines: Vec<_> = text.lines().map(|s| s.trim_matches([' ', '\t'])).collect();
    let [doctype, main, heading, output, rows @ .., end, src] = lines.as_slice() else {
        return Err(InvalidScene);
    };
    if *doctype != "<!doctype html>"
        || *main != "<main>"
        || *end != "</main>"
        || *src != r#"<script src="main.js"></script>"#
        || !(1..=4).contains(&rows.len())
    {
        return Err(InvalidScene);
    }
    let heading = literal(heading, "<h1>", "</h1>", 64)?;
    let output = literal(output, "<output>", "</output>", 128)?;
    if !output.is_ascii() {
        return Err(InvalidScene);
    }
    let mut buttons = Vec::<Button>::new();
    for row in rows {
        let (id, tail) = row
            .strip_prefix("<button id=\"")
            .and_then(|v| v.split_once("\">"))
            .ok_or(InvalidScene)?;
        let label = literal(tail, "", "</button>", 32)?;
        if !(1..=16).contains(&id.len())
            || !id.bytes().all(|b| b.is_ascii_lowercase())
            || buttons.iter().any(|b| b.id == id || b.label == label)
        {
            return Err(InvalidScene);
        }
        buttons.push(Button { id, label });
    }
    Ok(
        serde_json::json!({"display":"interactive","controls":[],"output":output,
        "page":{"heading":heading,"buttons":buttons,"source":source}}),
    )
}
