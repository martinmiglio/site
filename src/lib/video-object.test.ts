import { describe, expect, it } from 'vitest'
import { videoObject } from './video-object'

describe('videoObject', () => {
  it('declares a schema.org VideoObject', () => {
    expect(videoObject['@context']).toBe('https://schema.org')
    expect(videoObject['@type']).toBe('VideoObject')
  })

  it('has the fields Google requires', () => {
    expect(videoObject.name.length).toBeGreaterThan(0)
    expect(videoObject.description.length).toBeGreaterThan(0)
    expect(videoObject.thumbnailUrl[0]).toMatch(/^https:\/\//)
    expect(videoObject.contentUrl).toMatch(/^https:\/\//)
    expect(videoObject.contentUrl.endsWith('.mp4?v1')).toBe(true)
    expect(Number.isNaN(Date.parse(videoObject.uploadDate))).toBe(false)
  })

  it('declares a duration and dimensions matching the file', () => {
    expect(videoObject.duration).toBe('PT3S')
    expect(videoObject.width).toBe(1200)
    expect(videoObject.height).toBe(630)
  })

  it('serialises to valid JSON-LD', () => {
    expect(JSON.parse(JSON.stringify(videoObject))).toEqual(videoObject)
  })
})
