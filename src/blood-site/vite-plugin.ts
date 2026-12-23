import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, resolve } from 'node:path'
import type { Plugin, ResolvedConfig } from 'vite'
import { normalizeSiteUrl } from '../lib/site'
import { renderPage, renderSitemap } from './render'

const CLIENT_ENTRY = 'src/blood-site/client.ts'

const PAGES = [
  { path: '/', file: 'index.html' },
  { path: '/about', file: 'about/index.html' },
  { path: '/cv', file: 'cv/index.html' },
  { path: '/404', file: '404.html' }
] as const

const DEV_ROUTES: Record<string, string> = {
  '/': '/',
  '/index.html': '/',
  '/about': '/about',
  '/about/': '/about',
  '/about/index.html': '/about',
  '/cv': '/cv',
  '/cv/': '/cv',
  '/cv/index.html': '/cv',
  '/404': '/404',
  '/404/': '/404',
  '/404.html': '/404'
}

function isViteRequest(pathname: string): boolean {
  return (
    pathname.startsWith('/@') ||
    pathname.startsWith('/__') ||
    pathname === '/src' ||
    pathname.startsWith('/src/') ||
    pathname.startsWith('/node_modules/')
  )
}

type ManifestEntry = {
  file: string
  src?: string
  isEntry?: boolean
  css?: string[]
}

const siteUrlFromEnv = () => normalizeSiteUrl(process.env.VITE_SITE_URL)

function findClientEntry(manifest: Record<string, ManifestEntry>): ManifestEntry {
  const entries = Object.entries(manifest)
  const match =
    entries.find(
      ([key, entry]) =>
        entry.isEntry &&
        (key === CLIENT_ENTRY || entry.src === CLIENT_ENTRY || key.endsWith(CLIENT_ENTRY))
    ) ?? entries.find(([, entry]) => entry.isEntry)

  if (!match) throw new Error('[blood-site] Vite manifest has no client entry')
  return match[1]
}

function findCssAsset(entry: ManifestEntry, manifest: Record<string, ManifestEntry>): string {
  if (entry.css?.[0]) return entry.css[0]
  for (const candidate of Object.values(manifest)) {
    if (candidate.css?.[0]) return candidate.css[0]
    if (candidate.file.endsWith('.css')) return candidate.file
  }
  throw new Error('[blood-site] Vite build emitted no CSS asset for the client entry')
}

/**
 * Renders the static HTML pages (`/`, `/about`, `/cv`, `/404.html`) and
 * `sitemap.xml` with the hashed JS/CSS asset URLs from Vite's manifest, and
 * serves the same pages through the dev middleware.
 */
export function bloodSitePlugin(): Plugin {
  let config: ResolvedConfig
  let built = false

  return {
    name: 'blood-site',
    configResolved(resolved) {
      config = resolved
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next()
        const url = req.url ?? '/'
        const pathname = new URL(url, 'http://localhost').pathname
        const siteUrl = siteUrlFromEnv()

        if (pathname === '/sitemap.xml') {
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/xml; charset=utf-8')
          res.end(req.method === 'HEAD' ? undefined : renderSitemap(siteUrl))
          return
        }

        // Extensionless unknown paths get the rendered 404 page, matching the
        // preview server and production Worker. Module/asset requests fall through.
        const unknownRoute = pathname !== '/' && !pathname.includes('.') && !isViteRequest(pathname)
        const pagePath = DEV_ROUTES[pathname] ?? (unknownRoute ? '/404' : undefined)
        if (!pagePath) return next()

        try {
          const html = await server.transformIndexHtml(
            url,
            renderPage(pagePath, {
              cssHref: '',
              scriptSrc: '/src/blood-site/client.ts',
              siteUrl
            })
          )
          res.statusCode = pagePath === '/404' ? 404 : 200
          res.setHeader('Content-Type', 'text/html; charset=utf-8')
          res.end(req.method === 'HEAD' ? undefined : html)
        } catch (err) {
          next(err)
        }
      })
    },
    configurePreviewServer(server) {
      const outDir = resolve(server.config.root, server.config.build.outDir)
      const notFoundPath = resolve(outDir, '404.html')
      const serveNotFound = (req: IncomingMessage, res: ServerResponse): boolean => {
        if (!existsSync(notFoundPath)) return false
        res.statusCode = 404
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        res.end(req.method === 'HEAD' ? undefined : readFileSync(notFoundPath, 'utf8'))
        return true
      }

      server.middlewares.use((req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next()
        const parsed = new URL(req.url ?? '/', 'http://localhost')
        const pathname = parsed.pathname

        if (pathname === '/404' || pathname === '/404/' || pathname === '/404.html') {
          if (serveNotFound(req, res)) return
          return next()
        }

        const target =
          pathname === '/about' || pathname === '/about/'
            ? '/about/index.html'
            : pathname === '/cv' || pathname === '/cv/'
              ? '/cv/index.html'
              : null
        if (target) {
          req.url = `${target}${parsed.search}`
          return next()
        }

        // Extensionless unknown paths (SPA-style routes) get the rendered 404 page.
        if (pathname !== '/' && !pathname.includes('.')) {
          if (serveNotFound(req, res)) return
        }
        next()
      })
    },
    closeBundle() {
      if (built || config.command !== 'build') return
      built = true

      const siteUrl = siteUrlFromEnv()
      const outDir = resolve(config.root, config.build.outDir)
      const manifestPath = resolve(outDir, '.vite', 'manifest.json')
      if (!existsSync(manifestPath)) {
        throw new Error(`[blood-site] missing Vite manifest at ${manifestPath}`)
      }

      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<
        string,
        ManifestEntry
      >
      const entry = findClientEntry(manifest)
      const scriptSrc = `/${entry.file}`
      const cssHref = `/${findCssAsset(entry, manifest)}`

      for (const page of PAGES) {
        const html = renderPage(page.path, { cssHref, scriptSrc, siteUrl })
        const target = resolve(outDir, page.file)
        mkdirSync(dirname(target), { recursive: true })
        writeFileSync(target, html, 'utf8')
      }
      writeFileSync(resolve(outDir, 'sitemap.xml'), renderSitemap(siteUrl), 'utf8')

      // The manifest is a build artifact only; don't publish it.
      rmSync(resolve(outDir, '.vite'), { recursive: true, force: true })
      console.log(
        `[blood-site] wrote ${PAGES.length} pages + sitemap.xml to ${config.build.outDir}`
      )
    }
  }
}
