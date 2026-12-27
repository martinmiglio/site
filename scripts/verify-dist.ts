#!/usr/bin/env bun
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getSiteUrl } from '../src/lib/site'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const DIST = resolve(ROOT, 'dist/client')
const BUILD_DIR = resolve(ROOT, '.build')
const SITE_URL = getSiteUrl()

const failures: string[] = []

function check(condition: unknown, message: string): asserts condition {
  if (!condition) failures.push(message)
}

function distPath(relPath: string): string {
  return resolve(DIST, relPath.replace(/^\/+/, ''))
}

function exists(relPath: string): boolean {
  const full = distPath(relPath)
  return existsSync(full) && statSync(full).isFile()
}

function read(relPath: string): string {
  return readFileSync(distPath(relPath), 'utf8')
}

function decodeEntities(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}

function tags(html: string, name: string): string[] {
  return html.match(new RegExp(`<${name}\\b[^>]*>`, 'g')) ?? []
}

function attr(tag: string, name: string): string | undefined {
  const match = tag.match(new RegExp(`\\s${name}="([^"]*)"`))
  return match ? decodeEntities(match[1]) : undefined
}

function metaContent(
  html: string,
  key: string,
  kind: 'name' | 'property' = 'name'
): string | undefined {
  const tag = tags(html, 'meta').find((candidate) => attr(candidate, kind) === key)
  return tag ? attr(tag, 'content') : undefined
}

function linkHref(html: string, rel: string): string | undefined {
  const tag = tags(html, 'link').find((candidate) => attr(candidate, 'rel') === rel)
  return tag ? attr(tag, 'href') : undefined
}

function walk(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full))
    else out.push(full)
  }
  return out
}

const REQUIRED_FILES = [
  'index.html',
  'about/index.html',
  'cv/index.html',
  '404.html',
  'sitemap.xml',
  'robots.txt',
  'index.md',
  'about.md',
  'cv.md',
  'llms.txt',
  'llms-full.txt',
  'resume.pdf',
  'og-video.mp4',
  'favicon.ico',
  'icon.svg',
  'opengraph.png'
]

for (const file of REQUIRED_FILES) {
  check(exists(file), `missing dist/client/${file}`)
}

const assetsDir = resolve(DIST, 'assets')
const assets = existsSync(assetsDir) ? readdirSync(assetsDir) : []
const cssFiles = assets.filter((file) => /^styles\.[A-Za-z0-9_-]+\.css$/.test(file))
const jsFiles = assets.filter((file) => /^client\.[A-Za-z0-9_-]+\.js$/.test(file))
check(
  cssFiles.length === 1,
  `expected one hashed stylesheet in assets/, got ${cssFiles.join(', ')}`
)
check(
  jsFiles.length === 1,
  `expected one hashed client script in assets/, got ${jsFiles.join(', ')}`
)

const cssHref = cssFiles[0] ? `/assets/${cssFiles[0]}` : undefined
const jsSrc = jsFiles[0] ? `/assets/${jsFiles[0]}` : undefined

if (cssHref && jsSrc) {
  const css = read(cssHref)
  check(css.length > 0, 'compiled stylesheet is empty')
  for (const needle of ['.capsules', '.bg-theme-50', '.animate-slide-in-1']) {
    check(css.includes(needle), `compiled stylesheet is missing ${needle}`)
  }
  check(css.includes('.md\\:z-20'), 'compiled stylesheet is missing md:z-20')
  const js = read(jsSrc)
  check(js.length > 0, 'compiled client script is empty')
}

const PAGES = [
  { path: '/', file: 'index.html' },
  { path: '/about', file: 'about/index.html' },
  { path: '/cv', file: 'cv/index.html' }
] as const

for (const page of PAGES) {
  if (!exists(page.file)) continue
  const html = read(page.file)
  const url = `${SITE_URL}${page.path}`
  const label = page.path

  check(Boolean(html.match(/<title>[^<]+<\/title>/)), `${label}: missing title`)
  check(Boolean(metaContent(html, 'description')), `${label}: missing description`)
  check(metaContent(html, 'og:title', 'property'), `${label}: missing og:title`)
  check(metaContent(html, 'og:description', 'property'), `${label}: missing og:description`)
  check(metaContent(html, 'og:url', 'property') === url, `${label}: og:url is not ${url}`)
  check(metaContent(html, 'twitter:title'), `${label}: missing twitter:title`)
  check(metaContent(html, 'twitter:description'), `${label}: missing twitter:description`)
  check(linkHref(html, 'canonical') === url, `${label}: canonical is not ${url}`)
  check(metaContent(html, 'robots') === undefined, `${label}: unexpected robots meta`)
  check(html.includes('analytics.martinmiglio.dev/script.js'), `${label}: missing analytics`)
  check(html.includes('analytics.martinmiglio.dev/recorder.js'), `${label}: missing recorder`)
  if (cssHref)
    check(linkHref(html, 'stylesheet') === cssHref, `${label}: stylesheet is not ${cssHref}`)
  if (jsSrc) {
    const script = tags(html, 'script').find((tag) => attr(tag, 'type') === 'module')
    check(
      script !== undefined && attr(script, 'src') === jsSrc,
      `${label}: client script is not ${jsSrc}`
    )
  }
}

if (exists('index.html')) {
  const html = read('index.html')
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)
  check(match !== null, 'home: missing JSON-LD')
  if (match) {
    try {
      const data = JSON.parse(match[1]) as Record<string, unknown>
      check(data['@type'] === 'VideoObject', 'home: JSON-LD is not a VideoObject')
      check(data.url === `${SITE_URL}/`, 'home: JSON-LD url mismatch')
      check(data.contentUrl === `${SITE_URL}/og-video.mp4?v1`, 'home: JSON-LD contentUrl mismatch')
    } catch {
      failures.push('home: JSON-LD is not valid JSON')
    }
  }
}

for (const file of ['about/index.html', 'cv/index.html', '404.html']) {
  if (!exists(file)) continue
  const html = read(file)
  check(!html.includes('application/ld+json'), `${file}: unexpected JSON-LD`)
}

if (exists('404.html')) {
  const html = read('404.html')
  check(html.includes('<title>Page Not Found | Martin Miglio</title>'), '404: title mismatch')
  check(metaContent(html, 'robots') === 'noindex', '404: missing robots noindex')
  check(linkHref(html, 'canonical') === undefined, '404: unexpected canonical')
  check(metaContent(html, 'og:url', 'property') === undefined, '404: unexpected og:url')
  check(!html.includes('analytics.martinmiglio.dev/script.js'), '404: unexpected analytics')
  check(!html.includes('analytics.martinmiglio.dev/recorder.js'), '404: unexpected recorder')
}

if (exists('sitemap.xml')) {
  const xml = read('sitemap.xml')
  const locs = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1])
  check(
    JSON.stringify(locs) ===
      JSON.stringify([`${SITE_URL}/`, `${SITE_URL}/about`, `${SITE_URL}/cv`]),
    `sitemap: unexpected locs ${JSON.stringify(locs)}`
  )
}

if (exists('robots.txt')) {
  const robots = read('robots.txt')
  check(robots.trim().length > 0, 'robots.txt is empty')
  check(robots.includes(`Sitemap: ${SITE_URL}/sitemap.xml`), 'robots.txt: missing sitemap URL')
}

check(!exists('_headers'), 'unexpected _headers in dist')

const manifestPath = resolve(BUILD_DIR, 'build-manifest.json')
check(existsSync(manifestPath), 'missing .build/build-manifest.json')
if (existsSync(manifestPath)) {
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as unknown
    check(typeof manifest === 'object' && manifest !== null, 'build manifest is not an object')
  } catch {
    failures.push('.build/build-manifest.json is not valid JSON')
  }
}

if (existsSync(DIST)) {
  for (const file of walk(DIST)) {
    const rel = relative(DIST, file)
    check(!rel.includes('.vite'), `unexpected Vite artifact in dist: ${rel}`)
    check(!rel.endsWith('.wasm'), `unexpected wasm artifact in dist: ${rel}`)
    check(!rel.endsWith('build-manifest.json'), `unexpected build manifest in dist: ${rel}`)
  }
}

for (const file of ['index.html', 'about/index.html', 'cv/index.html', '404.html']) {
  if (!exists(file)) continue
  const html = read(file)
  check(!html.includes('blood-dom'), `${file}: unexpected blood-dom runtime reference`)
  check(!html.includes('.wasm'), `${file}: unexpected wasm reference`)
}
if (jsSrc && exists(jsSrc)) {
  const js = read(jsSrc)
  check(!js.includes('blood-dom'), 'client script: unexpected blood-dom reference')
  check(!js.includes('.wasm'), 'client script: unexpected wasm reference')
}

function normalizeSnapshot(html: string): string {
  return html
    .replaceAll('https://example.test', SITE_URL)
    .replace(/\/assets\/styles\.[A-Za-z0-9_-]+\.css/g, '/assets/styles.HASH.css')
    .replace(/\/assets\/client\.[A-Za-z0-9_-]+\.js/g, '/assets/client.HASH.js')
}

const GOLDENS = [
  ['/', 'index.html', 'home.html'],
  ['/about', 'about/index.html', 'about.html'],
  ['/cv', 'cv/index.html', 'cv.html'],
  ['/404.html', '404.html', '404.html']
] as const

for (const [route, distFile, goldenFile] of GOLDENS) {
  if (!exists(distFile)) continue
  const goldenPath = resolve(ROOT, 'src/blood-site/golden', goldenFile)
  if (!existsSync(goldenPath)) {
    failures.push(`missing golden fixture src/blood-site/golden/${goldenFile}`)
    continue
  }
  const expected = normalizeSnapshot(readFileSync(goldenPath, 'utf8'))
  const actual = normalizeSnapshot(read(distFile))
  if (expected !== actual) {
    let at = 0
    while (at < expected.length && at < actual.length && expected[at] === actual[at]) at += 1
    failures.push(
      `${route}: rendered HTML drifted from golden ${goldenFile} at byte ${at} (expected ${JSON.stringify(expected.slice(at, at + 60))}, got ${JSON.stringify(actual.slice(at, at + 60))})`
    )
  }
}

if (failures.length > 0) {
  for (const failure of failures) console.error(`[verify-dist] ${failure}`)
  process.exitCode = 1
} else {
  console.log('[verify-dist] dist/client matches the expected static site output')
}
