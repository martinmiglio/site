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

- `blood-worker/package.blood` — Blood package `blood_worker` (`caps: []`, std only,
  `toolchain: "0.0.19"`).
- `blood-worker/src/worker.blood` — Range parser, response planner and
  `worker_plan` export.
- `blood-worker/src/worker_tests.blood` — parser/plan edge-case and zero-alloc
  budget tests.
- `blood-worker/build.sh` — loads the package into a temp store and builds
  `src/blood-worker/worker.wasm` (release `cdylib`, `wasm32-unknown-unknown`).
- `blood-worker/build-ci.sh` — native x86-64-v3 wrapper; validates `BLOOD_SRC`
  against v0.0.19 when set (not required: the package uses `std` from the
  compiler's sealed std-store), defaults `BLOOD_CC=/usr/bin/clang-23` and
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
bash blood-worker/build-ci.sh
# or: BLOOD_SRC=/tmp/blood-src-v0.0.19 bash blood-worker/build-ci.sh
# or: bun run build:blood-worker
```

`BLOOD_SRC` is optional; when supplied, `build-ci.sh` validates that it looks
like a v0.0.19 Blood source checkout.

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

No imports (`caps: []`). The module exports exactly:

- `memory` (memory)
- `__wasm_call_ctors` (function)
- `blood_alloc` (function)
- `blood_free` (function)
- `__blood_last_trap_ptr` (function)
- `worker_plan` (function)

`worker_plan` (Blood signature
`(method: [u8], path: [u8], range_present: u32, range: [u8], asset_ok: u32, asset_size: u64, mut out: [u8]) -> u32`):

In JavaScript the export takes flat numeric arguments:

```text
worker_plan(
  methodPtr, methodLen,
  pathPtr, pathLen,
  rangePresent,          // 1 if the Range header was present, else 0
  rangePtr, rangeLen,
  assetOk,               // 0/1 flag: 0 before fetching the asset, 1 after fetching it
  assetSize,             // BigInt (wasm i64): asset byte length when assetOk == 1, ignored at 0
  outPtr, outLen
) -> bytesWritten (u32; 0 on output overflow)
```

Input slices cross as `(ptr, len)` UTF-8 bytes in wasm memory; zero-length
slices may be passed as `(0, 0)`. The shim encodes the method, pathname and
optional Range header once per request, allocates the output buffer once,
reuses them for the initial and decision `worker_plan` calls, and frees
everything in a `finally` block. `out` is a caller-provided `(ptr, capacity)`
slice. `path` is the URL pathname only; the shim strips the query string before
calling the planner.

## Plan binary format

Little-endian. Every successful plan is at least 32 bytes:

| Offset | Size | Field               | Meaning                                                                                                             |
| -----: | ---: | ------------------- | ------------------------------------------------------------------------------------------------------------------- |
|      0 |    1 | `kind`              | `0` delegate, `1` need_asset, `2` full 200, `3` partial 206, `4` unsatisfiable 416, `5` method not allowed 405      |
|      1 |    1 | `send_body`         | `1` if the shim should send a body (`GET` 200/206 and the fixed 405 response), `0` for HEAD/416/delegate/need_asset |
|      2 |    2 | `status`            | HTTP status (`u16` LE): 200, 206, 416 or 405; `0` for delegate/need_asset                                           |
|      4 |    8 | `start`             | Partial range start (`u64` LE); `0` otherwise                                                                       |
|     12 |    8 | `end`               | Partial range inclusive end (`u64` LE); `0` otherwise                                                               |
|     20 |    8 | `content_length`    | Full = asset size, partial = `end - start + 1`, 416/405 = `0`                                                       |
|     28 |    4 | `content_range_len` | Length of the UTF-8 content-range bytes that follow (`u32` LE)                                                      |
|     32 |  var | `content_range`     | `bytes start-end/size` for 206, `bytes */size` for 416, empty otherwise                                             |

Decision rules:

- Path other than `/og-video.mp4` → `kind=0` delegate (method is ignored).
  Matching is exact byte equality against the URL pathname: the shim strips the
  query (`/og-video.mp4?v1` matches), while `/og-video.mp4/` does not.
- Non-`GET`/`HEAD` on `/og-video.mp4` → `kind=5`, status 405, `send_body=1`,
  `content_length=0`, `content_range=""`. The shim ignores the plan length
  fields for 405 and returns a fixed
  `new Response('Method Not Allowed', { status: 405, headers: { allow: 'GET, HEAD' } })`;
  the runtime supplies the fixed body's `content-type: text/plain;charset=UTF-8`
  and `content-length: 18`.
- `GET`/`HEAD` with `asset_ok=0` → `kind=1` need_asset (shim fetches a fresh
  GET of the asset URL, preserving the query, without the client Range/method).
- Missing, empty, malformed, multi-range or `bytes=-` headers are ignored: full
  200 with `content_length = asset_size`; `send_body` is `1` for GET, `0` for
  HEAD.
- Valid closed/open-ended/suffix ranges (`bytes=start-end`, `bytes=start-`,
  `bytes=-suffix`, case-insensitive `bytes=`, surrounding ASCII whitespace
  trimmed): clamp end to `size-1`; suffix larger than the file clamps to the
  whole file; suffix `0`, size `0`, `start >= size` or `start > end` → 416;
  otherwise 206 with `send_body` `1` for GET, `0` for HEAD.
- Whitespace trimming follows Blood's `std.text.trim` ASCII contract: space,
  tab, LF, FF and CR are trimmed; vertical tab and non-ASCII whitespace are
  intentionally not trimmed.
- Decimal parsing saturates at `u64::MAX` on overflow (no panics).

The shim copies asset headers, preserving `content-type`, `etag`,
`cache-control` and previews' `X-Robots-Tag`; defaults a missing or empty
`content-type` to `video/mp4`; sets `accept-ranges: bytes`; deletes
`content-encoding` and `transfer-encoding`; sets `content-range` when non-empty
and deletes any stale upstream `content-range` on full responses; and sets
`content-length` from the plan. It validates every decoded plan field
(including kind, status, range bounds and content-range text) and throws
`[blood-worker] malformed plan` errors on malformed output.

## Artifact size

`src/blood-worker/worker.wasm` (Blood v0.0.19, release `cdylib`):

| Artifact                       |                  Raw |            Gzip -9 |
| ------------------------------ | -------------------: | -----------------: |
| `src/blood-worker/worker.wasm` | 12,403 B (~12.1 KiB) | 5,136 B (~5.0 KiB) |

SHA-256 of the committed `src/blood-worker/worker.wasm`:
`38279b9cfcb8d90a49804b5bbf05cb1fc73f99a5c07f7ca60b339742ad72ec90`.

Rebuilds are not guaranteed byte-for-byte reproducible; commit the regenerated
`worker.wasm` with any source change.
