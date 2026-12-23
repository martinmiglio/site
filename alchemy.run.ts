import * as Cloudflare from '@alchemy.run/cloudflare'
import * as Alchemy from 'alchemy'
import { Stage } from 'alchemy'
import * as RemovalPolicy from 'alchemy/RemovalPolicy'
import * as Config from 'effect/Config'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'

/**
 * martinmiglio.dev on Cloudflare.
 *
 *   bunx alchemy deploy --stage production
 *   bunx alchemy deploy --stage pr-123
 *   bunx alchemy destroy --stage pr-123
 */
export default Alchemy.Stack(
  'martin-site',
  {
    providers: Cloudflare.providers(),
    state: Cloudflare.state()
  },
  Effect.gen(function* () {
    const stage = yield* Stage
    const isProduction = stage === 'production'

    const websiteDomain = yield* Config.String('WEBSITE_DOMAIN').pipe(
      Config.withDefault(''),
      Effect.map((value) => value.trim()),
      Effect.map((value) => (value.length > 0 ? Option.some(value) : Option.none<string>()))
    )
    const websiteAliases = yield* Config.String('WEBSITE_ALIASES').pipe(
      Config.withDefault(''),
      Effect.map((value) => value.trim()),
      Effect.map((value) => (value.length > 0 ? Option.some(value) : Option.none<string>()))
    )
    const websiteRedirects = yield* Config.String('WEBSITE_REDIRECTS').pipe(
      Config.withDefault(''),
      Effect.map((value) => value.trim()),
      Effect.map((value) => (value.length > 0 ? Option.some(value) : Option.none<string>()))
    )

    const allowCustomDomains = yield* Config.String('ALLOW_CUSTOM_DOMAINS').pipe(
      Config.withDefault('0'),
      Effect.map((value) => value.trim() === '1')
    )

    if (!allowCustomDomains && Option.isSome(websiteDomain)) {
      yield* Effect.logWarning(
        'WEBSITE_DOMAIN is set but ALLOW_CUSTOM_DOMAINS != 1 — deploying without custom domains'
      )
    }

    const aliases = Option.getOrElse(websiteAliases, () => '')
      .split(',')
      .map((alias) => alias.trim())
      .filter(Boolean)

    const redirects = Option.getOrElse(websiteRedirects, () => '')
      .split(',')
      .map((redirect) => redirect.trim())
      .filter(Boolean)

    const domain = allowCustomDomains
      ? Option.match(websiteDomain, {
          onNone: () => ({ domain: null }),
          onSome: (name) => ({
            domain: {
              name,
              ...(aliases.length > 0 ? { aliases } : {}),
              ...(redirects.length > 0 ? { redirects } : {})
            }
          })
        })
      : { domain: null }

    // Feed canonical and social URLs to the build. Previews on workers.dev keep
    // the production URL because their subdomain is only known after deploy.
    const siteUrl = Option.match(websiteDomain, {
      onNone: () => 'https://martinmiglio.dev',
      onSome: (name) => (allowCustomDomains ? `https://${name}` : 'https://martinmiglio.dev')
    })

    // Content-hashed build output can be cached forever; stable URLs
    // (/resume.pdf, /opengraph.png, HTML, sitemap.xml) keep default caching.
    //
    // The Markdown mirrors are generated at build time (see
    // src/lib/markdown/vite-plugin.ts). `.md` gets a short cache so edits and
    // llms.txt regenerations propagate; each page advertises its mirror via
    // `Link: rel="alternate"`.
    const assetHeaders = [
      '/assets/*',
      '  Cache-Control: public, max-age=31536000, immutable',
      '/*.md',
      '  Content-Type: text/markdown; charset=utf-8',
      '  Cache-Control: public, max-age=300',
      '/llms.txt',
      '  Content-Type: text/plain; charset=utf-8',
      '/llms-full.txt',
      '  Content-Type: text/plain; charset=utf-8',
      '/og-video.mp4',
      '  Cache-Control: public, max-age=86400',
      // Blood assets are unhashed and ABI-coupled (background host.js/runtime
      // modules/surface.wasm, and the Blood UI ui.wasm), so always revalidate
      // via ETag instead of caching versions independently across deploys.
      // Cloudflare infers application/wasm for .wasm; no CSP is set today, so
      // no 'wasm-unsafe-eval' directive is needed (add it if a CSP is introduced).
      '/blood/*',
      '  Cache-Control: public, max-age=0, must-revalidate',
      '/blood-ui/*',
      '  Cache-Control: public, max-age=0, must-revalidate',
      '/',
      '  Link: </index.md>; rel="alternate"; type="text/markdown"',
      '/about',
      '  Link: </about.md>; rel="alternate"; type="text/markdown"',
      '/cv',
      '  Link: </cv.md>; rel="alternate"; type="text/markdown"',
      ...(isProduction ? [] : ['', '/*', '  X-Robots-Tag: noindex']),
      ''
    ].join('\n')

    // Fully prerendered output: `vite build` writes static files to
    // dist/client, so Cloudflare's asset layer serves every request, including
    // the prerendered /404.html. The Worker exists for one job: real Range
    // (206) responses on /og-video.mp4, which iMessage needs. `runWorkerFirst`
    // is scoped to that path, so everything else stays assets-first.
    const site = yield* Cloudflare.Website.StaticSite('Website', {
      name: isProduction ? 'martin-site' : `martin-site-${stage}`,
      command: 'bun run build',
      outdir: 'dist/client',
      main: './src/worker.ts',
      // Alchemy's built-in module rules already map `.wasm` imports to
      // CompiledWasm; keep the worker's wasm module rule explicit.
      rules: [{ type: 'CompiledWasm', globs: ['**/*.wasm'] }],
      env: { VITE_SITE_URL: siteUrl },
      compatibility: {
        date: '2026-12-06',
        flags: ['nodejs_compat']
      },
      workersDev: true,
      assets: {
        runWorkerFirst: ['/og-video.mp4'],
        htmlHandling: 'drop-trailing-slash',
        notFoundHandling: '404-page',
        headers: assetHeaders
      },
      dev: { command: 'bun run dev' },
      ...domain
    }).pipe(RemovalPolicy.protect(isProduction))

    return {
      stage,
      url: site.url
    }
  })
)
