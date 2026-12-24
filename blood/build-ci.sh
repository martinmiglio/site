#!/usr/bin/env bash
# Native build helper for x86-64-v3 Linux (CI or a developer workstation) with
# the Blood toolchain pinned in .blood-version and LLVM 23 already installed.
# See blood/README.md.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/.." && pwd)"
version="$(tr -d '[:space:]' <"$root/.blood-version")"
blood="${BLOOD:-$HOME/.blood/bin/blood}"
src="${BLOOD_SRC:-${TMPDIR:-/tmp}/blood-src-v$version}"

got="$("$blood" --version 2>/dev/null || true)"
if [[ "$got" != *"$version"* ]]; then
  echo "blood/build-ci.sh: $blood must be Blood v$version (got '${got:-unknown}')" >&2
  exit 1
fi

if [[ ! -d "$src" ]]; then
  if ! command -v git >/dev/null 2>&1; then
    echo "blood/build-ci.sh: set BLOOD_SRC to a Blood v$version checkout (git is not installed)" >&2
    exit 1
  fi
  git clone --depth 1 --branch "v$version" https://github.com/anomalyco/blood.git "$src"
fi
if [[ -d "$src/.git" ]] && command -v git >/dev/null 2>&1; then
  tag="$(git -C "$src" -c safe.directory="$src" describe --tags --exact-match 2>/dev/null || true)"
  if [[ "$tag" != "v$version" ]]; then
    echo "blood/build-ci.sh: BLOOD_SRC ($src) must be checked out at v$version (got '${tag:-unknown}')" >&2
    exit 1
  fi
elif [[ ! -f "$src/workspace.blood" || ! -d "$src/pkg/ui/web/js" ]]; then
  echo "blood/build-ci.sh: BLOOD_SRC ($src) does not look like a Blood source checkout" >&2
  exit 1
fi

export BLOOD_CC="${BLOOD_CC:-/usr/bin/clang-23}"
export BLOOD_WASM_LD="${BLOOD_WASM_LD:-/usr/bin/wasm-ld-23}"
exec env BLOOD="$blood" BLOOD_SRC="$src" bash "$here/build.sh" "$@"
