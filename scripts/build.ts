#!/usr/bin/env bun
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MARKDOWN_OUTPUTS } from '../src/lib/markdown/render'
import { exportResumeYaml } from '../resume/export'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const BUILD_DIR = resolve(ROOT, '.build')
const DIST_DIR = resolve(ROOT, 'dist/client')
const PUBLIC_DIR = resolve(ROOT, 'public')

const RENDERED_PDF = 'Martin_Miglio_CV.pdf'
const PUBLIC_PDF = 'resume.pdf'

const BUN =
  typeof (process.versions as Record<string, string | undefined>).bun === 'string'
    ? process.execPath
    : 'bun'

function log(step: string, message: string): void {
  console.log(`[build:${step}] ${message}`)
}

function run(step: string, command: string, args: string[], cwd = ROOT): void {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' })
  if (result.error) {
    throw new Error(`[build:${step}] failed to spawn ${command}: ${result.error.message}`)
  }
  if (result.status !== 0) {
    throw new Error(
      `[build:${step}] ${command} ${args.join(' ')} exited ${result.status ?? 'unknown'}`
    )
  }
}

function prepareMarkdown(): void {
  for (const [file, render] of Object.entries(MARKDOWN_OUTPUTS)) {
    const target = resolve(PUBLIC_DIR, file)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, render(), 'utf8')
  }
  log('prepare', `wrote ${Object.keys(MARKDOWN_OUTPUTS).length} markdown mirrors to public/`)
}

function prepareResume(): void {
  const resumeDir = resolve(ROOT, 'resume')
  const yamlPath = resolve(resumeDir, 'cv.yaml')
  const lockPath = resolve(resumeDir, 'uv.lock')
  const renderedPdf = resolve(resumeDir, 'output', RENDERED_PDF)
  const publicPdf = resolve(PUBLIC_DIR, PUBLIC_PDF)
  const cacheKey = resolve(resumeDir, '.pdf-cache-key')

  exportResumeYaml(yamlPath)
  const hash = createHash('sha256')
    .update(readFileSync(yamlPath))
    .update(readFileSync(lockPath))
    .digest('hex')

  const cached = existsSync(cacheKey) ? readFileSync(cacheKey, 'utf8').trim() : ''
  if (cached === hash && existsSync(publicPdf)) {
    log('prepare', `resume cache hit — public/${PUBLIC_PDF} up to date`)
    return
  }

  log('prepare', 'rendering resume PDF via rendercv…')
  const result = spawnSync(
    'uv',
    ['run', '--project', resumeDir, 'rendercv', 'render', 'cv.yaml', '-o', 'output'],
    { cwd: resumeDir, stdio: 'inherit' }
  )
  if (result.error || result.status !== 0) {
    const detail = result.error?.message ?? `exit ${result.status ?? 'n/a'}`
    throw new Error(
      `[build:prepare] rendercv failed (${detail}). Is uv installed and 'uv sync --project resume' run?`
    )
  }
  if (!existsSync(renderedPdf)) {
    throw new Error(`[build:prepare] rendercv succeeded but ${renderedPdf} is missing`)
  }

  mkdirSync(dirname(publicPdf), { recursive: true })
  copyFileSync(renderedPdf, publicPdf)
  writeFileSync(cacheKey, hash)
  log('prepare', `wrote public/${PUBLIC_PDF}`)
}

function prepare(): void {
  prepareMarkdown()
  prepareResume()
}

function tailwindCli(): string {
  const packagePath = resolve(ROOT, 'node_modules/@tailwindcss/cli/package.json')
  if (!existsSync(packagePath)) {
    throw new Error('[build:css] @tailwindcss/cli is not installed; run bun install')
  }
  const pkg = JSON.parse(readFileSync(packagePath, 'utf8')) as {
    bin?: string | Record<string, string>
  }
  const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.tailwindcss
  if (!bin) throw new Error('[build:css] cannot find @tailwindcss/cli bin entry')
  return resolve(dirname(packagePath), bin)
}

function css(): void {
  const input = resolve(ROOT, 'src/assets/index.css')
  const output = resolve(BUILD_DIR, 'index.css')
  run('css', BUN, [tailwindCli(), '-i', input, '-o', output, '--minify'])
  if (!existsSync(output) || readFileSync(output).byteLength === 0) {
    throw new Error('[build:css] Tailwind CLI produced no .build/index.css')
  }
  log('css', `wrote .build/index.css (${readFileSync(output).byteLength} bytes)`)
}

function client(): void {
  const entry = resolve(ROOT, 'src/blood-site/client.ts')
  const output = resolve(BUILD_DIR, 'client.js')
  run('client', BUN, [
    'build',
    entry,
    '--minify',
    '--outfile',
    output,
    '--target',
    'browser',
    '--format',
    'esm'
  ])
  if (!existsSync(output) || readFileSync(output).byteLength === 0) {
    throw new Error('[build:client] Bun produced no .build/client.js')
  }
  log('client', `wrote .build/client.js (${readFileSync(output).byteLength} bytes)`)
}

function blood(): void {
  rmSync(DIST_DIR, { recursive: true, force: true })
  const bloodBin = process.env.BLOOD?.trim() || 'blood'
  const binary = resolve(BUILD_DIR, 'site-build')
  run('blood', bloodBin, ['build', 'site.main', '-o', '.build/site-build'])
  run('blood', binary, ['dist/client'])
  if (!existsSync(resolve(DIST_DIR, 'index.html'))) {
    throw new Error('[build:blood] site build produced no dist/client/index.html')
  }
  log('blood', 'wrote dist/client')
}

const STEPS = { prepare, css, client, blood } as const
type Step = keyof typeof STEPS

function isStep(value: string): value is Step {
  return Object.hasOwn(STEPS, value)
}

function main(): void {
  mkdirSync(BUILD_DIR, { recursive: true })

  const args = process.argv.slice(2)
  for (const arg of args) {
    if (arg.startsWith('-') && !arg.startsWith('--skip-')) {
      throw new Error(`[build] unknown flag '${arg}'`)
    }
  }
  const skip = new Set(
    args.filter((arg) => arg.startsWith('--skip-')).map((arg) => arg.slice('--skip-'.length))
  )
  const named = args.filter((arg) => !arg.startsWith('-'))
  const steps: Step[] = named.length > 0 ? [] : ['prepare', 'css', 'client', 'blood']

  for (const name of named) {
    if (!isStep(name)) {
      throw new Error(`[build] unknown step '${name}' (expected prepare, css, client, blood)`)
    }
    steps.push(name)
  }
  for (const name of skip) {
    if (!isStep(name)) throw new Error(`[build] unknown --skip-${name}`)
  }

  for (const step of steps) {
    if (skip.has(step)) {
      log(step, 'skipped')
      continue
    }
    STEPS[step]()
  }
}

try {
  main()
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
}
