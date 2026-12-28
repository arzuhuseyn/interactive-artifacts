mod author;
mod preview;
mod reader;
use std::{
    env, fs,
    io::{self, Write},
    path::Path,
    process::ExitCode,
};

const HELP: &str = "iactl 0.4 — Interactive Artifact tools
  iactl keygen KEY  Create a private Ed25519 seed and print its fingerprint
  iactl sign FILE KEY OUTPUT  Sign a verified web package as IA 0.3 or 0.4
  iactl verify FILE FINGERPRINT  Require a matching signed publisher
  iactl init NAME       Create a new counter project
  iactl init --template vanilla|react|vue NAME
  iactl build [--static] DIRECTORY  Capture an offline preview or skip execution with --static
  iactl dev [--no-open] DIRECTORY  Watch and rebuild on edits
  iactl init --interactive NAME  Create an isolated score keeper
  iactl scene FILE      Export a verified player model as JSON
  iactl import HTTPS_URL [OUTPUT.ia]  Package a public frontend you may redistribute
  iactl pack [--compress] DIRECTORY  Package a public website folder or .ia.json project
  iactl validate FILE   Check container, manifest and payload integrity
  iactl inspect FILE    Print verified metadata, inventory and package ID
  iactl unpack FILE [DIR]  Restore editable sources into a new directory
Edit .ia.json to choose metadata and files. Existing outputs are preserved.";

fn write_new(path: &Path, data: &[u8]) -> io::Result<()> {
    let mut file = fs::File::create_new(path)
        .map_err(|e| io::Error::new(e.kind(), format!("{}: {e}", path.display())))?;
    if let Err(error) = file.write_all(data) {
        drop(file);
        let _ = fs::remove_file(path);
        return Err(error);
    }
    Ok(())
}

fn run() -> io::Result<()> {
    let mut args: Vec<_> = env::args_os().skip(1).collect();
    if let [cmd, flag, kind, name] = args.as_slice()
        && cmd == "init"
        && flag == "--template"
    {
        if kind != "vanilla" {
            return author::init(Path::new(name), kind.to_str().unwrap_or_default());
        }
        args.drain(1..3);
    }
    match args.as_slice() {
        [cmd, url, rest @ ..] if cmd == "import" && rest.len() <= 1 => {
            let output = rest
                .first()
                .map(Path::new)
                .unwrap_or_else(|| Path::new("website.ia"));
            if output.try_exists()? {
                return Err(io::Error::other("Output already exists"));
            }
            let stage = tempfile::tempdir()?;
            let result =
                std::process::Command::new(if cfg!(windows) { "python" } else { "python3" })
                    .args(["-I", "-c", include_str!("import_site.py")])
                    .arg(url)
                    .arg(stage.path())
                    .status()
                    .map_err(|e| {
                        io::Error::other(format!("Import requires Python 3.10 or later: {e}"))
                    })?;
            if !result.success() {
                return Err(io::Error::other("Website import failed"));
            }
            let archive = ia_core::pack_with_compression(stage.path(), true)?;
            write_new(output, &archive)?;
            println!("Wrote {} ({} bytes)", output.display(), archive.len());
            return Ok(());
        }
        [cmd, path] if cmd == "keygen" => {
            let (seed, fingerprint) = ia_core::publisher::generate()?;
            let mut opts = fs::OpenOptions::new();
            #[cfg(unix)]
            {
                use std::os::unix::fs::OpenOptionsExt;
                opts.mode(0o600);
            }
            opts.create_new(true)
                .write(true)
                .open(path)?
                .write_all(&seed)?;
            println!("{fingerprint}");
            return Ok(());
        }
        [cmd, input, key, out] if cmd == "sign" => {
            use std::io::Read;
            let mut seed = [0; 32];
            let mut file = fs::File::open(key)?;
            let info = file.metadata()?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                if info.permissions().mode() & 0o077 != 0 {
                    return Err(io::Error::other("Private key requires mode 600"));
                }
            }
            if !info.is_file() || info.len() != 32 {
                return Err(io::Error::other("Invalid private key"));
            }
            file.read_exact(&mut seed)?;
            let signed = ia_core::publisher::sign(fs::File::open(input)?, &seed)?;
            return write_new(Path::new(out), &signed);
        }
        [cmd, input, pin] if cmd == "verify" => {
            let report = ia_core::reader::verify(fs::File::open(input)?)
                .map_err(|e| io::Error::other(e.code()))?;
            if report
                .publisher
                .as_ref()
                .is_none_or(|p| Some(p.as_str()) != pin.to_str())
            {
                return Err(io::Error::other("Missing signature or publisher mismatch"));
            }
            println!("Verified {}", report.package_id);
            return Ok(());
        }
        [cmd, dir] if cmd == "build" || cmd == "dev" => {
            return author::run(Path::new(dir), cmd == "dev", cmd == "dev", true);
        }
        [cmd, opt, dir] if cmd == "build" && opt == "--static" => {
            return author::run(Path::new(dir), false, false, false);
        }
        [cmd, opt, dir] if cmd == "dev" && opt == "--no-open" => {
            return author::run(Path::new(dir), true, false, true);
        }
        _ => {}
    }
    if args.len() == 1 && args[0] == "--lab-assets" {
        return reader::lab_assets();
    }
    if args.is_empty() || args.len() == 1 && (args[0] == "--help" || args[0] == "-h") {
        println!("{HELP}");
        return Ok(());
    }
    if let [cmd, flag, name] = args.as_slice()
        && cmd == "init"
        && flag == "--interactive"
    {
        let dir = Path::new(name);
        fs::create_dir(dir)?;
        write_new(
            &dir.join(".ia.json"),
            include_bytes!("../../fixtures/score/.ia.json"),
        )?;
        write_new(
            &dir.join("index.html"),
            include_bytes!("../../fixtures/score/index.html"),
        )?;
        write_new(
            &dir.join("main.js"),
            include_bytes!("../../fixtures/score/main.js"),
        )?;
        return Ok(());
    }
    if let [cmd, input, rest @ ..] = args.as_slice() {
        let source = Path::new(input);
        if cmd == "--unpack" && rest.is_empty() {
            return ia_core::unpack(io::stdin().lock(), source);
        }
        if cmd == "unpack" && rest.len() <= 1 {
            let dest = rest
                .first()
                .map(std::path::PathBuf::from)
                .unwrap_or_else(|| source.with_extension(""));
            reader::launch(source, "unpack", Some(&dest))?;
            println!("Unpacked into {}", dest.display());
            return Ok(());
        }
    }
    let compress = matches!(args.as_slice(),[cmd,flag,_] if cmd=="pack" && flag=="--compress");
    if compress {
        args.remove(1);
    }
    let [cmd, input] = args.as_slice() else {
        return Err(io::Error::other(HELP));
    };
    let dir = Path::new(input);
    if cmd == "--reader" {
        return reader::worker(input.to_str().unwrap_or_default());
    }
    if let Some(mode @ ("validate" | "inspect" | "scene")) = cmd.to_str() {
        return reader::launch(dir, mode, None);
    }
    if cmd == "init" && !input.to_string_lossy().starts_with("--") {
        fs::create_dir(dir)?;
        ia_core::init_config(&dir.canonicalize()?)?;
        for (name, data) in [
            ("index.html", include_str!("../starter/index.html")),
            ("main.js", include_str!("../starter/main.js")),
            ("style.css", include_str!("../starter/style.css")),
        ] {
            write_new(&dir.join(name), data.as_bytes())?;
        }
        println!("Created {}", dir.display());
    } else if cmd == "pack" {
        let project = dir.canonicalize()?;
        let archive = ia_core::pack_with_compression(&project, compress)?;
        if !project.join(".ia.json").exists() {
            let report = ia_core::reader::verify(archive.as_slice())
                .map_err(|e| io::Error::other(e.code()))?;
            eprintln!("Public folder inventory (use .ia.json to restrict):");
            for name in report.manifest.files.keys() {
                eprintln!("  {name}");
            }
            if let Some(origins) = report.manifest.origins() {
                for origin in origins {
                    eprintln!("  Requested origin: {origin}")
                }
            }
        }
        let output = project.with_added_extension("ia");
        write_new(&output, &archive)?;
        println!("Wrote {} ({} bytes)", output.display(), archive.len());
    } else {
        return Err(io::Error::other(HELP));
    }
    Ok(())
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("iactl: {e}");
            ExitCode::FAILURE
        }
    }
}
