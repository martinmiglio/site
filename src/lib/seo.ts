import { getSiteUrl, normalizeSiteUrl } from './site'

/**
 * Per-page SEO tags. The build-time renderer merges these over the sitewide
 * defaults in the document head, so route-level values override them.
 */
const SITE_NAME = 'Martin Miglio'

export type SeoMetaTag =
  | { title: string }
  | { name: string; content: string }
  | { property: string; content: string }

export type SeoLinkTag = { rel: string; href: string }

type PageSeoOptions = {
  /** Page title without the site name suffix. */
  title: string
  description: string
  /** Root-relative route path, e.g. `/about`. */
  path: string
  /** Canonical origin; defaults to `VITE_SITE_URL` or production. */
  siteUrl?: string
}

export function pageSeo({ title, description, path, siteUrl }: PageSeoOptions): {
  meta: SeoMetaTag[]
  links: SeoLinkTag[]
} {
  const fullTitle = path === '/' ? `${SITE_NAME} — ${title}` : `${title} | ${SITE_NAME}`
  const origin = normalizeSiteUrl(siteUrl ?? getSiteUrl())
  const url = `${origin}${path}`

  return {
    meta: [
      { title: fullTitle },
      { name: 'description', content: description },
      { property: 'og:title', content: fullTitle },
      { property: 'og:description', content: description },
      { property: 'og:url', content: url },
      { name: 'twitter:title', content: fullTitle },
      { name: 'twitter:description', content: description }
    ],
    links: [{ rel: 'canonical', href: url }]
  }
}
