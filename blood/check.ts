// Pre-build guard for the Blood background, Blood UI runtime/markup and Blood worker
// wasm artifacts. The minimal static site is Blood-driven, so public/blood/*,
// public/blood-ui/ui.wasm, blood-ui/markup.wasm and src/blood-worker/worker.wasm
// are required on every build.
import { execFileSync } from 'node:child_process'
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

const DETERMINISTIC_BACKGROUND = [
  'public/blood/abi.js',
  'public/blood/editor.js',
  'public/blood/host.js',
  'public/blood/render.js',
  'public/blood/trap.js',
  'public/blood/ui.wgsl',
  'public/blood/window.js'
]

const MANIFESTS = [
  {
    label: 'deterministic background assets',
    manifest: 'blood/artifacts.sha256',
    inputs: DETERMINISTIC_BACKGROUND
  },
  {
    label: 'Blood background source',
    manifest: 'blood/source.sha256',
    inputs: ['.blood-version', 'blood/frame.blood', 'blood/package.blood', 'blood/view.blood']
  },
  {
    label: 'Blood UI source',
    manifest: 'blood-ui/source.sha256',
    inputs: [
      '.blood-version',
      'blood-ui/runtime/package.blood',
      'blood-ui/runtime/src',
      'blood-ui/markup/package.blood',
      'blood-ui/markup/src'
    ]
  },
  {
    label: 'Blood worker source',
    manifest: 'blood-worker/source.sha256',
    inputs: ['.blood-version', 'blood-worker/package.blood', 'blood-worker/src']
  }
] as const

const root = fileURLToPath(new URL('..', import.meta.url))
const dir = fileURLToPath(new URL('../public/blood', import.meta.url))
const uiDir = fileURLToPath(new URL('../public/blood-ui', import.meta.url))
const sourceHost = fileURLToPath(new URL('./host.js', import.meta.url))
const publicHost = join(dir, 'host.js')
const surfaceWasm = join(dir, 'surface.wasm')
const uiWasm = join(uiDir, 'ui.wasm')
const markupWasm = fileURLToPath(new URL('../blood-ui/markup.wasm', import.meta.url))
const workerWasm = fileURLToPath(new URL('../src/blood-worker/worker.wasm', import.meta.url))
const manifestScript = fileURLToPath(new URL('./manifest.sh', import.meta.url))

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
  const size = statSync(markupWasm).size
  if (size === 0) missing.push('blood-ui/markup.wasm')
  else total += size
} catch {
  missing.push('blood-ui/markup.wasm')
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
    '[blood] Build public/blood with `bun run build:blood`, public/blood-ui/ui.wasm and blood-ui/markup.wasm with `blood-ui/build-ci.sh` and src/blood-worker/worker.wasm with `blood-worker/build-ci.sh` (see blood/README.md, blood-ui/README.md and blood-worker/README.md).'
  )
  process.exit(1)
}

const versionPath = join(root, '.blood-version')
if (!existsSync(versionPath) || !/^\d+\.\d+\.\d+$/.test(readFileSync(versionPath, 'utf8').trim())) {
  console.error('[blood] .blood-version must contain a single X.Y.Z Blood toolchain version')
  process.exit(1)
}

const modules = new Map<string, WebAssembly.Module>()
for (const [label, path] of [
  ['public/blood/surface.wasm', surfaceWasm],
  ['public/blood-ui/ui.wasm', uiWasm],
  ['blood-ui/markup.wasm', markupWasm],
  ['src/blood-worker/worker.wasm', workerWasm]
] as const) {
  const bytes = readFileSync(path)
  if (!WebAssembly.validate(bytes)) {
    console.error(`[blood] ${label} is not a valid WebAssembly module`)
    process.exit(1)
  }
  modules.set(label, new WebAssembly.Module(bytes))
}

function checkAbi(
  label: string,
  options: {
    imports?: string[]
    requiredExports?: string[]
    forbiddenExports?: string[]
    requireDomImportsOnly?: boolean
  }
) {
  const module = modules.get(label)
  if (!module) return
  const imports = WebAssembly.Module.imports(module)
  const exports = new Set(WebAssembly.Module.exports(module).map((entry) => entry.name))
  const imported = imports.map((entry) => `${entry.module}.${entry.name}`).sort()

  if (options.imports && imported.join('\n') !== [...options.imports].sort().join('\n')) {
    console.error(
      `[blood] ${label} imports changed:\n  expected: ${options.imports.join(', ') || '(none)'}\n  got:      ${imported.join(', ') || '(none)'}`
    )
    process.exit(1)
  }
  if (
    options.requireDomImportsOnly &&
    imports.some((entry) => entry.module !== 'env' || !entry.name.startsWith('dom_'))
  ) {
    console.error(`[blood] ${label} has unexpected imports: ${imported.join(', ')}`)
    process.exit(1)
  }
  for (const name of options.requiredExports ?? []) {
    if (!exports.has(name)) {
      console.error(`[blood] ${label} is missing required export '${name}'`)
      process.exit(1)
    }
  }
  for (const name of options.forbiddenExports ?? []) {
    if (exports.has(name)) {
      console.error(`[blood] ${label} must not export '${name}'`)
      process.exit(1)
    }
  }
}

checkAbi('public/blood-ui/ui.wasm', {
  imports: [
    'env.dom_apply_route',
    'env.dom_contact',
    'env.dom_contact_hide',
    'env.dom_init',
    'env.dom_push_state',
    'env.dom_reduced_motion',
    'env.dom_reload',
    'env.dom_replace_state',
    'env.dom_route_leaving',
    'env.dom_schedule'
  ],
  requireDomImportsOnly: true,
  requiredExports: [
    'memory',
    'blood_alloc',
    'blood_free',
    'mount',
    'click',
    'contact_toggle',
    'key',
    'timer',
    'popstate',
    'unmount'
  ],
  forbiddenExports: ['render_document', 'render_sitemap']
})

checkAbi('blood-ui/markup.wasm', {
  imports: [],
  requiredExports: ['memory', 'blood_alloc', 'blood_free', 'render_document', 'render_sitemap'],
  forbiddenExports: ['mount', 'click', 'contact_toggle', 'key', 'timer', 'popstate', 'unmount']
})

checkAbi('src/blood-worker/worker.wasm', {
  imports: [],
  requiredExports: ['memory', 'blood_alloc', 'blood_free', 'worker_plan']
})

checkAbi('public/blood/surface.wasm', {
  imports: [],
  requiredExports: [
    'memory',
    'blood_alloc',
    'blood_free',
    'open_surface',
    'close_surface',
    'step_surface',
    'edit_surface',
    'read_surface_clips',
    'read_surface_controls',
    'read_surface_glyphs',
    'read_surface_icons',
    'read_surface_images',
    'read_surface_names',
    'read_surface_quads',
    'read_surface_runs',
    'read_surface_strokes',
    'read_surface_surfaces',
    'read_surface_text',
    'read_surface_tris'
  ]
})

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

for (const { label, manifest, inputs } of MANIFESTS) {
  if (!existsSync(join(root, manifest))) {
    console.error(`[blood] missing ${manifest}; rebuild the Blood artifacts to generate it`)
    process.exit(1)
  }
  try {
    execFileSync('bash', [manifestScript, '--check', manifest, ...inputs], {
      cwd: root,
      stdio: 'pipe'
    })
  } catch (error) {
    const stderr =
      error instanceof Error && 'stderr' in error && error.stderr
        ? String(error.stderr)
        : String(error)
    console.error(`[blood] ${label} manifest drift detected (${manifest}):`)
    if (stderr.trim().length > 0) console.error(stderr.trim())
    console.error(
      '[blood] Blood source and committed artifacts/manifests must change together; rebuild the affected Blood package(s) and commit the regenerated artifacts and manifests.'
    )
    process.exit(1)
  }
}

console.log(
  `[blood] public/blood + public/blood-ui + blood-ui/markup + src/blood-worker ready (${total} bytes; ABI + manifests verified)`
)
