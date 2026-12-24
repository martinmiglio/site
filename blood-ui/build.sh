#!/usr/bin/env bash
# Build the Blood UI packages:
#   runtime -> public/blood-ui/ui.wasm (browser runtime, imports env.dom_*)
#   markup  -> blood-ui/markup.wasm (build-only renderer, no imports)
# Requires the Blood toolchain pinned in .blood-version and LLVM 23
# (clang-23 + wasm-ld-23).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/.." && pwd)"
blood="${BLOOD:-blood}"
runtime_out="${1:-$root/public/blood-ui}"
markup_out="${2:-$here/markup.wasm}"
case "$runtime_out" in
  /*) ;;
  *) runtime_out="$PWD/$runtime_out" ;;
esac
case "$markup_out" in
  /*) ;;
  *) markup_out="$PWD/$markup_out" ;;
esac
db_runtime="$(mktemp -d "${TMPDIR:-/tmp}/blood-ui-runtime-db.XXXXXX")"
db_markup="$(mktemp -d "${TMPDIR:-/tmp}/blood-ui-markup-db.XXXXXX")"
trap 'rm -rf -- "$db_runtime" "$db_markup"' EXIT

mkdir -p "$runtime_out" "$(dirname "$markup_out")"

# The runtime imports the `env.dom_*` host functions supplied by the JS bridge,
# so unresolved symbols must become WebAssembly imports. The wrapper stays here
# (not in Ffi.common.ld_flags) because manifest ld_flags also reach native test
# links, where clang rejects --allow-undefined.
cd "$here/runtime"
"$blood" --db "$db_runtime" load .
BLOOD_WASM_LD="${BLOOD_WASM_LD:-$here/wasm-ld.sh}" \
  "$blood" --db "$db_runtime" build blood_ui_runtime --emit cdylib --target wasm32-unknown-unknown -o "$runtime_out/ui.wasm"

# The markup module has no host imports and must never allow undefined symbols.
cd "$here/markup"
"$blood" --db "$db_markup" load .
BLOOD_WASM_LD="${WASM_LD:-/usr/bin/wasm-ld-23}" \
  "$blood" --db "$db_markup" build blood_ui_markup --emit cdylib --target wasm32-unknown-unknown -o "$markup_out"

ls -lh "$runtime_out/ui.wasm" "$markup_out"
bash "$root/blood/manifest.sh" --write blood-ui/source.sha256 \
  .blood-version \
  blood-ui/runtime/package.blood blood-ui/runtime/src \
  blood-ui/markup/package.blood blood-ui/markup/src
