/**
 * Canonical site origin, shared by SEO tags and canonical URLs.
 *
 * `VITE_SITE_URL` is injected at build time by `alchemy.run.ts` from the
 * deployment's `WEBSITE_DOMAIN`; it falls back to production when unset (for
 * example on `workers.dev` previews, whose subdomain is only known after
 * deploy).
 */
export const SITE_URL = (
  import.meta.env.VITE_SITE_URL?.trim() || 'https://martinmiglio.dev'
).replace(/\/+$/, '')
