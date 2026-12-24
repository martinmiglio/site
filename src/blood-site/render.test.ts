import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { renderPage, renderSitemap } from './render'

const SITE_URL = 'https://example.test'
const CSS_HREF = '/assets/index.css'
const SCRIPT_SRC = '/assets/client.js'
const OPTS = { cssHref: CSS_HREF, scriptSrc: SCRIPT_SRC, siteUrl: SITE_URL }

function decodeEntities(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}

function tags(html: string, name: string): string[] {
  return html.match(new RegExp(`<${name}\\b[^>]*>`, 'g')) ?? []
}

function attr(tag: string, name: string): string | undefined {
  const match = tag.match(new RegExp(`\\s${name}="([^"]*)"`))
  return match ? decodeEntities(match[1]) : undefined
}

function metaContent(
  html: string,
  key: string,
  kind: 'name' | 'property' = 'name'
): string | undefined {
  const tag = tags(html, 'meta').find((candidate) => attr(candidate, kind) === key)
  return tag ? attr(tag, 'content') : undefined
}

function linkHref(html: string, rel: string): string | undefined {
  const tag = tags(html, 'link').find((candidate) => attr(candidate, 'rel') === rel)
  return tag ? attr(tag, 'href') : undefined
}

describe('renderPage', () => {
  it.each([
    {
      path: '/',
      title: 'Martin Miglio — Full-Stack Developer',
      description:
        'Martin Miglio is a full-stack developer building intuitive web applications. Explore his background, experience, and selected projects.',
      url: `${SITE_URL}/`
    },
    {
      path: '/about',
      title: 'About | Martin Miglio',
      description:
        'About Martin Miglio: a full-stack developer focused on building intuitive, reliable web applications with modern tooling.',
      url: `${SITE_URL}/about`
    },
    {
      path: '/cv',
      title: 'Experience | Martin Miglio',
      description:
        "Martin Miglio's work experience, education, projects, and skills — the full CV of a full-stack developer.",
      url: `${SITE_URL}/cv`
    }
  ] as const)('renders SEO metadata for $path', ({ path, title, description, url }) => {
    const html = renderPage(path, OPTS)

    expect(html).toContain(`<title>${title}</title>`)
    expect(metaContent(html, 'description')).toBe(description)
    expect(metaContent(html, 'og:title', 'property')).toBe(title)
    expect(metaContent(html, 'og:description', 'property')).toBe(description)
    expect(metaContent(html, 'og:url', 'property')).toBe(url)
    expect(metaContent(html, 'twitter:title')).toBe(title)
    expect(metaContent(html, 'twitter:description')).toBe(description)
    expect(linkHref(html, 'canonical')).toBe(url)
    expect(metaContent(html, 'robots')).toBeUndefined()
  })

  it('renders 404 metadata with noindex, no canonical, and no analytics', () => {
    const html = renderPage('/404', OPTS)

    expect(html).toContain('<title>Page Not Found | Martin Miglio</title>')
    expect(metaContent(html, 'description')).toBe("Martin Miglio's Site")
    expect(metaContent(html, 'og:title', 'property')).toBe('Martin Miglio')
    expect(metaContent(html, 'og:description', 'property')).toBe("Martin Miglio's Site")
    expect(metaContent(html, 'og:url', 'property')).toBeUndefined()
    expect(metaContent(html, 'twitter:title')).toBe('Martin Miglio')
    expect(metaContent(html, 'twitter:description')).toBe("Martin Miglio's Site")
    expect(metaContent(html, 'robots')).toBe('noindex')
    expect(linkHref(html, 'canonical')).toBeUndefined()
    expect(html).not.toContain('analytics.martinmiglio.dev/script.js')
    expect(html).not.toContain('analytics.martinmiglio.dev/recorder.js')
  })

  it('embeds the homepage VideoObject JSON-LD only on /', () => {
    const match = renderPage('/', OPTS).match(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/
    )
    expect(match).not.toBeNull()
    expect(JSON.parse(match![1])).toEqual({
      '@context': 'https://schema.org',
      '@type': 'VideoObject',
      name: 'Martin Miglio — Product Engineer',
      description:
        'Animated introduction card: Martin Miglio, Product Engineer, beside seven green capsule columns.',
      thumbnailUrl: [`${SITE_URL}/opengraph.png?v2`],
      uploadDate: '2026-12-08T00:00:00Z',
      duration: 'PT3S',
      contentUrl: `${SITE_URL}/og-video.mp4?v1`,
      url: `${SITE_URL}/`,
      width: 1200,
      height: 630
    })

    for (const path of ['/about', '/cv', '/404'] as const) {
      expect(renderPage(path, OPTS)).not.toContain('application/ld+json')
    }
  })

  it('escapes hostile site URLs in JSON-LD while keeping it valid JSON', () => {
    const hostile = 'https://example.test/"><\\\n\u0001</script>'
    const html = renderPage('/', { cssHref: '', scriptSrc: '', siteUrl: hostile })
    const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)

    expect(match).not.toBeNull()
    const body = match![1]
    expect(body).not.toContain('</script')
    expect(body).not.toContain('<')
    expect(body).toContain('\\u003c/script>')
    expect(body).toContain('\\n\\u0001')

    const parsed = JSON.parse(body)
    expect(parsed.url).toBe(`${hostile}/`)
    expect(parsed.contentUrl).toBe(`${hostile}/og-video.mp4?v1`)
    expect(parsed.thumbnailUrl).toEqual([`${hostile}/opengraph.png?v2`])
    expect(html.match(/<\/script>/g)).toHaveLength(3)
  })

  it('escapes hostile option values and data in attributes', () => {
    const html = renderPage('/', {
      cssHref: '/a.css?x=1&y="quoted"',
      scriptSrc: "/c.js?a=1&b='quoted'",
      siteUrl: 'https://example.test'
    })

    expect(html).toContain('href="/a.css?x=1&amp;y=&quot;quoted&quot;"')
    expect(html).toContain('src="/c.js?a=1&amp;b=&#39;quoted&#39;"')
    expect(html).not.toContain(' onload=')
    expect(linkHref(html, 'stylesheet')).toBe('/a.css?x=1&y="quoted"')

    const cv = renderPage('/cv', OPTS)
    expect(cv).toContain('&#39;s work experience')
    expect(metaContent(cv, 'description')).toBe(
      "Martin Miglio's work experience, education, projects, and skills — the full CV of a full-stack developer."
    )
  })

  it('omits stylesheet and client script when opts are empty', () => {
    const html = renderPage('/', { cssHref: '', scriptSrc: '', siteUrl: SITE_URL })

    expect(linkHref(html, 'stylesheet')).toBeUndefined()
    expect(html).not.toContain('<script type="module" src=""></script>')
  })

  it('normalizes explicit site URLs and defaults to production when omitted', () => {
    const preview = renderPage('/about', {
      cssHref: '',
      scriptSrc: '',
      siteUrl: '  https://preview.example///  '
    })
    expect(linkHref(preview, 'canonical')).toBe('https://preview.example/about')

    const original = process.env.VITE_SITE_URL
    delete process.env.VITE_SITE_URL
    try {
      const html = renderPage('/', { cssHref: '', scriptSrc: '' })
      expect(linkHref(html, 'canonical')).toBe('https://martinmiglio.dev/')
      expect(metaContent(html, 'og:url', 'property')).toBe('https://martinmiglio.dev/')
    } finally {
      if (original === undefined) delete process.env.VITE_SITE_URL
      else process.env.VITE_SITE_URL = original
    }
  })

  it('throws on unknown routes', () => {
    expect(() => renderPage('/nope', OPTS)).toThrow('Unknown route: /nope')
    expect(() => renderPage('/about/', OPTS)).toThrow('Unknown route: /about/')
  })
})

describe('Blood markup wasm', () => {
  it('exposes the document and sitemap render exports', () => {
    const wasm = readFileSync(new URL('../../blood-ui/markup.wasm', import.meta.url))
    const names = WebAssembly.Module.exports(new WebAssembly.Module(wasm)).map(
      (entry) => entry.name
    )

    expect(names).toContain('render_document')
    expect(names).toContain('render_sitemap')
  })
})

describe('golden snapshots', () => {
  it.each([
    ['/', 'home.html'],
    ['/about', 'about.html'],
    ['/cv', 'cv.html'],
    ['/404', '404.html']
  ] as const)('matches the committed rendered HTML for %s', (path, file) => {
    const expected = readFileSync(new URL(`./golden/${file}`, import.meta.url), 'utf8')
    expect(renderPage(path, OPTS)).toBe(expected)
  })

  it('matches the committed sitemap snapshot', () => {
    const expected = readFileSync(new URL('./golden/sitemap.xml', import.meta.url), 'utf8')
    expect(renderSitemap(SITE_URL)).toBe(expected)
  })
})

describe('renderSitemap', () => {
  it('lists exactly the indexable routes with the normalized site URL', () => {
    const xml = renderSitemap('https://example.test/')

    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true)
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')
    const locs = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1])
    expect(locs).toEqual([
      'https://example.test/',
      'https://example.test/about',
      'https://example.test/cv'
    ])
    expect(xml.match(/<url>/g)).toHaveLength(3)
    expect(xml).not.toContain('404')
  })

  it('escapes XML text and replaces invalid controls in loc entries', () => {
    const xml = renderSitemap('https://example.test/a<b>&"\'\u0001')
    expect(xml).toContain('<loc>https://example.test/a&lt;b&gt;&amp;&quot;&apos;\uFFFD/</loc>')
  })
})
