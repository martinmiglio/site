/**
 * Canonical site origin, shared by SEO tags, canonical URLs, and the sitemap.
 *
 * `VITE_SITE_URL` is injected at build time by `alchemy.run.ts` from the
 * deployment's `WEBSITE_DOMAIN`; it falls back to production when unset (for
 * example on `workers.dev` previews, whose subdomain is only known after
 * deploy). Build-time renderers pass the origin explicitly or read it from
 * `process.env`, keeping this module free of bundler assumptions.
 */
export const DEFAULT_SITE_URL = 'https://martinmiglio.dev'

export function normalizeSiteUrl(siteUrl?: string | null): string {
  const trimmed = (siteUrl ?? '').trim()
  let end = trimmed.length
  while (end > 0 && trimmed.charCodeAt(end - 1) === 47) end -= 1
  const base = trimmed.slice(0, end)
  return base || DEFAULT_SITE_URL
}

export function getSiteUrl(): string {
  const env = typeof process !== 'undefined' ? process.env : undefined
  return normalizeSiteUrl(env?.VITE_SITE_URL)
}
