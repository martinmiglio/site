#!/usr/bin/env bash
# Build the Blood capsules background surface into public/blood/.
# Requires a Blood checkout at the matching version (BLOOD_SRC) and a `blood`
# compiler (BLOOD, default `blood`).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/.." && pwd)"
blood="${BLOOD:-blood}"
blood_src="${BLOOD_SRC:?set BLOOD_SRC to a Blood checkout (v0.0.19)}"
out="${1:-$root/public/blood}"
stage="$root/blood/.stage"
mkdir -p "$stage/pkg/preview" "$out"

libs=(std pkg/verify pkg/abi pkg/ui)
for lib in "${libs[@]}"; do
  rsync -ac --delete "$blood_src/$lib/" "$stage/$lib/"
done
for d in "$stage/pkg"/*; do
  [[ -d "$d" ]] || continue
  base="${d##*/}"
  [[ "$base" == "preview" || " ${libs[*]} " == *" pkg/$base "* ]] || rm -rf -- "$d"
done
printf 'Workspace { members: ["std", "pkg/verify", "pkg/abi", "pkg/ui", "pkg/ui/tokens", "pkg/ui/authority", "pkg/ui/doc", "pkg/ui/handoff", "pkg/ui/render_plan", "pkg/ui/web", "pkg/preview"] }\n' > "$stage/workspace.blood"
cp "$here/frame.blood" "$here/package.blood" "$here/view.blood" "$stage/pkg/preview/"

(
  cd "$stage"
  export BLOOD_STD_STORE=0
  if [[ ! -f .loaded ]]; then
    "$blood" --db db load --stage-only .
    : > .loaded
  fi
  "$blood" --db db build preview --cdylib --target wasm32-unknown-unknown -o surface.wasm
)

cp "$blood_src/pkg/ui/web/js/"{abi.js,trap.js,window.js,render.js,editor.js} "$stage/surface.wasm" "$here/host.js" "$out/"
cp "$stage/pkg/ui/linux/shaders.wgsl.inc" "$out/ui.wgsl"
ls -lh "$out"
