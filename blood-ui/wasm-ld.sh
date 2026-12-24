#!/bin/sh
# wasm-ld wrapper for the Blood UI runtime module (blood-ui/runtime). The module
# imports `env.dom_*` host functions supplied by the JS bridge, so unresolved
# symbols are allowed to become WebAssembly imports. Override WASM_LD if LLVM 23
# lives elsewhere.
#
# Blood v0.0.19 also accepts `common: Link { ld_flags: ["--allow-undefined"] }` in
# Ffi in package.blood, but `common` flags also reach native test links (clang
# rejects --allow-undefined), so the runtime keeps this wasm-only wrapper. The
# markup package has no imports and is built with plain wasm-ld.
exec "${WASM_LD:-/usr/bin/wasm-ld-23}" "$@" --allow-undefined
