/**
 * Minimal Cloudflare Worker shim for the Blood-owned `/og-video.mp4` planner.
 *
 * All routing, method checks, Range parsing and status/header decisions live in
 * `blood-worker/src/worker.blood` (compiled to `worker.wasm`). This module only
 * marshals slices across the wasm ABI and performs platform I/O: `env.ASSETS`
 * fetches, body slicing and `Response` construction.
 */

export interface AssetFetcher {
  fetch(request: Request): Promise<Response>
}

export interface Env {
  ASSETS: AssetFetcher
}

type WorkerWasmExports = {
  memory: WebAssembly.Memory
  __wasm_call_ctors?: () => void
  blood_alloc: (size: number, align: number) => number
  blood_free: (ptr: number, size: number) => void
  worker_plan: (
    methodPtr: number,
    methodLen: number,
    pathPtr: number,
    pathLen: number,
    rangePresent: number,
    rangePtr: number,
    rangeLen: number,
    assetOk: number,
    assetSize: bigint,
    outPtr: number,
    outLen: number
  ) => number
}

const KIND_DELEGATE = 0
const KIND_NEED_ASSET = 1
const KIND_FULL = 2
const KIND_PARTIAL = 3
const KIND_UNSATISFIABLE = 4
const KIND_METHOD_NOT_ALLOWED = 5

const PLAN_HEADER_BYTES = 32
const PLAN_OUT_BYTES = 256
const ALLOC_ALIGN = 16

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8')

type Slice = { ptr: number; len: number }

type Plan = {
  kind: number
  sendBody: boolean
  status: number
  start: bigint
  end: bigint
  contentLength: bigint
  contentRange: string
}

function decodePlan(memory: WebAssembly.Memory, ptr: number, written: number): Plan {
  const view = new DataView(memory.buffer, ptr, written)
  const contentRangeLen = view.getUint32(28, true)
  if (PLAN_HEADER_BYTES + contentRangeLen !== written) {
    throw new Error('[blood-worker] worker_plan returned a malformed plan')
  }
  return {
    kind: view.getUint8(0),
    sendBody: view.getUint8(1) !== 0,
    status: view.getUint16(2, true),
    start: view.getBigUint64(4, true),
    end: view.getBigUint64(12, true),
    contentLength: view.getBigUint64(20, true),
    contentRange:
      contentRangeLen === 0
        ? ''
        : decoder.decode(new Uint8Array(memory.buffer, ptr + PLAN_HEADER_BYTES, contentRangeLen))
  }
}

export function createWorker(wasmModule: WebAssembly.Module) {
  const instance = new WebAssembly.Instance(wasmModule, {})
  const wasm = instance.exports as unknown as WorkerWasmExports
  wasm.__wasm_call_ctors?.()

  const allocate = (allocated: Slice[], bytes: Uint8Array): Slice => {
    if (bytes.length === 0) return { ptr: 0, len: 0 }
    const ptr = wasm.blood_alloc(bytes.length, ALLOC_ALIGN) >>> 0
    if (ptr === 0) throw new Error('[blood-worker] blood_alloc failed')
    const slice = { ptr, len: bytes.length }
    allocated.push(slice)
    new Uint8Array(wasm.memory.buffer, ptr, bytes.length).set(bytes)
    return slice
  }

  const plan = (
    method: string,
    pathname: string,
    rangeHeader: string | null,
    assetOk: number,
    assetSize: bigint
  ): Plan => {
    const allocated: Slice[] = []
    let outPtr = 0
    try {
      const methodSlice = allocate(allocated, encoder.encode(method))
      const pathSlice = allocate(allocated, encoder.encode(pathname))
      const rangeSlice = allocate(allocated, encoder.encode(rangeHeader ?? ''))
      outPtr = wasm.blood_alloc(PLAN_OUT_BYTES, ALLOC_ALIGN) >>> 0
      if (outPtr === 0) throw new Error('[blood-worker] blood_alloc failed for plan output')
      const written =
        wasm.worker_plan(
          methodSlice.ptr,
          methodSlice.len,
          pathSlice.ptr,
          pathSlice.len,
          rangeHeader === null ? 0 : 1,
          rangeSlice.ptr,
          rangeSlice.len,
          assetOk,
          assetSize,
          outPtr,
          PLAN_OUT_BYTES
        ) >>> 0
      if (written < PLAN_HEADER_BYTES || written > PLAN_OUT_BYTES) {
        throw new Error(`[blood-worker] worker_plan failed (returned ${written})`)
      }
      return decodePlan(wasm.memory, outPtr, written)
    } catch (error) {
      throw new Error('[blood-worker] worker_plan failed', { cause: error })
    } finally {
      for (const slice of allocated) {
        if (slice.ptr !== 0) wasm.blood_free(slice.ptr, slice.len)
      }
      if (outPtr !== 0) wasm.blood_free(outPtr, PLAN_OUT_BYTES)
    }
  }

  return {
    async fetch(request: Request, env: Env): Promise<Response> {
      const { pathname } = new URL(request.url)
      const rangeHeader = request.headers.get('range')
      const initial = plan(request.method, pathname, rangeHeader, 0, 0n)

      if (initial.kind === KIND_DELEGATE) return env.ASSETS.fetch(request)
      if (initial.kind === KIND_METHOD_NOT_ALLOWED) {
        return new Response('Method Not Allowed', {
          status: initial.status,
          headers: { allow: 'GET, HEAD' }
        })
      }
      if (initial.kind !== KIND_NEED_ASSET) {
        throw new Error(`[blood-worker] unexpected initial plan kind ${initial.kind}`)
      }

      const asset = await env.ASSETS.fetch(new Request(request.url, { method: 'GET' }))
      if (!asset.ok) return asset

      const body = await asset.arrayBuffer()
      const decision = plan(request.method, pathname, rangeHeader, 1, BigInt(body.byteLength))

      // Keep the asset layer's headers (content-type, etag, cache-control and the
      // previews' X-Robots-Tag: noindex) and only add what ranges need.
      const headers = new Headers(asset.headers)
      headers.set('content-type', headers.get('content-type') ?? 'video/mp4')
      headers.set('accept-ranges', 'bytes')
      // The whole file is buffered below, so any upstream encoding is stale.
      headers.delete('content-encoding')
      if (decision.contentRange.length > 0) headers.set('content-range', decision.contentRange)
      headers.set('content-length', decision.contentLength.toString())

      if (decision.kind === KIND_UNSATISFIABLE) {
        return new Response(null, { status: decision.status, headers })
      }
      if (decision.kind === KIND_PARTIAL) {
        const slice = body.slice(Number(decision.start), Number(decision.end) + 1)
        return new Response(decision.sendBody ? slice : null, {
          status: decision.status,
          headers
        })
      }
      if (decision.kind === KIND_FULL) {
        return new Response(decision.sendBody ? body : null, {
          status: decision.status,
          headers
        })
      }
      throw new Error(`[blood-worker] unexpected decision plan kind ${decision.kind}`)
    }
  }
}
