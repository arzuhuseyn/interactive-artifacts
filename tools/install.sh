#!/bin/bash
set -eu
source_app=".build/finder/IA Player.app"
apps="$HOME/Applications"
target="$apps/IA Player.app"
mkdir -p "$apps"
if [[ -L "$target" ]] || { [[ -e "$target" ]] && [[ "$(plutil -extract CFBundleIdentifier raw "$target/Contents/Info.plist")" != local.ia.player.finder ]]; }; then
    echo "Another app occupies $target" >&2
    exit 1
fi
stage=$(mktemp -d "$apps/.ia-update.XXXXXXXX")
ditto "$source_app" "$stage/IA Player.app"
codesign --verify --deep --strict "$stage/IA Player.app"
if [[ -e "$target" ]]; then
    mv "$target" "$stage/previous.bundle"
fi
if ! mv "$stage/IA Player.app" "$target"; then
    if [[ -e "$stage/previous.bundle" ]]; then mv "$stage/previous.bundle" "$target"; fi
    exit 1
fi
if [[ -e "$stage/previous.bundle" ]]; then
    backup=".build/previous-$(basename "$stage").bundle"
    mv "$stage/previous.bundle" "$backup"
    echo "Backup in $backup"
fi
rmdir "$stage"
# ditto preserves the bundle timestamp, which can leave the old Dock icon cached.
register=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
if [[ -n "${backup:-}" ]]; then
    "$register" -u "$target" || true
fi
touch "$target"
"$register" -f "$target"
"$register" -f "$target/Contents/Helpers/IA Video.app"
/usr/bin/pluginkit -a "$target/Contents/PlugIns/IAThumbnail.appex"
echo "Installed $target"
