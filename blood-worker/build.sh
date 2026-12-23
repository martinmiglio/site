#!/usr/bin/env bash
# Build the Blood worker wasm module into src/blood-worker/worker.wasm.
# Requires the Blood toolchain pinned in .blood-version and LLVM 23
# (clang-23 + wasm-ld-23).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/.." && pwd)"
blood="${BLOOD:-blood}"
out="${1:-$root/src/blood-worker/worker.wasm}"
case "$out" in
  /*) ;;
  *) out="$PWD/$out" ;;
esac
db="$(mktemp -d "${TMPDIR:-/tmp}/blood-worker-db.XXXXXX")"
trap 'rm -rf -- "$db"' EXIT

mkdir -p "$(dirname "$out")"
cd "$here"
"$blood" --db "$db" load .
"$blood" --db "$db" build blood_worker --emit cdylib --target wasm32-unknown-unknown -o "$out"
ls -lh "$out"
bash "$root/blood/manifest.sh" --write blood-worker/source.sha256 .blood-version blood-worker/package.blood blood-worker/src
