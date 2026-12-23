// Pre-build guard for the Blood background spike.
// Runs on every `bun run build`; only requires artifacts when VITE_BLOOD_BG=1.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REQUIRED = [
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
const sourceHost = fileURLToPath(new URL('./host.js', import.meta.url))
const publicHost = join(dir, 'host.js')
const enabled = process.env.VITE_BLOOD_BG === '1'

if (enabled) {
  const missing: string[] = []
  let total = 0
  for (const name of REQUIRED) {
    try {
      const size = statSync(join(dir, name)).size
      if (size === 0) missing.push(name)
      else total += size
    } catch {
      missing.push(name)
    }
  }
  if (missing.length > 0) {
    console.error(
      `[blood] VITE_BLOOD_BG=1 requires public/blood artifacts; missing: ${missing.join(', ')}`
    )
    console.error('[blood] Build them with `bun run build:blood` (see blood/README.md).')
    process.exit(1)
  }
  const wasm = readFileSync(join(dir, 'surface.wasm'))
  if (wasm.subarray(0, 4).toString('hex') !== '0061736d') {
    console.error('[blood] public/blood/surface.wasm is not a WebAssembly module')
    process.exit(1)
  }
  console.log(`[blood] VITE_BLOOD_BG=1: public/blood ready (${total} bytes)`)
}

// `blood/host.js` is the source of truth and build.sh copies it verbatim into
// public/blood/, so catch a stale committed copy instead of silently serving
// an older host. Compare whenever both exist; require both when Blood is on.
if (enabled || (existsSync(sourceHost) && existsSync(publicHost))) {
  if (!existsSync(sourceHost) || !existsSync(publicHost)) {
    console.error('[blood] blood/host.js and public/blood/host.js must both exist')
    process.exit(1)
  }
  const sourceBytes = readFileSync(sourceHost)
  const publicBytes = readFileSync(publicHost)
  if (!sourceBytes.equals(publicBytes)) {
    console.error(
      '[blood] public/blood/host.js is out of sync with blood/host.js; copy it or run `bun run build:blood`.'
    )
    process.exit(1)
  }
}
