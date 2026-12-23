#!/usr/bin/env bash
# Compile-fail diagnostics coverage for the blood_ui template deriver.
# Each fixture under blood-ui/compile-fail/*.blood is loaded in a temporary copy
# of the blood-ui/markup package; leading `// expect: <substring>` lines must
# appear in the compiler's refusal output.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
blood="${BLOOD:-blood}"
fixtures="$here/compile-fail"
tmp="$(mktemp -d "${TMPDIR:-/tmp}/blood-ui-compile-fail.XXXXXX")"
trap 'rm -rf -- "$tmp"' EXIT

mkdir -p "$tmp/pkg"
cp -R "$here/markup/src" "$tmp/pkg/src"
cp "$here/markup/package.blood" "$tmp/pkg/package.blood"

failures=0
count=0
for fixture in "$fixtures"/*.blood; do
  [ -e "$fixture" ] || {
    echo "blood-ui/check-compile-fail.sh: no fixtures in $fixtures" >&2
    exit 1
  }
  name="$(basename "$fixture" .blood)"
  expects="$(grep '^// expect: ' "$fixture" || true)"
  if [ -z "$expects" ]; then
    echo "FAIL $name: no '// expect:' lines" >&2
    failures=$((failures + 1))
    continue
  fi

  cp "$fixture" "$tmp/pkg/src/compile_fail_case.blood"
  db="$tmp/db-$name"
  set +e
  output="$("$blood" --db "$db" load "$tmp/pkg" 2>&1)"
  rc=$?
  set -e
  rm -f "$tmp/pkg/src/compile_fail_case.blood"
  rm -rf "$db"

  ok=1
  if [ "$rc" -eq 0 ]; then
    echo "FAIL $name: expected compile failure, got success" >&2
    ok=0
  fi
  while IFS= read -r want; do
    want="${want#// expect: }"
    if [[ "$output" != *"$want"* ]]; then
      echo "FAIL $name: missing diagnostic text: $want" >&2
      ok=0
    fi
  done <<< "$expects"

  if [ "$ok" -eq 1 ]; then
    echo "ok: $name"
    count=$((count + 1))
  else
    printf '%s\n' "$output" | sed 's/^/    /' >&2
    failures=$((failures + 1))
  fi
done

if [ "$failures" -ne 0 ]; then
  echo "FAIL: $failures compile-fail case(s) failed" >&2
  exit 1
fi
echo "ok: $count compile-fail cases"
