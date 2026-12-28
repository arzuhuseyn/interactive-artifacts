use crate::{PAYLOAD, reader};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::Path;

pub const CONFIG: &str = ".ia.json";

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Project {
    #[serde(default = "web_profile")]
    profile: String,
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
            title: title.into(),
            description: "Interactive Artifact".into(),
            version: "1.0.0".into(),
            entry: "index.html".into(),
            files: PAYLOAD.map(String::from).into(),
        })
    }

    pub fn load(dir: &Path) -> io::Result<Self> {
        let project = match fs::symlink_metadata(dir.join(CONFIG)) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => Self::starter(dir)?,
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
        if project.profile != "offline-web" && project.profile != reader::html::PROFILE {
            return Err(io::Error::other("UNSUPPORTED_PROFILE"));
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
        if !reader::manifest::paths_ok(project.files.iter().map(String::as_str)) {
            return Err(io::Error::other(
                "BAD_PROJECT: invalid or duplicate payload path, or file count outside 1–127",
            ));
        }
        if !project.files.contains(&project.entry) {
            return Err(io::Error::other("BAD_PROJECT: entry missing from files"));
        }
        Ok(project)
    }

    pub fn manifest(&self, hashes: BTreeMap<&String, String>) -> Value {
        let format = if self.files.iter().any(|name| reader::manifest::media(name)) {
            "0.2"
        } else {
            "0.1"
        };
        json!({"format":format,"profile":self.profile,"title":self.title,
               "description":self.description,"version":self.version,"entry":self.entry,
               "permissions":{"network":false,"storage":false},"files":hashes})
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
    let project = Project {
        profile: m.profile,
        title: m.title,
        description: m.description,
        version: m.version,
        entry: m.entry,
        files: m.files.into_keys().collect(),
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
        let path = stage.path().join(name);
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
