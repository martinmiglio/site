# Blood capsules background (spike)

Experimental WebAssembly renderer for the home-page capsule background. The
minimal static site is Blood-driven:

- Default site: the static pages render the Blood surface; there is no CSS
  capsules fallback and `VITE_BLOOD_BG` does not gate the build.
- The Blood surface still uses DOM/CSS for all page text, SEO, the wash
  gradients and the right-edge mask; only the capsule columns are rendered by
  the canvas. The root wrapper stays `pointer-events: none`, `aria-hidden`, and
  fixed `inset-0`, so it adds no layout shift and does not intercept input.
  On mobile detail routes the Blood surface is hidden by CSS.
- The Blood UI runtime wasm lives at `public/blood-ui/ui.wasm`; the build-only
  markup renderer lives at `blood-ui/markup.wasm` (not served). See
  [`blood-ui/README.md`](../blood-ui/README.md).
- The Cloudflare Worker's `/og-video.mp4` routing and Range planner live in the
  Blood worker wasm at `src/blood-worker/worker.wasm`; see
  [`blood-worker/README.md`](../blood-worker/README.md).

## Committed artifacts

`public/blood/`, `public/blood-ui/ui.wasm` and `blood-ui/markup.wasm` are
**committed** (generated files, like `public/opengraph.png`). That lets the ARM
deploy/preview workflows serve `/blood/*` and `/blood-ui/*` without installing
the Blood toolchain; `blood-ui/markup.wasm` stays outside `public/` and is
never deployed. `blood/.stage/` is local build scratch and is gitignored (and
excluded from oxfmt/oxlint). Rebuilds are not guaranteed byte-for-byte
reproducible (Blood v0.0.19 release notes); commit the regenerated files if a
source change affects them.

Current outputs (`public/blood/`, 849,362 bytes total, ~0.81 MiB), measured
with `gzip -9 -c`:

| File           |                  Raw |              Gzip -9 |
| -------------- | -------------------: | -------------------: |
| `surface.wasm` | 736,488 B (~719 KiB) | 262,424 B (~256 KiB) |
| `ui.wgsl`      |   34,210 B (~33 KiB) |   10,144 B (~10 KiB) |
| `render.js`    |   42,721 B (~42 KiB) |   10,197 B (~10 KiB) |
| `window.js`    |   13,566 B (~13 KiB) |     4,116 B (~4 KiB) |
| `editor.js`    |     7,425 B (~7 KiB) |     2,391 B (~2 KiB) |
| `host.js`      |     9,573 B (~9 KiB) |     2,988 B (~3 KiB) |
| `abi.js`       |     4,138 B (~4 KiB) |   1,602 B (~1.6 KiB) |
| `trap.js`      |   1,241 B (~1.2 KiB) |     582 B (~0.6 KiB) |

Total: ~849 KB raw, ~294 KB gzip across the eight files. `editor.js` and
`ui.wgsl` are not fetched by this host on Canvas2D; `ui.wgsl` is used on
WebGPU. The background host fetches `host.js`, `window.js`, `render.js`,
`abi.js`, `trap.js`, and `surface.wasm` (~808 KB raw / ~281 KB gzip).

SHA-256 of the committed `public/blood/surface.wasm` (measured 2026-12-22 with
`sha256sum public/blood/surface.wasm`, or `shasum -a 256
public/blood/surface.wasm` on macOS; built with Blood v0.0.19 and LLVM 23):

`d1b8441d48ace8b1aab2b6e3d45ce43d62b7e9a61ee8a8e2727be05a0e7ce488`

## Drift guard and checksums

Wasm builds are not byte-reproducible, so the repository tracks source and
deterministic-asset manifests instead of comparing wasm bytes:

- `blood/artifacts.sha256` — SHA-256 of the deterministic copied background
  files (`public/blood/{abi,editor,host,render,trap,window}.js` and
  `public/blood/ui.wgsl`), written by `blood/build.sh`.
- `blood/source.sha256`, `blood-ui/source.sha256`, `blood-worker/source.sha256`
  — per-file SHA-256 of each Blood package's sources, `package.blood` and
  `.blood-version`, written by the matching `build.sh` after a successful build.
  `blood-ui/source.sha256` covers both `blood-ui/runtime` and `blood-ui/markup`.
- `blood/manifest.sh` — writes or checks those manifests with `--write` /
  `--check`.

`bun run blood:check` (run by `bun run build`) verifies:

- `public/blood/*`, `public/blood-ui/ui.wasm`, `blood-ui/markup.wasm` and
  `src/blood-worker/worker.wasm` exist, are non-empty, and pass
  `WebAssembly.validate`.
- The wasm ABI: `ui.wasm` imports exactly the ten `env.dom_*` host functions
  and exports only the runtime entry points (no render exports);
  `markup.wasm` has no imports and exports `render_document`/`render_sitemap`
  (no runtime exports); `worker.wasm` has no imports and exports `worker_plan`;
  `surface.wasm` has no imports and exports the surface entry points.
- `public/blood/host.js` is byte-identical to `blood/host.js`.
- Every manifest above matches the current files on disk.

When Blood source changes, rebuild the affected package (which refreshes its
manifest) and commit the regenerated wasm artifacts and manifests together. CI
rebuilds fresh artifacts, tests them, and fails if the committed manifests or
deterministic background files differ from the fresh build.

Cloudflare `_headers` in `alchemy.run.ts` sets explicit
`Content-Type: application/wasm` for `/blood/*.wasm` and `/blood-ui/*.wasm`,
`text/javascript; charset=utf-8` for `/blood/*.js`, and
`Cache-Control: public, max-age=0, must-revalidate` for `/blood/*` and
`/blood-ui/*`: the files are unhashed and ABI-coupled (`host.js` ↔ runtime
modules ↔ `surface.wasm`, and the Blood UI runtime ↔ `ui.wasm`), so browsers
must revalidate with ETag instead of holding an old cached JS file against a
new wasm after a deploy. The same config sends baseline security headers and a
CSP on `/*` (`default-src 'self'`, `script-src 'self'
https://analytics.martinmiglio.dev 'wasm-unsafe-eval'`, `connect-src 'self'
https://analytics.martinmiglio.dev`, `style-src 'self'`, `img-src 'self' data:`,
`font-src 'self'`, `frame-ancestors 'none'`, `base-uri 'none'`,
`object-src 'none'`). The inline JSON-LD block is a non-executable
`application/ld+json` data block, not a `script-src` script.

## Pinned toolchain

The spike is pinned to **Blood v0.0.19** and **LLVM 23**:

- **Single version pin:** `.blood-version` (`0.0.19`) is read by
  `blood/build-ci.sh`, `blood-ui/build-ci.sh`, `blood-worker/build-ci.sh`, the
  generated `workspace.blood`, and the CI cache/install steps. Each build-ci
  helper checks `blood --version` against the pin.
  `blood-ui/runtime/package.blood`, `blood-ui/markup/package.blood` and
  `blood-worker/package.blood` also carry `toolchain: "0.0.19"`.
- **Blood v0.0.19** compiler (`anomalyco/blood` release, Linux x86-64), installed
  under `~/.blood` with `tools/install/install.sh --version 0.0.19` from the
  `v0.0.19` tag. Its prebuilt Linux x86-64 binary requires an **x86-64-v3**
  CPU (AVX2, BMI2, FMA, F16C, MOVBE, etc.; Haswell / AMD Zen or newer).
- **Matching Blood source checkout** at tag `v0.0.19`, passed as `BLOOD_SRC`.
  `blood/build.sh` copies `std`, `pkg/verify`, `pkg/abi`, `pkg/ui` and the
  browser JS runtime/shaders from this checkout; the compiler alone is not
  enough.
- **LLVM 23**:
  - `clang-23` (set `BLOOD_CC=/usr/bin/clang-23`)
  - `lld-23`, which provides `wasm-ld-23` (set `BLOOD_WASM_LD=/usr/bin/wasm-ld-23`)
  - `libclang-rt-23-dev`
  - `rsync` (used by `blood/build.sh`)
- **`wasm-ld` is required** for the `wasm32-unknown-unknown` target. On Ubuntu
  24.04 install LLVM 23 from apt.llvm.org (`noble` repo):

  ```sh
  curl -fsSL https://apt.llvm.org/llvm-snapshot.gpg.key |
    sudo gpg --dearmor --yes -o /usr/share/keyrings/apt-llvm.gpg
  echo "deb [signed-by=/usr/share/keyrings/apt-llvm.gpg] https://apt.llvm.org/noble/ llvm-toolchain-noble-23 main" |
    sudo tee /etc/apt/sources.list.d/apt-llvm-23.list >/dev/null
  sudo apt-get update
  sudo apt-get install -y --no-install-recommends clang-23 lld-23 libclang-rt-23-dev rsync
  ```

  On Debian 13 use `https://apt.llvm.org/trixie/ llvm-toolchain-trixie-23 main`.

- **CPU:** run the prebuilt compiler natively only on an x86-64-v3 CPU. Older
  CPUs need the QEMU workaround below.

## Build

Native x86-64-v3 host (also what CI runs on `ubuntu-24.04`):

```sh
# One-time: install Blood v0.0.19 (see above for LLVM 23)
curl -fsSL https://raw.githubusercontent.com/anomalyco/blood/v0.0.19/tools/install/install.sh \
  -o /tmp/install-blood.sh
sh /tmp/install-blood.sh --version 0.0.19 --root "$HOME/.blood"

# Clone the matching source once (build-ci.sh does this if BLOOD_SRC is unset)
git clone --depth 1 --branch v0.0.19 https://github.com/anomalyco/blood.git /tmp/blood-src-v0.0.19

# Build into public/blood/
BLOOD_SRC=/tmp/blood-src-v0.0.19 bun run build:blood
```

`bun run build:blood` runs `blood/build-ci.sh`, which reads `.blood-version`,
verifies the compiler version, defaults to `BLOOD=$HOME/.blood/bin/blood`,
`BLOOD_CC=/usr/bin/clang-23`, `BLOOD_WASM_LD=/usr/bin/wasm-ld-23`, and calls
`blood/build.sh`. The underlying command is:

```sh
BLOOD=$HOME/.blood/bin/blood \
BLOOD_SRC=/tmp/blood-src-v0.0.19 \
BLOOD_CC=/usr/bin/clang-23 \
BLOOD_WASM_LD=/usr/bin/wasm-ld-23 \
bash blood/build.sh
```

`blood/build.sh` sets `BLOOD_STD_STORE=0`, stages packages in
`blood/.stage/` (ignored), cleans `blood/.stage/pkg/preview` before copying,
writes the pinned `toolchain` into the generated `workspace.blood`, reloads the
staged workspace every build, runs `blood check preview` and
`blood lint preview`, builds `surface.wasm`, copies the deterministic assets,
and updates the checksum manifests. The Blood background package is
`caps: []` (std only).

The native Blood tests can also be run with the runtime memory switches
`BLOOD_RT_SCRUB=1` (fills freed memory and checks it on reuse; CI uses this) or
`BLOOD_RT_GUARD=1` (guard pages, optional local check).

### Old CPU / QEMU workaround

If the host CPU lacks x86-64-v3, emulate it with QEMU user mode. The local
spike image `blood-runner-llvm23` is Debian 13 with `clang-23`, `wasm-ld-23`,
`libclang-rt-23-dev`, `qemu-user-static` and `rsync`. Run from the repository
root:

```sh
docker run --rm \
  -v "$HOME/.blood:/blood:ro" \
  -v /tmp/opencode/blood-src:/blood-src \
  -v "$PWD":/work \
  blood-runner-llvm23 bash -lc '
set -e
ulimit -c 0
printf "%s\n" "#!/bin/sh" "exec qemu-x86_64-static -cpu Haswell,-hle,-rtm /blood/toolchains/v0.0.19/blood \"\$@\"" > /usr/local/bin/blood
chmod +x /usr/local/bin/blood
cd /work
BLOOD=/usr/local/bin/blood BLOOD_CC=/usr/bin/clang-23 BLOOD_WASM_LD=/usr/bin/wasm-ld-23 BLOOD_SRC=/blood-src bash blood/build.sh
'
docker run --rm \
  -v "$PWD":/work \
  blood-runner-llvm23 chown -R "$(id -u):$(id -g)" /work/public/blood /work/blood/.stage
```

CI does not use QEMU: the Blood job runs on `ubuntu-24.04` (x86-64-v3) and
checks CPU flags before using the native compiler. If GitHub changes its
runner CPU, the job fails with a clear x86-64-v3 error; use the QEMU wrapper
there if that happens.

## Build/CI integration

- `bun run build` runs `bun run blood:check` first. It verifies the artifacts,
  ABI imports/exports, `host.js` sync, and source/artifact checksum manifests,
  failing with a pointer to the READMEs if not.
- `vite.config.ts` runs `resumePdfPlugin()`, `staticMarkdownPlugin()`,
  `bloodSitePlugin()`, and `tailwindcss()`. `bloodSitePlugin()` renders `/`,
  `/about`, `/cv`, `/404.html`, and `sitemap.xml` into `dist/client` using the
  hashed JS/CSS asset URLs from Vite's manifest, and serves the same pages in
  dev.
- `.github/workflows/check.yml`:
  - `check` (ARM): site checks (format, lint, typecheck, test, `blood:check`,
    build) plus an advisory `bun audit` step.
  - `changes` (ARM): computes changed paths; the Blood job runs only when
    `blood/**`, `blood-ui/**`, `blood-worker/**`, `src/blood-worker/**`,
    `src/worker.ts`, `src/worker.test.ts`, `public/blood/**`,
    `public/blood-ui/**`, `alchemy.run.ts`, `.blood-version`,
    `.github/workflows/check.yml`, or `package.json` changed (or all files on a
    push without a prior commit).
  - `blood` (x86-64, `ubuntu-24.04`, `timeout-minutes: 45`): gated on
    `changes`, installs LLVM 23, reads `.blood-version`, caches/installs the
    pinned Blood toolchain (and verifies `blood --version`), clones the pinned
    source, runs `blood/build-ci.sh`, `blood-ui/build-ci.sh` (runtime + markup)
    and `blood-worker/build-ci.sh` natively, runs Blood
    `load`/`check`/`lint`/`test --engine native` (with `BLOOD_RT_SCRUB=1` for
    runtime/markup/worker), runs `blood-ui/check-compile-fail.sh` for template
    derive diagnostics, runs `bun install --frozen-lockfile`, `bun run test` and
    `bun run build` against the fresh artifacts, fails if committed manifests
    or deterministic background assets differ from the fresh build, and
    validates the wasm artifacts with `WebAssembly.validate`. The staged
    `blood` preview package is checked/linted by `blood/build.sh`. Unrelated PRs
    skip it, while Blood changes still get a blocking build/test check.
- `.github/workflows/deploy.yml` and `deploy-preview.yml` run format/lint,
  typecheck and tests before deploying, then smoke-test the live URL (pages,
  `/404`/`/nope`, wasm content types/cache headers, `/blood/host.js`, security
  headers/CSP, and `/og-video.mp4` GET/HEAD/Range 206/416/405 plus `?v1`
  Range). Preview smoke also checks `X-Robots-Tag: noindex`; production checks
  it is absent.
- No secrets are needed for the Blood job.

## Known gaps

This is a spike, not pixel-perfect parity with the reference CSS capsules.
Known gaps:

- Inset shadows use edge gradient strips; curved capsule shoulders are still a
  soft approximation (no seams, residual local differences).
- Outer shadows use 14 midpoint-CDF capsule layers; tail/banding residual is
  ~1-2 RGB.
- WebGPU mixes gradients in linear space; body stops are subdivided 4x in sRGB
  to compensate, but WebGPU could not be runtime-tested here (no adapter).
- The view emits ~640 quads/frame (392 outer fills, 136 clipped body
  gradients, 112 inset strips). Headless software Canvas2D measured ~95 ms/frame
  vs ~30-38 ms CSS; GPU-backed Canvas2D/WebGPU should be much faster, but
  low-end machines are unverified.

DOM text, SEO, the wash gradients, and the right-edge mask stay in DOM/CSS
regardless.
