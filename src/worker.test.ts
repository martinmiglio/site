import { describe, expect, it } from 'vitest'
import worker, { parseRange, type Env } from './worker'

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

describe('parseRange', () => {
  it('treats a missing header as a full response', () => {
    expect(parseRange(null, 100)).toEqual({ kind: 'none' })
  })

  it('parses closed, open-ended and suffix ranges', () => {
    expect(parseRange('bytes=0-9', 100)).toEqual({ kind: 'partial', start: 0, end: 9 })
    expect(parseRange('bytes=90-', 100)).toEqual({ kind: 'partial', start: 90, end: 99 })
    expect(parseRange('bytes=-10', 100)).toEqual({ kind: 'partial', start: 90, end: 99 })
  })

  it('clamps an end past the file size', () => {
    expect(parseRange('bytes=90-300', 100)).toEqual({ kind: 'partial', start: 90, end: 99 })
  })

  it('reports ranges outside the file as unsatisfiable', () => {
    expect(parseRange('bytes=100-', 100)).toEqual({ kind: 'unsatisfiable' })
    expect(parseRange('bytes=5-1', 100)).toEqual({ kind: 'unsatisfiable' })
    expect(parseRange('bytes=-0', 100)).toEqual({ kind: 'unsatisfiable' })
  })

  it('ignores malformed and multi-range headers', () => {
    expect(parseRange('items=0-1', 100)).toEqual({ kind: 'ignore' })
    expect(parseRange('bytes=0-1,4-5', 100)).toEqual({ kind: 'ignore' })
    expect(parseRange('bytes=-', 100)).toEqual({ kind: 'ignore' })
  })

  it('accepts a case-insensitive range unit and surrounding whitespace', () => {
    expect(parseRange('Bytes=0-1', 100)).toEqual({ kind: 'partial', start: 0, end: 1 })
    expect(parseRange('  bytes=0-1  ', 100)).toEqual({ kind: 'partial', start: 0, end: 1 })
  })

  it('clamps a suffix larger than the file to the whole file', () => {
    expect(parseRange('bytes=-500', 10)).toEqual({ kind: 'partial', start: 0, end: 9 })
  })
})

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
  })

  it('rejects methods other than GET and HEAD', async () => {
    const response = await worker.fetch(request('/og-video.mp4', { method: 'POST' }), fakeEnv())

    expect(response.status).toBe(405)
    expect(response.headers.get('allow')).toBe('GET, HEAD')
  })

  it('delegates every other path to the asset layer', async () => {
    const seen: Request[] = []
    const response = await worker.fetch(request('/about'), fakeEnv(BODY, 404, seen))

    expect(response.status).toBe(404)
    expect(response.headers.get('accept-ranges')).toBeNull()
    expect(seen).toHaveLength(1)
    expect(seen[0].url).toBe('https://example.test/about')
  })

  it('serves an out-of-bounds range on HEAD as 416', async () => {
    const response = await worker.fetch(
      request('/og-video.mp4', { method: 'HEAD', headers: { range: 'bytes=50-' } }),
      fakeEnv()
    )

    expect(response.status).toBe(416)
    expect(response.headers.get('content-range')).toBe('bytes */10')
    expect(await response.text()).toBe('')
  })
})
