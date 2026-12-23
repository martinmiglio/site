#!/usr/bin/env bash
# Build the Blood markup renderer into blood-ui/markup.wasm (build-only, never
# served). Requires the Blood toolchain pinned in .blood-version and LLVM 23
# (clang-23 + wasm-ld-23).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/.." && pwd)"
blood="${BLOOD:-blood}"
out="${1:-$here/markup.wasm}"
case "$out" in
  /*) ;;
  *) out="$PWD/$out" ;;
esac
db="$(mktemp -d "${TMPDIR:-/tmp}/blood-ui-markup-db.XXXXXX")"
trap 'rm -rf -- "$db"' EXIT

mkdir -p "$(dirname "$out")"
cd "$here/markup"
"$blood" --db "$db" load .
BLOOD_WASM_LD="${WASM_LD:-/usr/bin/wasm-ld-23}" \
  "$blood" --db "$db" build blood_ui_markup --emit cdylib --target wasm32-unknown-unknown -o "$out"
ls -lh "$out"
bash "$here/manifest.sh" --write blood-ui/source.sha256 \
  .blood-version \
  blood-ui/markup/package.blood blood-ui/markup/src
