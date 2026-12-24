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

const INITIAL_KINDS = [KIND_DELEGATE, KIND_METHOD_NOT_ALLOWED, KIND_NEED_ASSET] as const
const DECISION_KINDS = [KIND_FULL, KIND_PARTIAL, KIND_UNSATISFIABLE] as const

const PLAN_HEADER_BYTES = 32
const PLAN_OUT_BYTES = 256
const ALLOC_ALIGN = 16

// Worker responses bypass the asset-layer `_headers`, so the standalone 405
// response carries the same baseline hardening headers.
const SECURITY_HEADERS = {
  'content-type': 'text/plain; charset=utf-8',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'x-frame-options': 'DENY',
  'strict-transport-security': 'max-age=31536000',
  'content-security-policy':
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
} as const

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8')

type Slice = { ptr: number; len: number }

type Plan = {
  kind: number
  sendBody: boolean
  status: number
  start: number
  end: number
  contentLength: number
  contentRange: string
}

function malformedPlan(detail: string): Error {
  return new Error(`[blood-worker] malformed plan: ${detail}`)
}

function statusForKind(kind: number): number {
  switch (kind) {
    case KIND_DELEGATE:
    case KIND_NEED_ASSET:
      return 0
    case KIND_FULL:
      return 200
    case KIND_PARTIAL:
      return 206
    case KIND_UNSATISFIABLE:
      return 416
    case KIND_METHOD_NOT_ALLOWED:
      return 405
    default:
      throw malformedPlan(`unknown kind ${kind}`)
  }
}

export function decodePlan(
  memory: WebAssembly.Memory,
  ptr: number,
  written: number,
  expectedKinds: readonly number[],
  assetSize: bigint | null
): Plan {
  if (
    !Number.isSafeInteger(ptr) ||
    ptr < 0 ||
    !Number.isSafeInteger(written) ||
    written < PLAN_HEADER_BYTES ||
    written > PLAN_OUT_BYTES ||
    ptr + written > memory.buffer.byteLength
  ) {
    throw malformedPlan(`invalid output slice (ptr=${ptr}, written=${written})`)
  }
  const view = new DataView(memory.buffer, ptr, written)
  const contentRangeLen = view.getUint32(28, true)
  if (PLAN_HEADER_BYTES + contentRangeLen !== written) {
    throw malformedPlan(`content_range_len ${contentRangeLen} does not match written ${written}`)
  }
  const kind = view.getUint8(0)
  if (!expectedKinds.includes(kind)) {
    throw malformedPlan(`unexpected kind ${kind}`)
  }
  const sendBodyRaw = view.getUint8(1)
  if (sendBodyRaw > 1) {
    throw malformedPlan(`invalid send_body byte ${sendBodyRaw}`)
  }
  const sendBody = sendBodyRaw === 1
  const status = view.getUint16(2, true)
  const startBig = view.getBigUint64(4, true)
  const endBig = view.getBigUint64(12, true)
  const contentLengthBig = view.getBigUint64(20, true)
  const contentRange =
    contentRangeLen === 0
      ? ''
      : decoder.decode(new Uint8Array(memory.buffer, ptr + PLAN_HEADER_BYTES, contentRangeLen))

  const maxSafe = BigInt(Number.MAX_SAFE_INTEGER)
  if (startBig > maxSafe || endBig > maxSafe || contentLengthBig > maxSafe) {
    throw malformedPlan('integer field exceeds Number.MAX_SAFE_INTEGER')
  }
  const start = Number(startBig)
  const end = Number(endBig)
  const contentLength = Number(contentLengthBig)
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    !Number.isSafeInteger(contentLength)
  ) {
    throw malformedPlan('integer field is not a safe integer')
  }

  if (status !== statusForKind(kind)) {
    throw malformedPlan(`status ${status} does not match kind ${kind}`)
  }

  if (kind === KIND_PARTIAL) {
    if (assetSize === null) throw malformedPlan('partial plan without asset size')
    if (start > end) throw malformedPlan(`partial start ${start} exceeds end ${end}`)
    if (endBig >= assetSize) {
      throw malformedPlan(`partial end ${end} is past asset size ${assetSize}`)
    }
    if (contentLengthBig !== endBig - startBig + 1n) {
      throw malformedPlan(
        `partial content_length ${contentLength} does not match range ${start}-${end}`
      )
    }
    const expectedRange = `bytes ${start}-${end}/${assetSize}`
    if (contentRange !== expectedRange) {
      throw malformedPlan(`content_range "${contentRange}" does not match "${expectedRange}"`)
    }
  } else if (kind === KIND_UNSATISFIABLE) {
    if (assetSize === null) throw malformedPlan('unsatisfiable plan without asset size')
    if (startBig !== 0n || endBig !== 0n || contentLengthBig !== 0n) {
      throw malformedPlan('unsatisfiable plan has non-zero range/length fields')
    }
    if (sendBody) throw malformedPlan('unsatisfiable plan must not send a body')
    const expectedRange = `bytes */${assetSize}`
    if (contentRange !== expectedRange) {
      throw malformedPlan(`content_range "${contentRange}" does not match "${expectedRange}"`)
    }
  } else if (kind === KIND_FULL) {
    if (assetSize === null) throw malformedPlan('full plan without asset size')
    if (startBig !== 0n || endBig !== 0n) {
      throw malformedPlan('full plan has non-zero range fields')
    }
    if (contentLengthBig !== assetSize) {
      throw malformedPlan(
        `full content_length ${contentLength} does not match asset size ${assetSize}`
      )
    }
    if (contentRangeLen !== 0) throw malformedPlan('full plan has content_range')
  } else {
    if (startBig !== 0n || endBig !== 0n || contentLengthBig !== 0n) {
      throw malformedPlan(`kind ${kind} plan has non-zero range/length fields`)
    }
    if (contentRangeLen !== 0) throw malformedPlan(`kind ${kind} plan has content_range`)
    if (kind === KIND_METHOD_NOT_ALLOWED) {
      if (!sendBody) throw malformedPlan('method-not-allowed plan must send the fixed body')
    } else if (sendBody) {
      throw malformedPlan(`kind ${kind} plan must not send a body`)
    }
  }

  return { kind, sendBody, status, start, end, contentLength, contentRange }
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

  return {
    async fetch(request: Request, env: Env): Promise<Response> {
      const { pathname } = new URL(request.url)
      const rangeHeader = request.headers.get('range')
      const allocated: Slice[] = []
      let outPtr = 0
      try {
        const methodSlice = allocate(allocated, encoder.encode(request.method))
        const pathSlice = allocate(allocated, encoder.encode(pathname))
        const rangeSlice =
          rangeHeader === null
            ? { ptr: 0, len: 0 }
            : allocate(allocated, encoder.encode(rangeHeader))
        outPtr = wasm.blood_alloc(PLAN_OUT_BYTES, ALLOC_ALIGN) >>> 0
        if (outPtr === 0) throw new Error('[blood-worker] blood_alloc failed for plan output')

        const callPlan = (
          assetOk: number,
          assetSize: bigint,
          expectedKinds: readonly number[],
          planAssetSize: bigint | null
        ): Plan => {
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
          return decodePlan(wasm.memory, outPtr, written, expectedKinds, planAssetSize)
        }

        const initial = callPlan(0, 0n, INITIAL_KINDS, null)
        if (initial.kind === KIND_DELEGATE) return env.ASSETS.fetch(request)
        if (initial.kind === KIND_METHOD_NOT_ALLOWED) {
          return new Response('Method Not Allowed', {
            status: initial.status,
            headers: { ...SECURITY_HEADERS, allow: 'GET, HEAD' }
          })
        }
        if (initial.kind !== KIND_NEED_ASSET) {
          throw new Error(`[blood-worker] unexpected initial plan kind ${initial.kind}`)
        }

        const asset = await env.ASSETS.fetch(new Request(request.url, { method: 'GET' }))
        if (!asset.ok) return asset

        const body = await asset.arrayBuffer()
        const assetSize = BigInt(body.byteLength)
        const decision = callPlan(1, assetSize, DECISION_KINDS, assetSize)

        // Keep the asset layer's headers (content-type, etag, cache-control and the
        // previews' X-Robots-Tag: noindex) and only add what ranges need.
        const headers = new Headers(asset.headers)
        if (!headers.get('content-type')) headers.set('content-type', 'video/mp4')
        headers.set('accept-ranges', 'bytes')
        // The whole file is buffered below, so any upstream encoding is stale.
        headers.delete('content-encoding')
        headers.delete('transfer-encoding')
        if (decision.contentRange.length > 0) {
          headers.set('content-range', decision.contentRange)
        } else {
          headers.delete('content-range')
        }
        headers.set('content-length', decision.contentLength.toString())

        if (decision.kind === KIND_UNSATISFIABLE) {
          return new Response(null, { status: decision.status, headers })
        }
        if (decision.kind === KIND_PARTIAL) {
          const slice = body.slice(decision.start, decision.end + 1)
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
      } finally {
        for (const slice of allocated) {
          if (slice.ptr !== 0) wasm.blood_free(slice.ptr, slice.len)
        }
        if (outPtr !== 0) wasm.blood_free(outPtr, PLAN_OUT_BYTES)
      }
    }
  }
}
