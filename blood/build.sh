#!/usr/bin/env bash
# Build the Blood capsules background surface into public/blood/.
# Requires a Blood checkout at the matching version (BLOOD_SRC) and a `blood`
# compiler (BLOOD, default `blood`).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/.." && pwd)"
blood="${BLOOD:-blood}"
version="$(tr -d '[:space:]' <"$root/.blood-version")"
blood_src="${BLOOD_SRC:?set BLOOD_SRC to a Blood checkout (v$version)}"
out="${1:-$root/public/blood}"
case "$out" in
  /*) ;;
  *) out="$PWD/$out" ;;
esac
stage="$root/blood/.stage"
rm -rf -- "$stage/pkg/preview"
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
printf 'Workspace { members: ["std", "pkg/verify", "pkg/abi", "pkg/ui", "pkg/ui/tokens", "pkg/ui/authority", "pkg/ui/doc", "pkg/ui/handoff", "pkg/ui/render_plan", "pkg/ui/web", "pkg/preview"], toolchain: "%s" }\n' "$version" >"$stage/workspace.blood"
cp "$here/frame.blood" "$here/package.blood" "$here/view.blood" "$stage/pkg/preview/"

(
  cd "$stage"
  export BLOOD_STD_STORE=0
  "$blood" --db db load --stage-only .
  "$blood" --db db check preview
  "$blood" --db db lint preview
  "$blood" --db db build preview --cdylib --target wasm32-unknown-unknown -o surface.wasm
)

cp "$blood_src/pkg/ui/web/js/"{abi.js,trap.js,window.js,render.js,editor.js} "$stage/surface.wasm" "$here/host.js" "$out/"
cp "$stage/pkg/ui/linux/shaders.wgsl.inc" "$out/ui.wgsl"
bash "$root/blood/manifest.sh" --write blood/source.sha256 .blood-version blood/frame.blood blood/package.blood blood/view.blood
if [[ "$out" == "$root/public/blood" ]]; then
  bash "$root/blood/manifest.sh" --write blood/artifacts.sha256 \
    public/blood/abi.js public/blood/editor.js public/blood/host.js public/blood/render.js \
    public/blood/trap.js public/blood/ui.wgsl public/blood/window.js
fi
ls -lh "$out"
