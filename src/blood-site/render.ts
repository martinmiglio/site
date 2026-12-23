import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getSiteUrl, normalizeSiteUrl } from '../lib/site'
import { getSiteDataJson } from './site-data'

/**
 * Synchronous build-time adapter for the Blood markup renderer in
 * `public/blood-ui/ui.wasm`. All HTML, head/SEO, icons and sitemap markup are
 * owned by `blood-ui/src/ui.blood`; this module only marshals UTF-8 slices and
 * the site-data JSON across the wasm ABI.
 */

export const ROUTES = ['/', '/about', '/cv'] as const

const PAGE_PATHS = new Set(['/', '/about', '/cv', '/404'])

export interface RenderPageOptions {
  cssHref: string
  scriptSrc: string
  siteUrl?: string
}

type WasmExports = {
  memory: WebAssembly.Memory
  __wasm_call_ctors?: () => void
  blood_alloc: (size: number, align: number) => number
  blood_free: (ptr: number, size: number) => void
  render_document: (
    pathPtr: number,
    pathLen: number,
    cssPtr: number,
    cssLen: number,
    scriptPtr: number,
    scriptLen: number,
    sitePtr: number,
    siteLen: number,
    dataPtr: number,
    dataLen: number,
    outPtr: number,
    outLen: number
  ) => number
  render_sitemap: (sitePtr: number, siteLen: number, outPtr: number, outLen: number) => number
}

const INITIAL_OUT_BYTES = 512 * 1024
const MAX_OUT_BYTES = 8 * 1024 * 1024
const ALLOC_ALIGN = 16

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8')

function wasmPathCandidates(): string[] {
  const candidates = [resolve(process.cwd(), 'public/blood-ui/ui.wasm')]
  try {
    candidates.push(fileURLToPath(new URL('../../public/blood-ui/ui.wasm', import.meta.url)))
  } catch {
    // import.meta.url may not be a file URL when bundled; cwd covers the build.
  }
  return candidates
}

let wasmModule: WebAssembly.Module | null = null
let wasmExports: WasmExports | null = null

function stubDom(): number {
  return 0
}

function loadWasm(): WasmExports {
  if (wasmExports) return wasmExports

  if (!wasmModule) {
    const candidates = wasmPathCandidates()
    const wasmPath = candidates.find((candidate) => existsSync(candidate))
    if (!wasmPath) {
      throw new Error(`[blood-site] missing Blood markup wasm; looked in: ${candidates.join(', ')}`)
    }
    wasmModule = new WebAssembly.Module(readFileSync(wasmPath))
  }

  const instance = new WebAssembly.Instance(wasmModule, {
    env: {
      dom_init: stubDom,
      dom_contact: stubDom,
      dom_contact_hide: stubDom,
      dom_route_leaving: stubDom,
      dom_apply_route: stubDom,
      dom_push_state: stubDom,
      dom_replace_state: stubDom,
      dom_schedule: stubDom,
      dom_reduced_motion: stubDom,
      dom_reload: stubDom
    }
  })
  const exports = instance.exports as unknown as WasmExports
  exports.__wasm_call_ctors?.()
  wasmExports = exports
  return exports
}

type Slice = { ptr: number; len: number }

function allocSlice(wasm: WasmExports, text: string): Slice {
  const bytes = encoder.encode(text)
  if (bytes.length === 0) return { ptr: 0, len: 0 }

  const ptr = wasm.blood_alloc(bytes.length, ALLOC_ALIGN) >>> 0
  if (ptr === 0) throw new Error('[blood-site] blood_alloc failed')
  new Uint8Array(wasm.memory.buffer, ptr, bytes.length).set(bytes)
  return { ptr, len: bytes.length }
}

function freeSlice(wasm: WasmExports, slice: Slice): void {
  if (slice.ptr !== 0) wasm.blood_free(slice.ptr, slice.len)
}

/**
 * Runs a wasm render export that writes UTF-8 bytes into a caller-provided
 * output slice. Retries with a larger buffer when the export returns 0, which
 * the ABI also uses for genuine errors; known-route validation happens before
 * this call, so a 0 here means overflow or a renderer failure.
 */
function callRenderer(
  wasm: WasmExports,
  label: string,
  invoke: (outPtr: number, outLen: number) => number
): string {
  let outLen = INITIAL_OUT_BYTES

  while (outLen <= MAX_OUT_BYTES) {
    const outPtr = wasm.blood_alloc(outLen, ALLOC_ALIGN) >>> 0
    if (outPtr === 0) throw new Error(`[blood-site] blood_alloc failed for ${label}`)

    let written = 0
    try {
      written = invoke(outPtr, outLen) >>> 0
      if (written === 0) {
        outLen *= 2
        continue
      }
      if (written > outLen) {
        throw new Error(`[blood-site] Blood returned ${written} bytes for a ${outLen}-byte buffer`)
      }
      return decoder.decode(new Uint8Array(wasm.memory.buffer, outPtr, written))
    } finally {
      wasm.blood_free(outPtr, outLen)
    }
  }

  throw new Error(`[blood-site] Blood failed to render ${label}`)
}

export function renderPage(path: string, opts: RenderPageOptions): string {
  if (!PAGE_PATHS.has(path)) {
    throw new Error(`Unknown route: ${path}`)
  }

  const wasm = loadWasm()
  const siteUrl = normalizeSiteUrl(opts.siteUrl ?? getSiteUrl())
  const pathSlice = allocSlice(wasm, path)
  const cssSlice = allocSlice(wasm, opts.cssHref)
  const scriptSlice = allocSlice(wasm, opts.scriptSrc)
  const siteSlice = allocSlice(wasm, siteUrl)
  const dataSlice = allocSlice(wasm, getSiteDataJson())

  try {
    return callRenderer(wasm, path, (outPtr, outLen) =>
      wasm.render_document(
        pathSlice.ptr,
        pathSlice.len,
        cssSlice.ptr,
        cssSlice.len,
        scriptSlice.ptr,
        scriptSlice.len,
        siteSlice.ptr,
        siteSlice.len,
        dataSlice.ptr,
        dataSlice.len,
        outPtr,
        outLen
      )
    )
  } finally {
    freeSlice(wasm, dataSlice)
    freeSlice(wasm, siteSlice)
    freeSlice(wasm, scriptSlice)
    freeSlice(wasm, cssSlice)
    freeSlice(wasm, pathSlice)
  }
}

export function renderSitemap(siteUrl: string): string {
  const wasm = loadWasm()
  const origin = normalizeSiteUrl(siteUrl)
  const siteSlice = allocSlice(wasm, origin)

  try {
    return callRenderer(wasm, 'sitemap', (outPtr, outLen) =>
      wasm.render_sitemap(siteSlice.ptr, siteSlice.len, outPtr, outLen)
    )
  } finally {
    freeSlice(wasm, siteSlice)
  }
}
