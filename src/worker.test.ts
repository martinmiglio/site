import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createWorker, decodePlan, type Env } from './blood-worker/shim'

const worker = createWorker(
  new WebAssembly.Module(readFileSync(new URL('./blood-worker/worker.wasm', import.meta.url)))
)

const BODY = new TextEncoder().encode('0123456789')
const ASSET_HEADERS = {
  'content-type': 'video/mp4',
  etag: '"abc"',
  'cache-control': 'public, max-age=86400'
}

const fakeEnv = (
  body: Uint8Array<ArrayBuffer> = BODY,
  status = 200,
  seen: Request[] = [],
  headers: Record<string, string> = ASSET_HEADERS
): Env => ({
  ASSETS: {
    fetch: async (req) => {
      seen.push(req)
      return new Response(body, { status, headers })
    }
  }
})

const request = (path: string, init: RequestInit = {}) =>
  new Request(`https://example.test${path}`, init)

describe('og video worker', () => {
  it('answers a Range request with 206 and a slice', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4', { headers: { range: 'bytes=0-3' } }),
      fakeEnv()
    )

    expect(response.status).toBe(206)
    expect(response.headers.get('content-range')).toBe('bytes 0-3/10')
    expect(response.headers.get('accept-ranges')).toBe('bytes')
    expect(response.headers.get('content-type')).toBe('video/mp4')
    expect(response.headers.get('content-length')).toBe('4')
    expect(response.headers.get('cache-control')).toBe('public, max-age=86400')
    expect(response.headers.get('etag')).toBe('"abc"')
    expect(await response.text()).toBe('0123')
  })

  it('answers bytes=0-0 with the first byte', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4', { headers: { range: 'bytes=0-0' } }),
      fakeEnv()
    )

    expect(response.status).toBe(206)
    expect(response.headers.get('content-range')).toBe('bytes 0-0/10')
    expect(response.headers.get('content-length')).toBe('1')
    expect(await response.text()).toBe('0')
  })

  it('answers an open-ended range with 206', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4', { headers: { range: 'bytes=7-' } }),
      fakeEnv()
    )

    expect(response.status).toBe(206)
    expect(response.headers.get('content-range')).toBe('bytes 7-9/10')
    expect(response.headers.get('content-length')).toBe('3')
    expect(await response.text()).toBe('789')
  })

  it('answers a suffix range with 206 and the last bytes', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4', { headers: { range: 'bytes=-3' } }),
      fakeEnv()
    )

    expect(response.status).toBe(206)
    expect(response.headers.get('content-range')).toBe('bytes 7-9/10')
    expect(response.headers.get('content-length')).toBe('3')
    expect(await response.text()).toBe('789')
  })

  it('clamps a range end past the file size', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4', { headers: { range: 'bytes=8-300' } }),
      fakeEnv()
    )

    expect(response.status).toBe(206)
    expect(response.headers.get('content-range')).toBe('bytes 8-9/10')
    expect(response.headers.get('content-length')).toBe('2')
    expect(await response.text()).toBe('89')
  })

  it('clamps a suffix larger than the file to the whole file', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4', { headers: { range: 'bytes=-500' } }),
      fakeEnv()
    )

    expect(response.status).toBe(206)
    expect(response.headers.get('content-range')).toBe('bytes 0-9/10')
    expect(response.headers.get('content-length')).toBe('10')
    expect(await response.text()).toBe('0123456789')
  })

  it('ignores malformed and multi-range headers', async () => {
    for (const range of ['items=0-1', 'bytes=0-1,4-5', 'bytes=-']) {
      const response = await worker.fetch(
        request('/og-video.mp4', { headers: { range } }),
        fakeEnv()
      )

      expect(response.status).toBe(200)
      expect(response.headers.get('content-range')).toBeNull()
      expect(response.headers.get('content-length')).toBe('10')
      expect(await response.text()).toBe('0123456789')
    }
  })

  it('ignores an empty Range header', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4', { headers: { range: '' } }),
      fakeEnv()
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('content-range')).toBeNull()
    expect(response.headers.get('content-length')).toBe('10')
    expect(await response.text()).toBe('0123456789')
  })

  it('saturates overflowing decimal range digits', async () => {
    const open = await worker.fetch(
      request('/og-video.mp4', { headers: { range: 'bytes=999999999999999999999999999999-' } }),
      fakeEnv()
    )
    expect(open.status).toBe(416)
    expect(open.headers.get('content-range')).toBe('bytes */10')
    expect(open.headers.get('content-length')).toBe('0')

    const end = await worker.fetch(
      request('/og-video.mp4', { headers: { range: 'bytes=0-999999999999999999999999999999' } }),
      fakeEnv()
    )
    expect(end.status).toBe(206)
    expect(end.headers.get('content-range')).toBe('bytes 0-9/10')
    expect(end.headers.get('content-length')).toBe('10')
    expect(await end.text()).toBe('0123456789')

    const suffix = await worker.fetch(
      request('/og-video.mp4', { headers: { range: 'bytes=-999999999999999999999999999999' } }),
      fakeEnv()
    )
    expect(suffix.status).toBe(206)
    expect(suffix.headers.get('content-range')).toBe('bytes 0-9/10')
    expect(suffix.headers.get('content-length')).toBe('10')
    expect(await suffix.text()).toBe('0123456789')
  })

  it('accepts a case-insensitive range unit and surrounding whitespace', async () => {
    for (const range of ['Bytes=0-1', '  bytes=0-1  ']) {
      const response = await worker.fetch(
        request('/og-video.mp4', { headers: { range } }),
        fakeEnv()
      )

      expect(response.status).toBe(206)
      expect(response.headers.get('content-range')).toBe('bytes 0-1/10')
      expect(await response.text()).toBe('01')
    }
  })

  it('answers a plain GET with 200 and the whole file', async () => {
    const response = await worker.fetch(request('/og-video.mp4'), fakeEnv())

    expect(response.status).toBe(200)
    expect(response.headers.get('accept-ranges')).toBe('bytes')
    expect(response.headers.get('content-length')).toBe('10')
    expect(await response.text()).toBe('0123456789')
  })

  it('answers a zero-length asset with 200 and an empty body', async () => {
    const empty = new Uint8Array(0)
    const response = await worker.fetch(request('/og-video.mp4'), fakeEnv(empty))

    expect(response.status).toBe(200)
    expect(response.headers.get('content-length')).toBe('0')
    expect(await response.text()).toBe('')
  })

  it('answers a range on a zero-length asset with 416', async () => {
    const empty = new Uint8Array(0)
    const response = await worker.fetch(
      request('/og-video.mp4', { headers: { range: 'bytes=0-0' } }),
      fakeEnv(empty)
    )

    expect(response.status).toBe(416)
    expect(response.headers.get('content-range')).toBe('bytes */0')
    expect(response.headers.get('content-length')).toBe('0')
    expect(response.headers.get('accept-ranges')).toBe('bytes')
    expect(await response.text()).toBe('')
  })

  it('ignores bytes=- on a zero-length asset', async () => {
    const empty = new Uint8Array(0)
    const response = await worker.fetch(
      request('/og-video.mp4', { headers: { range: 'bytes=-' } }),
      fakeEnv(empty)
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('content-range')).toBeNull()
    expect(response.headers.get('content-length')).toBe('0')
    expect(await response.text()).toBe('')
  })

  it('answers HEAD with the size and no body', async () => {
    const response = await worker.fetch(request('/og-video.mp4', { method: 'HEAD' }), fakeEnv())

    expect(response.status).toBe(200)
    expect(response.headers.get('accept-ranges')).toBe('bytes')
    expect(response.headers.get('content-type')).toBe('video/mp4')
    expect(response.headers.get('content-length')).toBe('10')
    expect(await response.text()).toBe('')
  })

  it('answers HEAD with a range using the slice size', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4', { method: 'HEAD', headers: { range: 'bytes=2-5' } }),
      fakeEnv()
    )

    expect(response.status).toBe(206)
    expect(response.headers.get('content-range')).toBe('bytes 2-5/10')
    expect(response.headers.get('accept-ranges')).toBe('bytes')
    expect(response.headers.get('content-type')).toBe('video/mp4')
    expect(response.headers.get('content-length')).toBe('4')
    expect(await response.text()).toBe('')
  })

  it('fetches the whole asset with a fresh GET, ignoring the client range and method', async () => {
    const seen: Request[] = []
    await worker.fetch(
      request('/og-video.mp4?v1', { method: 'HEAD', headers: { range: 'bytes=0-1' } }),
      fakeEnv(BODY, 200, seen)
    )

    expect(seen).toHaveLength(1)
    expect(seen[0].method).toBe('GET')
    expect(seen[0].headers.get('range')).toBeNull()
    expect(seen[0].url).toBe('https://example.test/og-video.mp4?v1')
  })

  it('keeps the asset cache headers', async () => {
    const response = await worker.fetch(request('/og-video.mp4'), fakeEnv())

    expect(response.headers.get('cache-control')).toBe('public, max-age=86400')
    expect(response.headers.get('etag')).toBe('"abc"')
  })

  it('defaults a missing asset content-type to video/mp4', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4'),
      fakeEnv(BODY, 200, [], { etag: '"abc"' })
    )

    expect(response.headers.get('content-type')).toBe('video/mp4')
    expect(response.headers.get('etag')).toBe('"abc"')
  })

  it('removes upstream content-encoding and transfer-encoding', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4'),
      fakeEnv(BODY, 200, [], {
        ...ASSET_HEADERS,
        'content-encoding': 'gzip',
        'transfer-encoding': 'chunked'
      })
    )

    expect(response.headers.get('content-encoding')).toBeNull()
    expect(response.headers.get('transfer-encoding')).toBeNull()
    expect(response.headers.get('content-length')).toBe('10')
  })

  it('clears a stale upstream content-range on a full response', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4'),
      fakeEnv(BODY, 200, [], { ...ASSET_HEADERS, 'content-range': 'bytes 0-4/10' })
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('content-range')).toBeNull()
    expect(response.headers.get('content-length')).toBe('10')
    expect(await response.text()).toBe('0123456789')
  })

  it('overwrites a stale upstream content-range on a partial response', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4', { headers: { range: 'bytes=2-3' } }),
      fakeEnv(BODY, 200, [], { ...ASSET_HEADERS, 'content-range': 'bytes 0-4/10' })
    )

    expect(response.status).toBe(206)
    expect(response.headers.get('content-range')).toBe('bytes 2-3/10')
    expect(response.headers.get('content-length')).toBe('2')
    expect(await response.text()).toBe('23')
  })

  it('answers an out-of-bounds range with 416', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4', { headers: { range: 'bytes=50-' } }),
      fakeEnv()
    )

    expect(response.status).toBe(416)
    expect(response.headers.get('content-range')).toBe('bytes */10')
    expect(response.headers.get('content-length')).toBe('0')
    expect(response.headers.get('accept-ranges')).toBe('bytes')
    expect(response.headers.get('content-type')).toBe('video/mp4')
    expect(response.headers.get('cache-control')).toBe('public, max-age=86400')
    expect(await response.text()).toBe('')
  })

  it('answers bytes=-0 with 416', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4', { headers: { range: 'bytes=-0' } }),
      fakeEnv()
    )

    expect(response.status).toBe(416)
    expect(response.headers.get('content-range')).toBe('bytes */10')
    expect(response.headers.get('content-length')).toBe('0')
    expect(await response.text()).toBe('')
  })

  it('answers bytes=5-1 with 416', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4', { headers: { range: 'bytes=5-1' } }),
      fakeEnv()
    )

    expect(response.status).toBe(416)
    expect(response.headers.get('content-range')).toBe('bytes */10')
    expect(response.headers.get('content-length')).toBe('0')
    expect(await response.text()).toBe('')
  })

  it('passes through non-OK asset responses', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4'),
      fakeEnv(new TextEncoder().encode('missing'), 404)
    )

    expect(response.status).toBe(404)
    expect(response.headers.get('accept-ranges')).toBeNull()
    expect(response.headers.get('etag')).toBe('"abc"')
    expect(await response.text()).toBe('missing')
  })

  it('rejects methods other than GET and HEAD', async () => {
    const response = await worker.fetch(request('/og-video.mp4', { method: 'POST' }), fakeEnv())

    expect(response.status).toBe(405)
    expect(response.headers.get('allow')).toBe('GET, HEAD')
    expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
    expect(response.headers.get('x-frame-options')).toBe('DENY')
    expect(response.headers.get('content-security-policy')).toContain("default-src 'none'")
    expect(await response.text()).toBe('Method Not Allowed')
  })

  it('delegates every other path to the asset layer', async () => {
    const seen: Request[] = []
    const response = await worker.fetch(request('/about'), fakeEnv(BODY, 404, seen))

    expect(response.status).toBe(404)
    expect(response.headers.get('accept-ranges')).toBeNull()
    expect(seen).toHaveLength(1)
    expect(seen[0].url).toBe('https://example.test/about')
  })

  it('delegates other paths regardless of method', async () => {
    const seen: Request[] = []
    const response = await worker.fetch(
      request('/about', { method: 'POST' }),
      fakeEnv(BODY, 404, seen)
    )

    expect(response.status).toBe(404)
    expect(seen).toHaveLength(1)
    expect(seen[0].method).toBe('POST')
  })

  it('forwards Range headers on delegated requests', async () => {
    const seen: Request[] = []
    const response = await worker.fetch(
      request('/about', { headers: { range: 'bytes=0-1' } }),
      fakeEnv(BODY, 404, seen)
    )

    expect(response.status).toBe(404)
    expect(seen).toHaveLength(1)
    expect(seen[0].method).toBe('GET')
    expect(seen[0].headers.get('range')).toBe('bytes=0-1')
    expect(seen[0].url).toBe('https://example.test/about')
  })

  it('serves an out-of-bounds range on HEAD as 416', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4', { method: 'HEAD', headers: { range: 'bytes=50-' } }),
      fakeEnv()
    )

    expect(response.status).toBe(416)
    expect(response.headers.get('content-range')).toBe('bytes */10')
    expect(response.headers.get('accept-ranges')).toBe('bytes')
    expect(response.headers.get('content-length')).toBe('0')
    expect(await response.text()).toBe('')
  })

  it('handles repeated calls with fresh per-fetch buffers', async () => {
    const first = await worker.fetch(
      request('/og-video.mp4', { headers: { range: 'bytes=0-1' } }),
      fakeEnv()
    )
    const second = await worker.fetch(
      request('/og-video.mp4', { headers: { range: 'bytes=8-9' } }),
      fakeEnv()
    )
    const third = await worker.fetch(request('/og-video.mp4'), fakeEnv())
    const fourth = await worker.fetch(
      request('/og-video.mp4', { headers: { range: 'bytes=50-' } }),
      fakeEnv()
    )

    expect(first.status).toBe(206)
    expect(first.headers.get('content-range')).toBe('bytes 0-1/10')
    expect(await first.text()).toBe('01')
    expect(second.status).toBe(206)
    expect(second.headers.get('content-range')).toBe('bytes 8-9/10')
    expect(await second.text()).toBe('89')
    expect(third.status).toBe(200)
    expect(await third.text()).toBe('0123456789')
    expect(fourth.status).toBe(416)
    expect(fourth.headers.get('content-range')).toBe('bytes */10')
    expect(await fourth.text()).toBe('')
  })
})

type RawPlan = {
  kind: number
  sendBody?: number
  status: number
  start?: bigint
  end?: bigint
  contentLength?: bigint
  contentRange?: string
  contentRangeLen?: number
  written?: number
}

function writeRawPlan(memory: WebAssembly.Memory, plan: RawPlan): number {
  const rangeBytes = new TextEncoder().encode(plan.contentRange ?? '')
  const rangeLen = plan.contentRangeLen ?? rangeBytes.length
  const written = plan.written ?? 32 + rangeLen
  const view = new DataView(memory.buffer, 0, 32 + rangeBytes.length)
  view.setUint8(0, plan.kind)
  view.setUint8(1, plan.sendBody ?? 0)
  view.setUint16(2, plan.status, true)
  view.setBigUint64(4, plan.start ?? 0n, true)
  view.setBigUint64(12, plan.end ?? 0n, true)
  view.setBigUint64(20, plan.contentLength ?? 0n, true)
  view.setUint32(28, rangeLen, true)
  new Uint8Array(memory.buffer, 32, rangeBytes.length).set(rangeBytes)
  return written
}

describe('decodePlan', () => {
  const partial = {
    kind: 3,
    status: 206,
    start: 0n,
    end: 3n,
    contentLength: 4n,
    contentRange: 'bytes 0-3/10'
  }

  it('rejects a kind outside the expected set', () => {
    const memory = new WebAssembly.Memory({ initial: 1 })
    const written = writeRawPlan(memory, { kind: 2, status: 200, contentLength: 10n })
    expect(() => decodePlan(memory, 0, written, [3], 10n)).toThrow(
      /\[blood-worker\] malformed plan: unexpected kind 2/
    )
  })

  it('rejects a status that does not match the kind', () => {
    const memory = new WebAssembly.Memory({ initial: 1 })
    const written = writeRawPlan(memory, { kind: 2, status: 206, contentLength: 10n })
    expect(() => decodePlan(memory, 0, written, [2], 10n)).toThrow(
      /\[blood-worker\] malformed plan: status 206 does not match kind 2/
    )
  })

  it('rejects a content_range_len that does not match the written length', () => {
    const memory = new WebAssembly.Memory({ initial: 1 })
    const written = writeRawPlan(memory, { ...partial, contentRangeLen: 5, written: 38 })
    expect(() => decodePlan(memory, 0, written, [3], 10n)).toThrow(
      /\[blood-worker\] malformed plan: content_range_len 5 does not match written 38/
    )
  })

  it('rejects a partial range whose start exceeds its end', () => {
    const memory = new WebAssembly.Memory({ initial: 1 })
    const written = writeRawPlan(memory, {
      ...partial,
      start: 5n,
      end: 4n,
      contentLength: 0n,
      contentRange: 'bytes 5-4/10'
    })
    expect(() => decodePlan(memory, 0, written, [3], 10n)).toThrow(
      /\[blood-worker\] malformed plan: partial start 5 exceeds end 4/
    )
  })

  it('rejects a partial range whose end is past the asset size', () => {
    const memory = new WebAssembly.Memory({ initial: 1 })
    const written = writeRawPlan(memory, {
      ...partial,
      start: 0n,
      end: 10n,
      contentLength: 11n,
      contentRange: 'bytes 0-10/10'
    })
    expect(() => decodePlan(memory, 0, written, [3], 10n)).toThrow(
      /\[blood-worker\] malformed plan: partial end 10 is past asset size 10/
    )
  })

  it('rejects a partial range with a mismatched content_length', () => {
    const memory = new WebAssembly.Memory({ initial: 1 })
    const written = writeRawPlan(memory, { ...partial, contentLength: 3n })
    expect(() => decodePlan(memory, 0, written, [3], 10n)).toThrow(
      /\[blood-worker\] malformed plan: partial content_length 3 does not match range 0-3/
    )
  })

  it('rejects a partial range with a mismatched content_range', () => {
    const memory = new WebAssembly.Memory({ initial: 1 })
    const written = writeRawPlan(memory, { ...partial, contentRange: 'bytes 0-4/10' })
    expect(() => decodePlan(memory, 0, written, [3], 10n)).toThrow(
      /\[blood-worker\] malformed plan: content_range "bytes 0-4\/10" does not match "bytes 0-3\/10"/
    )
  })

  it('rejects integer fields past Number.MAX_SAFE_INTEGER before slicing', () => {
    const memory = new WebAssembly.Memory({ initial: 1 })
    const tooBig = BigInt(Number.MAX_SAFE_INTEGER) + 1n
    const written = writeRawPlan(memory, {
      kind: 2,
      status: 200,
      contentLength: tooBig
    })
    expect(() => decodePlan(memory, 0, written, [2], tooBig)).toThrow(
      /\[blood-worker\] malformed plan: integer field exceeds Number.MAX_SAFE_INTEGER/
    )
  })

  it('rejects a partial plan without an asset size', () => {
    const memory = new WebAssembly.Memory({ initial: 1 })
    const written = writeRawPlan(memory, partial)
    expect(() => decodePlan(memory, 0, written, [3], null)).toThrow(
      /\[blood-worker\] malformed plan: partial plan without asset size/
    )
  })
})
