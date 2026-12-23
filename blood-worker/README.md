# Blood worker (`/og-video.mp4` Range planner)

Blood WASM module for the Cloudflare Worker that serves `/og-video.mp4` with
real HTTP Range support. All routing, method checks, Range parsing, status and
header decisions live in `blood-worker/src/worker.blood` (pure Blood, `caps: []`,
no host imports). The Cloudflare Worker entry is a thin JS/TS shim:

- `src/worker.ts` imports `src/blood-worker/worker.wasm` as a compiled wasm
  module and default-exports `createWorker(workerWasm)`.
- `src/blood-worker/shim.ts` instantiates the module once, marshals the request
  method/path/Range header and plan output across the wasm ABI, fetches the
  asset from `env.ASSETS`, slices the buffered body and constructs the
  `Response`.
- `src/blood-worker/worker.wasm` is the committed build artifact.

## Files

- `blood-worker/package.blood` — Blood package `blood_worker` (`caps: []`, std only).
- `blood-worker/src/worker.blood` — Range parser, response planner and
  `worker_plan` export.
- `blood-worker/src/worker_tests.blood` — parser/plan edge-case tests.
- `blood-worker/build.sh` — loads the package into a temp store and builds
  `src/blood-worker/worker.wasm` (release `cdylib`, `wasm32-unknown-unknown`).
- `blood-worker/build-ci.sh` — native x86-64-v3 wrapper; accepts `BLOOD_SRC`
  like `blood/build-ci.sh`, defaults `BLOOD_CC=/usr/bin/clang-23` and
  `BLOOD_WASM_LD=/usr/bin/wasm-ld-23`.
- `src/blood-worker/shim.ts` — minimal Cloudflare Worker platform I/O shim.
- `src/blood-worker/worker.wasm` — committed build artifact.
- `src/blood-worker/wasm.d.ts` — TypeScript declaration for `*.wasm` imports.

## Toolchain

Pinned to **Blood v0.0.19** with its sealed std-store and **LLVM 23**
(`clang-23`, `wasm-ld-23`), same as `blood/README.md` and `blood-ui/README.md`.
The compiler binary needs an x86-64-v3 CPU; older hosts run it under QEMU (see
below). Do not set `BLOOD_STD_STORE=0`: the package uses `std` from the
compiler's std-store.

## Build

Native x86-64-v3 host / CI:

```sh
BLOOD_SRC=/tmp/blood-src-v0.0.19 bash blood-worker/build-ci.sh
# or: bun run build:blood-worker
```

Underlying commands (`blood-worker/build.sh`):

```sh
cd blood-worker
blood --db "$TMP_DB" load .
blood --db "$TMP_DB" build blood_worker --emit cdylib --target wasm32-unknown-unknown \
  -o ../src/blood-worker/worker.wasm
```

QEMU workaround used on this machine (matches `blood/README.md`):

```sh
docker run --rm \
  -v /home/martin/.blood:/blood:ro \
  -v /tmp/opencode/blood-src:/blood-src \
  -v /home/martin/Projects/worktrees/martin-site/blood-minimal-site:/work \
  blood-runner-llvm23 bash -lc '
set -e
ulimit -c 0
printf "%s\n" "#!/bin/sh" "exec qemu-x86_64-static -cpu Haswell,-hle,-rtm /blood/toolchains/v0.0.19/blood \"\$@\"" > /usr/local/bin/blood
chmod +x /usr/local/bin/blood
cd /work
BLOOD=/usr/local/bin/blood BLOOD_SRC=/blood-src bash blood-worker/build-ci.sh
'
docker run --rm \
  -v /home/martin/Projects/worktrees/martin-site/blood-minimal-site:/work \
  blood-runner-llvm23 chown -R 1000:1000 /work/src/blood-worker
```

## Check, lint and test

```sh
cd blood-worker
blood --db "$TMP_DB" load .
blood --db "$TMP_DB" check .
blood --db "$TMP_DB" lint .
blood --db "$TMP_DB" test .
```

On a host without x86-64-v3 (AVX2), set `BLOOD_CPU=generic` for native test
compilation so the test binary runs on the host CPU.

## Wasm ABI

No imports (`caps: []`). Runtime exports include `memory`, `__wasm_call_ctors`,
`blood_alloc`, `blood_free` and `__blood_last_trap_ptr`.

`worker_plan` (Blood signature
`(method: [u8], path: [u8], range_present: u32, range: [u8], asset_ok: u32, asset_size: u64, mut out: [u8]) -> u32`):

In JavaScript the export takes flat numeric arguments:

```text
worker_plan(
  methodPtr, methodLen,
  pathPtr, pathLen,
  rangePresent,          // 1 if the Range header was present, else 0
  rangePtr, rangeLen,
  assetOk,               // 0 before fetching the asset, 1 with its byte length
  assetSize,             // BigInt (wasm i64)
  outPtr, outLen
) -> bytesWritten (u32; 0 on output overflow)
```

Input slices cross as `(ptr, len)` UTF-8 bytes in wasm memory; the shim
allocates via `blood_alloc`/`blood_free` and frees every slice after each call.
`out` is a caller-provided `(ptr, capacity)` slice.

## Plan binary format

Little-endian. Every successful plan is at least 32 bytes:

| Offset | Size | Field               | Meaning                                                                                                        |
| -----: | ---: | ------------------- | -------------------------------------------------------------------------------------------------------------- |
|      0 |    1 | `kind`              | `0` delegate, `1` need_asset, `2` full 200, `3` partial 206, `4` unsatisfiable 416, `5` method not allowed 405 |
|      1 |    1 | `send_body`         | `1` if the shim should send a body (`GET` 200/206 and 405), `0` for HEAD/416/delegate/need_asset               |
|      2 |    2 | `status`            | HTTP status (`u16` LE): 200, 206, 416 or 405; `0` for delegate/need_asset                                      |
|      4 |    8 | `start`             | Partial range start (`u64` LE); `0` otherwise                                                                  |
|     12 |    8 | `end`               | Partial range inclusive end (`u64` LE); `0` otherwise                                                          |
|     20 |    8 | `content_length`    | Full = asset size, partial = `end - start + 1`, 416/405 = `0`                                                  |
|     28 |    4 | `content_range_len` | Length of the UTF-8 content-range bytes that follow (`u32` LE)                                                 |
|     32 |  var | `content_range`     | `bytes start-end/size` for 206, `bytes */size` for 416, empty otherwise                                        |

Decision rules:

- Path other than `/og-video.mp4` → `kind=0` delegate (method is ignored).
- Non-`GET`/`HEAD` on `/og-video.mp4` → `kind=5`, status 405, `send_body=1`
  (shim returns `Method Not Allowed` with `allow: GET, HEAD`).
- `GET`/`HEAD` with `asset_ok=0` → `kind=1` need_asset (shim fetches a fresh
  GET of the asset URL, preserving the query, without the client Range/method).
- Missing, malformed, multi-range or `bytes=-` headers are ignored: full 200
  with `content_length = asset_size`; `send_body` is `1` for GET, `0` for HEAD.
- Valid closed/open-ended/suffix ranges (`bytes=start-end`, `bytes=start-`,
  `bytes=-suffix`, case-insensitive `bytes=`, surrounding whitespace trimmed):
  clamp end to `size-1`; suffix larger than the file clamps to the whole file;
  suffix `0`, size `0`, `start >= size` or `start > end` → 416; otherwise 206
  with `send_body` `1` for GET, `0` for HEAD.
- Decimal parsing saturates at `u64::MAX` on overflow (no panics) to
  approximate JS `Number` behavior.

The shim copies asset headers, ensures `content-type` (default `video/mp4`),
sets `accept-ranges: bytes`, deletes `content-encoding`, sets `content-range`
when non-empty and `content-length` from the plan.

## Artifact size

`src/blood-worker/worker.wasm` (Blood v0.0.19, release `cdylib`):

| Artifact                       |                  Raw |            Gzip -9 |
| ------------------------------ | -------------------: | -----------------: |
| `src/blood-worker/worker.wasm` | 23,803 B (~23.2 KiB) | 9,941 B (~9.7 KiB) |

SHA-256 of the committed `src/blood-worker/worker.wasm`:
`e852f12d389fea7d5bb03c759ed50e58ab187ee1e3997afa34c63577db6ffe86`.

Rebuilds are not guaranteed byte-for-byte reproducible; commit the regenerated
`worker.wasm` with any source change.
