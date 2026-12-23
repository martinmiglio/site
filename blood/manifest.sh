#!/usr/bin/env bash
# Write or check SHA-256 manifests for Blood sources and deterministic assets.
#
#   blood/manifest.sh --write <manifest> <file-or-dir>...
#   blood/manifest.sh --check <manifest> <file-or-dir>...
#
# Paths in the manifest are relative to the repository root, sorted in C locale,
# and use sha256sum's `<hash>  <path>` format. Directories include every regular
# file below them.
set -euo pipefail

if [[ $# -lt 3 ]]; then
  echo "usage: blood/manifest.sh --write|--check <manifest> <file-or-dir>..." >&2
  exit 2
fi

mode="$1"
manifest="$2"
shift 2

case "$mode" in
  --write | --check) ;;
  *)
    echo "blood/manifest.sh: unknown mode '$mode' (expected --write or --check)" >&2
    exit 2
    ;;
esac

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

if command -v sha256sum >/dev/null 2>&1; then
  hash_cmd=(sha256sum)
elif command -v shasum >/dev/null 2>&1; then
  hash_cmd=(shasum -a 256)
else
  echo "blood/manifest.sh: sha256sum or shasum is required" >&2
  exit 1
fi

tmp="$(mktemp "${TMPDIR:-/tmp}/blood-manifest.XXXXXX")"
trap 'rm -f -- "$tmp"' EXIT

files=()
for input in "$@"; do
  if [[ -d "$input" ]]; then
    while IFS= read -r file; do
      files+=("$file")
    done < <(find "$input" -type f | LC_ALL=C sort)
  elif [[ -f "$input" ]]; then
    files+=("$input")
  else
    echo "blood/manifest.sh: missing input '$input'" >&2
    exit 1
  fi
done

if [[ ${#files[@]} -eq 0 ]]; then
  echo "blood/manifest.sh: no input files for '$manifest'" >&2
  exit 1
fi

while IFS= read -r file; do
  hash="$("${hash_cmd[@]}" "$file" | awk '{print $1}')"
  printf '%s  %s\n' "$hash" "$file"
done < <(printf '%s\n' "${files[@]}" | LC_ALL=C sort -u) >"$tmp"

if [[ "$mode" == "--write" ]]; then
  mkdir -p "$(dirname "$manifest")"
  mv -- "$tmp" "$manifest"
  echo "wrote $manifest ($(wc -l <"$manifest" | tr -d ' ') files)"
  exit 0
fi

if [[ ! -f "$manifest" ]]; then
  echo "blood/manifest.sh: missing manifest '$manifest'" >&2
  exit 1
fi

if ! cmp -s "$tmp" "$manifest"; then
  echo "blood/manifest.sh: '$manifest' is out of date" >&2
  diff -u "$manifest" "$tmp" >&2 || true
  exit 1
fi
