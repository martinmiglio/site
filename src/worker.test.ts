import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createWorker, type Env } from './blood-worker/shim'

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
  seen: Request[] = []
): Env => ({
  ASSETS: {
    fetch: async (req) => {
      seen.push(req)
      return new Response(body, { status, headers: ASSET_HEADERS })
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
    expect(await response.text()).toBe('0123')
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

  it('answers HEAD with the size and no body', async () => {
    const response = await worker.fetch(request('/og-video.mp4', { method: 'HEAD' }), fakeEnv())

    expect(response.status).toBe(200)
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

  it('answers an out-of-bounds range with 416', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4', { headers: { range: 'bytes=50-' } }),
      fakeEnv()
    )

    expect(response.status).toBe(416)
    expect(response.headers.get('content-range')).toBe('bytes */10')
    expect(response.headers.get('content-length')).toBe('0')
    expect(await response.text()).toBe('')
  })

  it('rejects methods other than GET and HEAD', async () => {
    const response = await worker.fetch(request('/og-video.mp4', { method: 'POST' }), fakeEnv())

    expect(response.status).toBe(405)
    expect(response.headers.get('allow')).toBe('GET, HEAD')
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

  it('serves an out-of-bounds range on HEAD as 416', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4', { method: 'HEAD', headers: { range: 'bytes=50-' } }),
      fakeEnv()
    )

    expect(response.status).toBe(416)
    expect(response.headers.get('content-range')).toBe('bytes */10')
    expect(response.headers.get('content-length')).toBe('0')
    expect(await response.text()).toBe('')
  })
})
