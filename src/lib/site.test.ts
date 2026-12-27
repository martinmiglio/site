import { describe, expect, it } from 'vitest'
import { DEFAULT_SITE_URL, normalizeSiteUrl } from './site'

describe('normalizeSiteUrl', () => {
  it.each([
    [undefined, DEFAULT_SITE_URL],
    ['', DEFAULT_SITE_URL],
    ['   ', DEFAULT_SITE_URL],
    ['///', DEFAULT_SITE_URL],
    ['https://example.test', 'https://example.test'],
    ['  https://example.test///  ', 'https://example.test']
  ])('normalizes %j', (input, expected) => {
    expect(normalizeSiteUrl(input)).toBe(expected)
  })
})
