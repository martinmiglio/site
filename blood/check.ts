// Pre-build guard for the Blood background, Blood UI and Blood worker wasm artifacts.
// The minimal static site is Blood-driven, so public/blood/*,
// public/blood-ui/ui.wasm and src/blood-worker/worker.wasm are required on every build.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const BACKGROUND_REQUIRED = [
  'surface.wasm',
  'abi.js',
  'trap.js',
  'window.js',
  'render.js',
  'editor.js',
  'host.js',
  'ui.wgsl'
]

const dir = fileURLToPath(new URL('../public/blood', import.meta.url))
const uiDir = fileURLToPath(new URL('../public/blood-ui', import.meta.url))
const sourceHost = fileURLToPath(new URL('./host.js', import.meta.url))
const publicHost = join(dir, 'host.js')
const uiWasm = join(uiDir, 'ui.wasm')
const workerWasm = fileURLToPath(new URL('../src/blood-worker/worker.wasm', import.meta.url))

const missing: string[] = []
let total = 0

for (const name of BACKGROUND_REQUIRED) {
  try {
    const size = statSync(join(dir, name)).size
    if (size === 0) missing.push(`public/blood/${name}`)
    else total += size
  } catch {
    missing.push(`public/blood/${name}`)
  }
}

try {
  const size = statSync(uiWasm).size
  if (size === 0) missing.push('public/blood-ui/ui.wasm')
  else total += size
} catch {
  missing.push('public/blood-ui/ui.wasm')
}

try {
  const size = statSync(workerWasm).size
  if (size === 0) missing.push('src/blood-worker/worker.wasm')
  else total += size
} catch {
  missing.push('src/blood-worker/worker.wasm')
}

if (missing.length > 0) {
  console.error(`[blood] missing Blood artifacts: ${missing.join(', ')}`)
  console.error(
    '[blood] Build public/blood with `bun run build:blood`, public/blood-ui/ui.wasm with `blood-ui/build-ci.sh` and src/blood-worker/worker.wasm with `blood-worker/build-ci.sh` (see blood/README.md, blood-ui/README.md and blood-worker/README.md).'
  )
  process.exit(1)
}

for (const [label, path] of [
  ['public/blood/surface.wasm', join(dir, 'surface.wasm')],
  ['public/blood-ui/ui.wasm', uiWasm],
  ['src/blood-worker/worker.wasm', workerWasm]
] as const) {
  if (!WebAssembly.validate(readFileSync(path))) {
    console.error(`[blood] ${label} is not a valid WebAssembly module`)
    process.exit(1)
  }
}

// `blood/host.js` is the source of truth and build.sh copies it verbatim into
// public/blood/, so catch a stale committed copy instead of silently serving
// an older host.
if (!existsSync(sourceHost) || !existsSync(publicHost)) {
  console.error('[blood] blood/host.js and public/blood/host.js must both exist')
  process.exit(1)
}
if (!readFileSync(sourceHost).equals(readFileSync(publicHost))) {
  console.error(
    '[blood] public/blood/host.js is out of sync with blood/host.js; copy it or run `bun run build:blood`.'
  )
  process.exit(1)
}

console.log(`[blood] public/blood + public/blood-ui + src/blood-worker ready (${total} bytes)`)
