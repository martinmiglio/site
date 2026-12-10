import { SITE_URL } from './site'

const VIDEO_URL = `${SITE_URL}/og-video.mp4?v1`
const POSTER_URL = `${SITE_URL}/opengraph.png?v2`

/** The homepage's animated social card, described for search engines. */
export const videoObject = {
  '@context': 'https://schema.org',
  '@type': 'VideoObject',
  name: 'Martin Miglio — Product Engineer',
  description:
    'Animated introduction card: Martin Miglio, Product Engineer, beside seven green capsule columns.',
  thumbnailUrl: [POSTER_URL],
  uploadDate: '2026-12-08T00:00:00Z',
  duration: 'PT3S',
  contentUrl: VIDEO_URL,
  url: `${SITE_URL}/`,
  width: 1200,
  height: 630
}
