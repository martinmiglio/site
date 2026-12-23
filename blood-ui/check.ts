// Pre-build guard for the build-time Blood markup renderer.
// blood-ui/markup.wasm is committed and never served; this verifies the module
// is present, valid, has the expected import-free ABI, and matches its source
// manifest.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const wasmPath = fileURLToPath(new URL('./markup.wasm', import.meta.url))
const manifest = 'blood-ui/source.sha256'
const manifestScript = fileURLToPath(new URL('./manifest.sh', import.meta.url))

if (!existsSync(wasmPath) || statSync(wasmPath).size === 0) {
  console.error(
    '[blood] missing blood-ui/markup.wasm; build it with `bun run build:blood-ui` (see blood-ui/README.md).'
  )
  process.exit(1)
}

const bytes = readFileSync(wasmPath)
if (!WebAssembly.validate(bytes)) {
  console.error('[blood] blood-ui/markup.wasm is not a valid WebAssembly module')
  process.exit(1)
}

const module = new WebAssembly.Module(bytes)
const imports = WebAssembly.Module.imports(module).map((entry) => `${entry.module}.${entry.name}`)
if (imports.length > 0) {
  console.error(`[blood] blood-ui/markup.wasm must have no imports, got: ${imports.join(', ')}`)
  process.exit(1)
}
const exports = new Set(WebAssembly.Module.exports(module).map((entry) => entry.name))
for (const name of ['memory', 'blood_alloc', 'blood_free', 'render_document', 'render_sitemap']) {
  if (!exports.has(name)) {
    console.error(`[blood] blood-ui/markup.wasm is missing required export '${name}'`)
    process.exit(1)
  }
}
for (const name of ['mount', 'click', 'contact_toggle', 'key', 'timer', 'popstate', 'unmount']) {
  if (exports.has(name)) {
    console.error(`[blood] blood-ui/markup.wasm unexpectedly exports runtime function '${name}'`)
    process.exit(1)
  }
}

const versionPath = join(root, '.blood-version')
if (!existsSync(versionPath) || !/^\d+\.\d+\.\d+$/.test(readFileSync(versionPath, 'utf8').trim())) {
  console.error('[blood] .blood-version must contain a single X.Y.Z Blood toolchain version')
  process.exit(1)
}

if (!existsSync(join(root, manifest))) {
  console.error(`[blood] missing ${manifest}; rebuild with \`bun run build:blood-ui\``)
  process.exit(1)
}
try {
  execFileSync(
    'bash',
    [
      manifestScript,
      '--check',
      manifest,
      '.blood-version',
      'blood-ui/markup/package.blood',
      'blood-ui/markup/src'
    ],
    { cwd: root, stdio: 'pipe' }
  )
} catch (error) {
  const stderr =
    error instanceof Error && 'stderr' in error && error.stderr
      ? String(error.stderr)
      : String(error)
  console.error(`[blood] markup source manifest drift detected (${manifest}):`)
  if (stderr.trim().length > 0) console.error(stderr.trim())
  console.error(
    '[blood] Blood markup source and blood-ui/markup.wasm/source.sha256 must change together; rebuild with `bun run build:blood-ui`.'
  )
  process.exit(1)
}

console.log(
  `[blood] blood-ui/markup.wasm ready (${bytes.byteLength} bytes; ABI + manifest verified)`
)
