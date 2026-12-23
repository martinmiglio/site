#!/usr/bin/env bash
# Native build helper for x86-64-v3 Linux (CI or a developer workstation) with
# the Blood toolchain pinned in .blood-version and LLVM 23 already installed.
# See blood-ui/README.md.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/.." && pwd)"
version="$(tr -d '[:space:]' <"$root/.blood-version")"
blood="${BLOOD:-$HOME/.blood/bin/blood}"
src="${BLOOD_SRC:-}"

got="$("$blood" --version 2>/dev/null || true)"
if [[ "$got" != *"$version"* ]]; then
  echo "blood-ui/build-ci.sh: $blood must be Blood v$version (got '${got:-unknown}')" >&2
  exit 1
fi

# BLOOD_SRC is accepted for parity with blood/build-ci.sh (CI passes the pinned
# checkout); these packages only use std from the compiler's sealed std-store, but
# validate the checkout when one is supplied.
if [[ -n "$src" ]]; then
  if [[ -d "$src/.git" ]] && command -v git >/dev/null 2>&1; then
    tag="$(git -C "$src" -c safe.directory="$src" describe --tags --exact-match 2>/dev/null || true)"
    if [[ "$tag" != "v$version" ]]; then
      echo "blood-ui/build-ci.sh: BLOOD_SRC ($src) must be checked out at v$version (got '${tag:-unknown}')" >&2
      exit 1
    fi
  elif [[ ! -f "$src/workspace.blood" ]]; then
    echo "blood-ui/build-ci.sh: BLOOD_SRC ($src) does not look like a Blood source checkout" >&2
    exit 1
  fi
fi

export BLOOD_CC="${BLOOD_CC:-/usr/bin/clang-23}"
# Runtime wasm imports env.dom_* through this wrapper; build.sh uses plain
# wasm-ld for the import-free markup package.
export BLOOD_WASM_LD="${BLOOD_WASM_LD:-$here/wasm-ld.sh}"
exec env BLOOD="$blood" BLOOD_SRC="$src" bash "$here/build.sh" "$@"
