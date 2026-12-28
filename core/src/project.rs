use crate::{PAYLOAD, reader};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::Path;

// IA owns manifest.json inside the ZIP. Keep the public site's manifest
// available at its original URL, including after an unpack/repack.
pub(crate) const SITE_MANIFEST: &str = "ia-root.webmanifest";
fn source_name(name: &str) -> &str {
    if name == SITE_MANIFEST {
        "manifest.json"
    } else {
        name
    }
}

pub const CONFIG: &str = ".ia.json";

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Project {
    #[serde(default = "web_profile")]
    pub profile: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    origins: Option<Vec<String>>,
    title: String,
    description: String,
    version: String,
    entry: String,
    pub files: Vec<String>,
}

fn web_profile() -> String {
    "offline-web".into()
}

impl Project {
    fn starter(dir: &Path) -> io::Result<Self> {
        let title = dir
            .file_name()
            .and_then(|s| s.to_str())
            .filter(|s| s.chars().count() <= 100 && !s.chars().any(char::is_control))
            .ok_or_else(|| {
                io::Error::other("expected a UTF-8 project name of 1–100 printable characters")
            })?;
        Ok(Self {
            profile: web_profile(),
            origins: None,
            title: title.into(),
            description: "Interactive Artifact".into(),
            version: "1.0.0".into(),
            entry: "index.html".into(),
            files: PAYLOAD.map(String::from).into(),
        })
    }

    // A folder without a project file is a public deployment directory.
    // Avoid build trees, credentials and dependency metadata.
    fn folder(dir: &Path) -> io::Result<Self> {
        fn walk(
            dir: &Path,
            prefix: &str,
            files: &mut Vec<String>,
            scanned: &mut usize,
        ) -> io::Result<()> {
            for item in fs::read_dir(dir.join(prefix))? {
                *scanned += 1;
                if *scanned > 4096 {
                    return Err(io::Error::other(
                        "LIMIT: use a public build folder or .ia.json",
                    ));
                }
                let item = item?;
                let name = item
                    .file_name()
                    .into_string()
                    .map_err(|_| io::Error::other("non-UTF8 filename"))?;
                let lower = name.to_ascii_lowercase();
                if name.starts_with('.')
                    || lower.ends_with(".config.js")
                    || lower.ends_with(".config.mjs")
                    || matches!(
                        lower.as_str(),
                        "node_modules"
                            | "target"
                            | "__pycache__"
                            | "package.json"
                            | "package-lock.json"
                            | "tsconfig.json"
                            | "composer.json"
                            | "credentials.json"
                            | "service-account.json"
                            | "serviceaccount.json"
                            | "auth.json"
                            | "firebase-admin.json"
                            | "secrets.json"
                            | "id_rsa"
                            | "yarn.lock"
                    )
                {
                    continue;
                }
                let path = format!("{prefix}{name}");
                let ty = item.file_type()?;
                if ty.is_symlink() || (!ty.is_dir() && !ty.is_file()) {
                    return Err(io::Error::other(format!(
                        "{path}: expected a regular file or directory"
                    )));
                }
                if ty.is_dir() {
                    if path.split('/').count() >= 8 {
                        return Err(io::Error::other("LIMIT: directory depth"));
                    }
                    walk(dir, &format!("{path}/"), files, scanned)?;
                } else if crate::web::asset(&name) {
                    if files.len() >= 127 {
                        return Err(io::Error::other(
                            "LIMIT: over 127 public files, use a smaller build or .ia.json",
                        ));
                    }
                    files.push(path);
                }
            }
            Ok(())
        }
        let mut project = Self::starter(dir)?;
        let mut files = Vec::new();
        walk(dir, "", &mut files, &mut 0)?;
        files.sort();
        project.entry = files
            .iter()
            .find(|f| f.eq_ignore_ascii_case("index.html"))
            .or_else(|| files.iter().find(|f| f.eq_ignore_ascii_case("index.htm")))
            .ok_or_else(|| {
                io::Error::other(
                    "Expected index.html in the public build folder, or set entry in .ia.json",
                )
            })?
            .clone();
        project.files = files;
        project.profile = "web".into();
        Ok(project)
    }

    pub fn load(dir: &Path) -> io::Result<Self> {
        let mut project = match fs::symlink_metadata(dir.join(CONFIG)) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => Self::folder(dir)?,
            Err(e) => return Err(e),
            Ok(_) => {
                let bytes = read_file(dir, CONFIG, 65536)?;
                if bytes.iter().find(|b| !b.is_ascii_whitespace()) != Some(&b'{') {
                    return Err(io::Error::other("BAD_PROJECT: expected a JSON object"));
                }
                serde_json::from_slice(&bytes).map_err(|e| {
                    io::Error::other(format!(
                        "BAD_PROJECT: .ia.json at line {}, column {}",
                        e.line(),
                        e.column()
                    ))
                })?
            }
        };
        if project.profile == "web" {
            for name in &mut project.files {
                if name.eq_ignore_ascii_case(SITE_MANIFEST) {
                    return Err(io::Error::other(
                        "BAD_PROJECT: ia-root.webmanifest is reserved for manifest.json",
                    ));
                }
                if name == "manifest.json" {
                    *name = SITE_MANIFEST.to_string();
                }
            }
        }
        if project.profile != "web"
            && project.profile != "offline-web"
            && project.profile != reader::html::PROFILE
        {
            return Err(io::Error::other("UNSUPPORTED_PROFILE"));
        }
        if project.profile != "web" && project.origins.is_some() {
            return Err(io::Error::other("BAD_PROJECT: origins require web profile"));
        }
        if !reader::manifest::metadata_ok(
            &project.title,
            &project.description,
            &project.version,
            &project.entry,
            &project.profile,
            project.files.len(),
        ) {
            return Err(io::Error::other(
                "BAD_PROJECT: check title, description, version and profile entry",
            ));
        }
        if !reader::manifest::paths_ok(
            project.files.iter().map(String::as_str),
            project.profile == "web",
        ) {
            return Err(io::Error::other(
                "BAD_PROJECT: invalid or duplicate payload path, or file count outside 1–127",
            ));
        }
        if !project.files.contains(&project.entry) {
            return Err(io::Error::other("BAD_PROJECT: entry missing from files"));
        }
        Ok(project)
    }

    pub fn source<'a>(&self, name: &'a str) -> &'a str {
        if self.profile == "web" {
            source_name(name)
        } else {
            name
        }
    }
    pub fn manifest(
        &self,
        hashes: BTreeMap<&String, String>,
        detected: std::collections::BTreeSet<String>,
    ) -> io::Result<Value> {
        let mut origins = self.origins.clone().unwrap_or_default();
        for origin in detected {
            if !origins.contains(&origin) {
                origins.push(origin)
            }
        }
        let network = crate::web::Network { origins };
        if !network.valid() {
            return Err(io::Error::other(
                "BAD_PROJECT: expected at most 64 unique canonical HTTPS or WSS origins",
            ));
        }
        if self.profile == "web" {
            return Ok(
                json!({"format":"0.4","profile":"web","title":self.title,"description":self.description,
             "version":self.version,"entry":self.entry,"permissions":{"network":network,"storage":false},"files":hashes}),
            );
        }
        let format = if self.files.iter().any(|name| reader::manifest::media(name)) {
            "0.2"
        } else {
            "0.1"
        };
        Ok(
            json!({"format":format,"profile":self.profile,"title":self.title,
               "description":self.description,"version":self.version,"entry":self.entry,
               "permissions":{"network":false,"storage":false},"files":hashes}),
        )
    }

    fn save(&self, dir: &Path) -> io::Result<()> {
        let mut file = File::create_new(dir.join(CONFIG))?;
        serde_json::to_writer_pretty(&mut file, self)?;
        writeln!(file)
    }
}

pub fn init_config(dir: &Path) -> io::Result<()> {
    Project::starter(dir)?.save(dir)
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
fn open_file(dir: &Path, name: &str) -> io::Result<File> {
    use rustix::fs::{Mode, OFlags, openat};
    let mut file = File::open(dir)?;
    let mut parts = name.split('/').peekable();
    while let Some(part) = parts.next() {
        let mut flags = OFlags::RDONLY | OFlags::CLOEXEC | OFlags::NOFOLLOW | OFlags::NONBLOCK;
        if parts.peek().is_some() {
            flags |= OFlags::DIRECTORY;
        }
        file = openat(&file, part, flags, Mode::empty())?.into();
    }
    Ok(file)
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
fn open_file(dir: &Path, name: &str) -> io::Result<File> {
    let mut path = dir.to_owned();
    for part in name.split('/') {
        path.push(part);
        if fs::symlink_metadata(&path)?.is_symlink() {
            return Err(io::Error::other("symlink"));
        }
    }
    File::open(path)
}

pub(crate) fn read_file(dir: &Path, name: &str, limit: usize) -> io::Result<Vec<u8>> {
    let file = open_file(dir, name)
        .map_err(|e| io::Error::other(format!("{name}: expected a regular file ({e})")))?;
    if !file.metadata()?.is_file() {
        return Err(io::Error::other(format!("{name}: expected a regular file")));
    }
    let mut bytes = Vec::new();
    file.take(limit as u64 + 1).read_to_end(&mut bytes)?;
    if bytes.len() > limit {
        return Err(io::Error::other(format!("LIMIT: {name} too large")));
    }
    Ok(bytes)
}

pub fn unpack(input: impl Read, dest: &Path) -> io::Result<()> {
    let mut payload = reader::Payload::new();
    let m = reader::verify_with(input, Some(&mut payload))
        .map_err(|e| io::Error::other(e.code()))?
        .manifest;
    let web = m.profile == "web";
    let project = Project {
        origins: m.origins().map(|list| list.to_vec()),
        profile: m.profile,
        title: m.title,
        description: m.description,
        version: m.version,
        entry: m.entry,
        files: m
            .files
            .into_keys()
            .map(|name| {
                if web {
                    source_name(&name).to_string()
                } else {
                    name
                }
            })
            .collect(),
    };
    let parent = dest
        .parent()
        .ok_or_else(|| io::Error::other("expected a new directory"))?;
    let mut builder = tempfile::Builder::new();
    builder.prefix(".ia-unpack-");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        builder.permissions(fs::Permissions::from_mode(0o700));
    }
    let stage = builder.tempdir_in(if parent.as_os_str().is_empty() {
        Path::new(".")
    } else {
        parent
    })?;
    project.save(stage.path())?;
    for (name, data) in payload {
        let path = stage.path().join(project.source(&name));
        fs::create_dir_all(path.parent().unwrap())?;
        File::create_new(path)?.write_all(&data)?;
    }
    publish(stage.path(), dest)?;
    let _ = stage.keep();
    Ok(())
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
fn publish(src: &Path, dest: &Path) -> io::Result<()> {
    use rustix::fs::{CWD, RenameFlags, renameat_with};
    renameat_with(CWD, src, CWD, dest, RenameFlags::NOREPLACE)?;
    Ok(())
}

#[cfg(windows)]
fn publish(src: &Path, dest: &Path) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn MoveFileW(src: *const u16, dest: *const u16) -> i32;
    }
    fn wide(path: &Path) -> io::Result<Vec<u16>> {
        let mut v: Vec<_> = path.as_os_str().encode_wide().collect();
        if v.contains(&0) {
            return Err(io::Error::other("invalid path"));
        }
        v.push(0);
        Ok(v)
    }
    let from = wide(src)?;
    let to = wide(dest)?;
    // SAFETY: both UTF-16 paths remain alive and terminated during the call.
    if unsafe { MoveFileW(from.as_ptr(), to.as_ptr()) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

#[cfg(not(any(target_os = "macos", target_os = "linux", windows)))]
fn publish(_src: &Path, _dest: &Path) -> io::Result<()> {
    Err(io::Error::other(
        "exclusive directory publishing requires macOS or Linux",
    ))
}
