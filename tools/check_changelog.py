"""Block undocumented Player versions and mismatched release artifacts."""
from datetime import date
from pathlib import Path
import os
import plistlib
import re
import subprocess

root = Path(__file__).resolve().parents[1]
def read(path):
    return (root/path).read_text(encoding="utf-8").strip()

def require(ok, message):
    if not ok:
        raise SystemExit("Release check failed: " + message)

def check():
    version = read("release/VERSION")
    pattern = r"\d+\.\d+\.\d+(?:-[a-z]+\.\d+)?"
    require(re.fullmatch(pattern, version), "invalid release/VERSION")
    log = read("CHANGELOG.md")
    sections = re.split(r"^## ", log, flags=re.M)[1:]
    history = {}
    for entry in sections:
        title, _, body = entry.partition("\n")
        match = re.fullmatch(rf"({pattern}) — (\d{{4}}-\d{{2}}-\d{{2}})", title)
        require(match, "expected a dated version heading: " + title)
        name, day = match.groups()
        require(name not in history, "duplicate entry " + name)
        require(re.search(r"^- \S.+", body, re.M), "missing change bullets for " + name)
        history[name] = date.fromisoformat(day)
    require(list(history)[:1] == [version], "newest changelog entry must match release/VERSION")
    require(list(history.values()) == sorted(history.values(), reverse=True), "dates out of order")
    if (root/".git").exists():
        tags = subprocess.check_output(["git","tag","--list","v*"],cwd=root,text=True).splitlines()
        for tag in tags:
            if re.fullmatch("v"+pattern, tag):
                require(tag[1:] in history, "missing history for " + tag)
    if os.getenv("GITHUB_REF_TYPE") == "tag":
        require(os.getenv("GITHUB_REF_NAME") == "v"+version, "tag must match release/VERSION")
    base = version.split("-")[0]
    builds = set()
    for path in ["macos/Finder.plist","macos/Info.plist","macos/thumbnail/Info.plist"]:
        info = plistlib.loads((root/path).read_bytes())
        require(info["CFBundleShortVersionString"] == base, path)
        builds.add(info["CFBundleVersion"])
    require(len(builds)==1, "Mac build numbers differ")
    require(f"VersionInfoVersion={base}.{builds.pop()}" in read("windows/installer.iss"), "Windows build number")
    require(f"version:'{base}'" in read("windows/package.cjs"), "Windows package version")
    prefix = f"IA-Player-{version}-"
    require(f"OutputBaseFilename={prefix}Windows-x64-Setup" in read("windows/installer.iss"), "Setup filename")
    for suffix in ["macOS-arm64.dmg","Windows-x64-Setup.exe"]:
        url = f"https://github.com/arzuhuseyn/interactive-artifacts/releases/download/v{version}/{prefix}{suffix}"
        for page in ["README.md","site/index.html"] + (["windows/README.md"] if suffix.endswith(".exe") else []):
            require(url+".sha256" in read(page) and (url+'"' in read(page) or url+')' in read(page)), "stale download in "+page)
    print("PASS changelog, version, builds and links for", version)

if __name__ == "__main__":
    check()
