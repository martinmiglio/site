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
 * Alchemy runs the app's own Vite build (with Alchemy's Cloudflare plugin
 * injected), uploads the client build as Worker static assets, and deploys
 * the TanStack Start server bundle as the Worker entry.
 *
 * Custom hostnames are opt-in via env and hard-gated behind
 * ALLOW_CUSTOM_DOMAINS=1, so a first deploy (or a preview stage) only gets a
 * workers.dev URL and can never attach the apex before the DNS handoff.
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

    // Hard gate: custom hostnames are DNS changes. Until the DNS cutover is
    // handed off, deploys must stay on workers.dev even if the hostname
    // variables are set.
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
          onNone: () => ({}),
          onSome: (name) => ({
            domain: {
              name,
              ...(aliases.length > 0 ? { aliases } : {}),
              ...(redirects.length > 0 ? { redirects } : {})
            }
          })
        })
      : {}

    const site = yield* Cloudflare.Website.Vite('Website', {
      name: isProduction ? 'martin-site' : `martin-site-${stage}`,
      compatibility: {
        date: '2026-12-06',
        flags: ['nodejs_compat']
      },
      workersDev: true,
      assets: {
        htmlHandling: 'drop-trailing-slash',
        // Previews are public URLs; keep them out of search indexes.
        ...(isProduction ? {} : { headers: '/*\n  X-Robots-Tag: noindex\n' })
      },
      dev: { port: 3000 },
      ...domain
    }).pipe(
      // Same intent as the old `protect: ['production']`: a typo'd destroy or
      // a replacing prop change must not take production down.
      RemovalPolicy.protect(isProduction)
    )

    return {
      stage,
      url: site.url
    }
  })
)
