#!/bin/sh
# wasm-ld wrapper for the Blood UI module. The module imports `env.dom_*` host
# functions supplied by the JS bridge, so unresolved symbols are allowed to become
# WebAssembly imports. Override WASM_LD if LLVM 23 lives elsewhere.
exec "${WASM_LD:-/usr/bin/wasm-ld-23}" "$@" --allow-undefined
