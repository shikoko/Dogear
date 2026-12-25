#!/usr/bin/env bash
# Builds Dogear's setup for Windows, in Git Bash:
#
#   VERSION=0.2.0 .github/scripts/build-setup.sh <Rust target> <x64 or arm64>
#
# What people download is Dogear's own setup (src-tauri/setup): a window in the app's look that
# carries two of Tauri's installers, one just for you and one for everyone on the PC, and runs one
# of them silently. The automatic updates download it too. It ends up in installers/. With
# TAURI_SIGNING_PRIVATE_KEY set it's signed for updates, as a .sig beside it.
set -euo pipefail
target=$1
arch=$2
export DOGEAR_VERSION=$VERSION
root=$PWD
release=src-tauri/target/$target/release
bundle=$release/bundle/nsis
work=src-tauri/target/setup-parts
rm -rf "$bundle" "$work" installers
mkdir -p "$work" installers
# The signing key is only for the last step: Tauri would sign parts nobody downloads.
key=${TAURI_SIGNING_PRIVATE_KEY:-}
unset TAURI_SIGNING_PRIVATE_KEY

build_setup() {
  TAURI_CONFIG="{\"version\":\"$VERSION\"}" cargo build --manifest-path src-tauri/Cargo.toml \
    --release --locked -p dogear-setup --features custom-protocol --target "$target"
}

# The uninstall window is the setup without installers in it. It's installed beside the app, and
# Windows' list of apps points to it (src-tauri/windows/hooks.nsh).
npm run setup:build
build_setup
cp "$release/dogear-setup.exe" "$work/dogear-uninstall.exe"

# What listens while you talk to the note box. Dogear starts it from the folder it's installed in.
node tools/hear.mjs build "$target" "$work"

resources="\"target/setup-parts/dogear-uninstall.exe\":\"dogear-uninstall.exe\",\"target/setup-parts/dogear-hear.exe\":\"dogear-hear.exe\""
config="{\"version\":\"$VERSION\",\"bundle\":{\"resources\":{$resources}}}"
npm run tauri -- build --target "$target" --config "$config" --no-bundle

# Making an installer marks the program inside as installed by one, for the updater, which changes
# the file. That's done once here, so both installers carry the same program.
node .github/scripts/mark-installed.mjs "$release/dogear.exe"

installer() {
  npm run tauri -- bundle --target "$target" --bundles nsis --no-binary-patching --config "$config" \
    --config "{\"bundle\":{\"windows\":{\"nsis\":{\"installMode\":\"$1\"}}}}"
  mv "$bundle"/*-setup.exe "$work/$2.exe"
}
installer currentUser just-me
installer perMachine everyone

DOGEAR_INSTALLER="$(cygpath -w "$root/$work/just-me.exe")" \
  DOGEAR_INSTALLER_ALL="$(cygpath -w "$root/$work/everyone.exe")" build_setup
setup="installers/Dogear_${VERSION}_$arch-setup.exe"
cp "$release/dogear-setup.exe" "$setup"

if [ -n "$key" ]; then
  TAURI_SIGNING_PRIVATE_KEY=$key npm run tauri -- signer sign --app-version "$VERSION" \
    --password "${TAURI_SIGNING_PRIVATE_KEY_PASSWORD:-}" "$setup"
else
  echo "::warning::No TAURI_SIGNING_PRIVATE_KEY, so the setup isn't signed for updates."
fi
ls -l installers
