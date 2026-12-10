import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Cheap guardrail on the committed MP4: it must exist, stay inside the
 * Discord/iMessage size budget, and carry `+faststart` (moov before mdat).
 * Runs without ffmpeg so it is safe in CI.
 */
const VIDEO = fileURLToPath(new URL('../public/og-video.mp4', import.meta.url))
const MAX_BYTES = 300 * 1024

interface Box {
  type: string
  offset: number
}

const topLevelBoxes = (buffer: Buffer): Box[] => {
  const boxes: Box[] = []
  let offset = 0
  while (offset + 8 <= buffer.byteLength) {
    const size = buffer.readUInt32BE(offset)
    boxes.push({ type: buffer.toString('ascii', offset + 4, offset + 8), offset })
    if (size < 8 || offset + size > buffer.byteLength) break
    offset += size
  }
  return boxes
}

describe('og:video artifact', () => {
  const video = readFileSync(VIDEO)
  const boxes = topLevelBoxes(video)

  it('is committed and under the 300 KB budget', () => {
    expect(video.byteLength).toBeGreaterThan(0)
    expect(video.byteLength).toBeLessThan(MAX_BYTES)
  })

  it('starts with an MP4 ftyp box', () => {
    expect(boxes[0]).toMatchObject({ type: 'ftyp', offset: 0 })
  })

  it('puts moov before mdat (+faststart)', () => {
    const moov = boxes.findIndex((box) => box.type === 'moov')
    const mdat = boxes.findIndex((box) => box.type === 'mdat')
    expect(moov).toBeGreaterThan(-1)
    expect(mdat).toBeGreaterThan(-1)
    expect(moov).toBeLessThan(mdat)
  })
})
