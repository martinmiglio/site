/**
 * Serves /og-video.mp4 with real HTTP Range support.
 *
 * Cloudflare's static asset layer answers Range requests with 200 and the whole
 * file, so iMessage's preview player (which needs 206 + Content-Range) falls
 * back to og:image. Only this path runs worker-first (see `alchemy.run.ts`); the
 * fetch below goes straight to `env.ASSETS`, so every other request that
 * matches an asset stays assets-first.
 *
 * The 120 KB file is buffered per request, which is fine at this size. A larger
 * video belongs in R2, where `get(key, { range })` does the slicing natively.
 */

const OG_VIDEO_PATH = '/og-video.mp4'

interface AssetFetcher {
  fetch(request: Request): Promise<Response>
}

export interface Env {
  ASSETS: AssetFetcher
}

export type RangeResult =
  | { kind: 'none' }
  | { kind: 'ignore' }
  | { kind: 'unsatisfiable' }
  | { kind: 'partial'; start: number; end: number }

const RANGE = /^bytes=(\d*)-(\d*)$/i

/**
 * Parses a single `Range` header against the asset size.
 *
 * - `none` — no header, serve 200 with the whole file.
 * - `ignore` — malformed or multi-range, which RFC 9110 lets us ignore (200).
 * - `unsatisfiable` — well-formed but outside the file, answer 416.
 */
export const parseRange = (header: string | null, size: number): RangeResult => {
  if (header === null) return { kind: 'none' }

  const match = RANGE.exec(header.trim())
  if (!match) return { kind: 'ignore' }

  const [, rawStart, rawEnd] = match
  if (rawStart === '' && rawEnd === '') return { kind: 'ignore' }

  if (rawStart === '') {
    // Suffix range: bytes=-500 is the last 500 bytes.
    const suffix = Number(rawEnd)
    if (suffix <= 0 || size === 0) return { kind: 'unsatisfiable' }
    return { kind: 'partial', start: Math.max(0, size - suffix), end: size - 1 }
  }

  const start = Number(rawStart)
  const end = rawEnd === '' ? size - 1 : Math.min(Number(rawEnd), size - 1)
  if (start >= size || start > end) return { kind: 'unsatisfiable' }

  return { kind: 'partial', start, end }
}

const ogVideo = async (request: Request, env: Env): Promise<Response> => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: { allow: 'GET, HEAD' }
    })
  }

  const asset = await env.ASSETS.fetch(new Request(request.url, { method: 'GET' }))
  if (!asset.ok) return asset

  const body = await asset.arrayBuffer()
  const size = body.byteLength

  // Keep the asset layer's headers (content-type, etag, cache-control and the
  // previews' X-Robots-Tag: noindex) and only add what ranges need.
  const headers = new Headers(asset.headers)
  headers.set('content-type', headers.get('content-type') ?? 'video/mp4')
  headers.set('accept-ranges', 'bytes')
  // The whole file is buffered below, so any upstream encoding is stale.
  headers.delete('content-encoding')

  const range = parseRange(request.headers.get('range'), size)

  if (range.kind === 'unsatisfiable') {
    headers.set('content-range', `bytes */${size}`)
    headers.set('content-length', '0')
    return new Response(null, { status: 416, headers })
  }

  if (range.kind === 'partial') {
    const slice = body.slice(range.start, range.end + 1)
    headers.set('content-range', `bytes ${range.start}-${range.end}/${size}`)
    headers.set('content-length', String(slice.byteLength))
    return new Response(request.method === 'HEAD' ? null : slice, { status: 206, headers })
  }

  headers.set('content-length', String(size))
  return new Response(request.method === 'HEAD' ? null : body, { headers })
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)
    return pathname === OG_VIDEO_PATH ? ogVideo(request, env) : env.ASSETS.fetch(request)
  }
}
