#!/usr/bin/env bash
# Packs the speech model that Dogear downloads when you turn on talking to the note box:
#
#   .github/scripts/speech-model.sh <parakeet-v2.tar.gz>
#
# The files come from the sherpa-onnx project, and have to be the ones Dogear was tried with
# (.github/speech-model/files.sha256). The same files always give the same archive, whose checksum
# is in src-tauri/src/speech_model.rs.
set -euo pipefail
to=$(realpath "$1")
about=$PWD/.github/speech-model
name=sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
curl -fsSL --retry 3 "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$name.tar.bz2" | tar -xj
cd "$name"
sha256sum --check --strict "$about/files.sha256"
cp "$about/ABOUT.txt" .
mapfile -t files < <({ echo ABOUT.txt; awk '{ print $2 }' "$about/files.sha256"; } | LC_ALL=C sort)
tar --mtime=2026-12-25T00:00Z --owner=0 --group=0 --numeric-owner --mode=644 --format=ustar -cf - "${files[@]}" | gzip -n -6 >"$to"
sha256sum "$to"
