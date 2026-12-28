use super::{Error::Manifest as Bad, Result, container::path_ok};
use serde::{
    Deserialize, Deserializer,
    de::{self, MapAccess, Visitor, value::MapAccessDeserializer},
};
use std::{collections::BTreeMap, fmt, marker::PhantomData};

// Force JSON objects even where serde's derived struct decoder would accept arrays.
// No unknown fields are skipped.
pub(super) fn object<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    d: D,
) -> std::result::Result<T, D::Error> {
    struct Object<T>(PhantomData<T>);
    impl<'de, T: Deserialize<'de>> Visitor<'de> for Object<T> {
        type Value = T;
        fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
            f.write_str("object")
        }
        fn visit_map<A: MapAccess<'de>>(self, map: A) -> std::result::Result<T, A::Error> {
            T::deserialize(MapAccessDeserializer::new(map))
        }
    }
    d.deserialize_map(Object(PhantomData))
}

#[derive(serde::Serialize)]
#[serde(untagged)]
enum Request {
    Offline(bool),
    Web(crate::web::Network),
}
impl<'de> Deserialize<'de> for Request {
    fn deserialize<D: Deserializer<'de>>(d: D) -> std::result::Result<Self, D::Error> {
        struct NetworkVisitor;
        impl<'de> Visitor<'de> for NetworkVisitor {
            type Value = Request;
            fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
                f.write_str("false or origin declarations")
            }
            fn visit_bool<E: de::Error>(self, b: bool) -> std::result::Result<Request, E> {
                if b {
                    Err(E::custom("grants are not allowed"))
                } else {
                    Ok(Request::Offline(false))
                }
            }
            fn visit_map<A: MapAccess<'de>>(
                self,
                map: A,
            ) -> std::result::Result<Request, A::Error> {
                let n = crate::web::Network::deserialize(MapAccessDeserializer::new(map))?;
                if !n.valid() {
                    return Err(de::Error::custom("invalid origin list"));
                }
                Ok(Request::Web(n))
            }
        }
        d.deserialize_any(NetworkVisitor)
    }
}
impl Manifest {
    pub fn origins(&self) -> Option<&[String]> {
        match &self.permissions.network {
            Request::Web(n) => Some(&n.origins),
            _ => None,
        }
    }
    pub fn is_web(&self) -> bool {
        matches!(self.profile.as_str(), "web" | "offline-web")
    }
}
type Files = BTreeMap<String, String>;
fn files<'de, D: Deserializer<'de>>(d: D) -> std::result::Result<Files, D::Error> {
    struct Inventory;
    impl<'de> Visitor<'de> for Inventory {
        type Value = Files;
        fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
            f.write_str("unique files")
        }
        fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> std::result::Result<Files, A::Error> {
            let mut out = Files::new();
            while let Some((name, hash)) = map.next_entry()? {
                if out.len() >= 127 || out.insert(name, hash).is_some() {
                    return Err(de::Error::custom("invalid inventory"));
                }
            }
            Ok(out)
        }
    }
    d.deserialize_map(Inventory)
}

#[derive(Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
struct Permissions {
    network: Request,
    storage: bool,
}

#[derive(Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct Manifest {
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "publisher"
    )]
    pub(crate) publisher: Option<String>,
    pub format: String,
    pub profile: String,
    pub title: String,
    pub description: String,
    pub version: String,
    pub entry: String,
    #[serde(deserialize_with = "object")]
    permissions: Permissions,
    #[serde(deserialize_with = "files")]
    pub files: Files,
}

fn publisher<'de, D: Deserializer<'de>>(d: D) -> std::result::Result<Option<String>, D::Error> {
    String::deserialize(d).map(Some)
}

pub(crate) fn parse(bytes: &[u8]) -> Result<Manifest> {
    let mut d = serde_json::Deserializer::from_slice(bytes);
    let m: Manifest = object(&mut d).map_err(|_| Bad)?;
    d.end().map_err(|_| Bad)?;
    if (m.publisher.is_some() && !matches!(m.format.as_str(), "0.3" | "0.4"))
        || m.format.is_empty()
        || m.profile.is_empty()
        || (m.origins().is_some() != (m.format == "0.4" && m.profile == "web"))
        || m.permissions.storage
        || !metadata_ok(
            &m.title,
            &m.description,
            &m.version,
            &m.entry,
            &m.profile,
            m.files.len(),
        )
        || !paths_ok(m.files.keys().map(String::as_str), m.profile == "web")
    {
        return Err(Bad);
    }
    for hash in m.files.values() {
        if hash.len() != 64
            || !hash
                .bytes()
                .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
        {
            return Err(Bad);
        }
    }
    Ok(m)
}

pub(crate) fn metadata_ok(
    title: &str,
    description: &str,
    version: &str,
    entry: &str,
    profile: &str,
    count: usize,
) -> bool {
    (1..=100).contains(&title.chars().count())
        && (1..=500).contains(&description.chars().count())
        && version.len() <= 32
        && version.split('.').count() == 3
        && version.split('.').all(|part| {
            !part.is_empty()
                && (part == "0" || !part.starts_with('0'))
                && part.bytes().all(|b| b.is_ascii_digit())
        })
        && if profile == "web" {
            super::container::web_path_ok(entry)
                && (entry.to_ascii_lowercase().ends_with(".html")
                    || entry.to_ascii_lowercase().ends_with(".htm"))
                && text_ok(title, 100)
                && text_ok(description, 500)
        } else {
            path_ok(entry)
        }
        && if profile == super::html::PROFILE {
            count == 2 && entry == "index.html" && text_ok(title, 100) && text_ok(description, 500)
        } else {
            profile == "web" || entry.ends_with(".html")
        }
}

pub(crate) fn media(path: &str) -> bool {
    matches!(
        path.rsplit_once('.'),
        Some((_, "mp3" | "wav" | "ogg" | "m4a" | "mp4" | "webm"))
    )
}

pub(crate) fn paths_ok<'a>(paths: impl Iterator<Item = &'a str>, web: bool) -> bool {
    let mut names = std::collections::BTreeSet::new();
    if web {
        for name in paths {
            let path = name.to_ascii_lowercase();
            if !super::container::web_path_ok(name)
                || !crate::web::asset(name)
                || path == "manifest.json"
                || path.starts_with("manifest.json/")
                || names.len() >= 127
                || !names.insert(path)
            {
                return false;
            }
        }
        return !names.is_empty()
            && names.iter().all(|path| {
                !path
                    .match_indices('/')
                    .any(|(i, _)| names.contains(&path[..i]))
            });
    }
    for path in paths {
        if names.len() >= 127
            || !path_ok(path)
            || path == "manifest.json"
            || path.starts_with("manifest.json/")
            || !media(path)
                && !matches!(
                    path.rsplit_once('.'),
                    Some((
                        _,
                        "html" | "js" | "css" | "json" | "png" | "jpg" | "webp" | "woff2"
                    ))
                )
            || !names.insert(path.to_owned())
        {
            return false;
        }
    }
    !names.is_empty()
        && names.iter().all(|path| {
            !path
                .match_indices('/')
                .any(|(i, _)| names.contains(&path[..i]))
        })
}

pub fn text_ok(s: &str, limit: usize) -> bool {
    !s.trim().is_empty() && s.chars().count() <= limit && !s.chars().any(|c| {
        c.is_control() || matches!(c,'<'|'>'|'\u{61c}'|'\u{200b}'..='\u{200f}'|'\u{2028}'..='\u{202e}'|'\u{2060}'..='\u{206f}'|'\u{feff}')
    })
}
