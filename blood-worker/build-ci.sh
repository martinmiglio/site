#!/usr/bin/env bash
# Native build helper for x86-64-v3 Linux (CI or a developer workstation) with
# Blood v0.0.19 and LLVM 23 already installed. See blood-worker/README.md.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
blood="${BLOOD:-$HOME/.blood/bin/blood}"
src="${BLOOD_SRC:-}"

# BLOOD_SRC is accepted for parity with blood/build-ci.sh (CI passes the v0.0.19
# checkout); this package only uses std from the compiler's sealed std-store, but
# validate the checkout when one is supplied.
if [[ -n "$src" ]]; then
  if [[ -d "$src/.git" ]] && command -v git >/dev/null 2>&1; then
    tag="$(git -C "$src" -c safe.directory="$src" describe --tags --exact-match 2>/dev/null || true)"
    if [[ "$tag" != "v0.0.19" ]]; then
      echo "blood-worker/build-ci.sh: BLOOD_SRC ($src) must be checked out at v0.0.19 (got '${tag:-unknown}')" >&2
      exit 1
    fi
  elif [[ ! -f "$src/workspace.blood" ]]; then
    echo "blood-worker/build-ci.sh: BLOOD_SRC ($src) does not look like a Blood source checkout" >&2
    exit 1
  fi
fi

export BLOOD_CC="${BLOOD_CC:-/usr/bin/clang-23}"
export BLOOD_WASM_LD="${BLOOD_WASM_LD:-/usr/bin/wasm-ld-23}"
exec env BLOOD="$blood" BLOOD_SRC="$src" bash "$here/build.sh" "$@"
