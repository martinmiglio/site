/**
 * Per-page SEO tags. TanStack Router merges `head` results from the root down,
 * so route-level values override the sitewide defaults in `__root.tsx`.
 */
const SITE_URL = 'https://martinmiglio.dev'
const SITE_NAME = 'Martin Miglio'

type PageSeoOptions = {
  /** Page title without the site name suffix. */
  title: string
  description: string
  /** Root-relative route path, e.g. `/about`. */
  path: string
}

export function pageSeo({ title, description, path }: PageSeoOptions) {
  const fullTitle = path === '/' ? `${SITE_NAME} — ${title}` : `${title} | ${SITE_NAME}`
  const url = `${SITE_URL}${path}`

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
