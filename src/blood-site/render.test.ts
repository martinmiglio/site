import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { RESUME_DATA } from '../data/resume-data'
import { socialBarData } from '../data/social-bar'
import { ROUTES, renderPage, renderSitemap } from './render'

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

function tagById(html: string, id: string): string | undefined {
  const allTags = html.match(/<[a-z][^>]*>/gi) ?? []
  return allTags.find((tag) => attr(tag, 'id') === id)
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

function navLink(html: string, to: string): string | undefined {
  return tags(html, 'a').find((tag) => attr(tag, 'data-nav-link') === to)
}

function backLink(html: string): string | undefined {
  return tags(html, 'a').find(
    (tag) => attr(tag, 'data-nav-link') === '/' && attr(tag, 'data-nav-replace') === 'true'
  )
}

describe('renderPage', () => {
  it.each(['/', '/about', '/cv', '/404'] as const)(
    'renders a complete document shell for %s',
    (path) => {
      const html = renderPage(path, OPTS)

      expect(html.startsWith('<!doctype html>')).toBe(true)
      expect(html).toContain('<html lang="en">')
      expect(html).toContain('<meta charset="utf-8">')
      expect(metaContent(html, 'viewport')).toBe('width=device-width, initial-scale=1.0')

      expect(linkHref(html, 'stylesheet')).toBe(CSS_HREF)
      expect(html).toContain(`<script type="module" src="${SCRIPT_SRC}"></script>`)
      expect(html).toContain('<script type="module" src="/blood/host.js"></script>')

      const background = tagById(html, 'capsules-bg')
      expect(background).toBeDefined()
      expect(attr(background!, 'aria-hidden')).toBe('true')
      expect(tagById(html, 'blood-surface')).toBeDefined()
      expect(html).toContain('<canvas id="blood-back"></canvas>')

      if (path === '/404') {
        expect(html).not.toContain('analytics.martinmiglio.dev/script.js')
        expect(html).not.toContain('analytics.martinmiglio.dev/recorder.js')
      } else {
        expect(html).toContain('https://analytics.martinmiglio.dev/script.js')
        expect(html).toContain('https://analytics.martinmiglio.dev/recorder.js')
      }
    }
  )

  const routeMetadata = [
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
  ] as const

  it.each(routeMetadata)(
    'renders route metadata for $path',
    ({ path, title, description, url }) => {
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
    }
  )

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

  it('renders 404 metadata with noindex and no canonical', () => {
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
  })

  it('adds noopener noreferrer to every target="_blank" link', () => {
    for (const path of ['/', '/about', '/cv'] as const) {
      const blankLinks = tags(renderPage(path, OPTS), 'a').filter(
        (tag) => attr(tag, 'target') === '_blank'
      )
      expect(blankLinks.length).toBeGreaterThan(0)
      for (const tag of blankLinks) {
        expect(attr(tag, 'rel')).toBe('noopener noreferrer')
      }
    }
  })

  it('omits stylesheet and client script when opts are empty but keeps the Blood host', () => {
    const html = renderPage('/', { cssHref: '', scriptSrc: '', siteUrl: SITE_URL })

    expect(linkHref(html, 'stylesheet')).toBeUndefined()
    expect(html).not.toContain('<script type="module" src=""></script>')
    expect(html).toContain('<script type="module" src="/blood/host.js"></script>')
  })

  it('normalizes explicit site URLs and defaults to production when omitted', () => {
    const preview = renderPage('/about', {
      cssHref: '',
      scriptSrc: '',
      siteUrl: 'https://preview.example/'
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

  it.each([
    { path: '/', state: 'home' },
    { path: '/about', state: 'detail' },
    { path: '/cv', state: 'detail' },
    { path: '/404', state: 'home' }
  ] as const)('renders the Blood background state for $path', ({ path, state }) => {
    const html = renderPage(path, OPTS)
    const background = tagById(html, 'capsules-bg')

    expect(attr(background!, 'data-nav-state')).toBe(state)
  })

  it.each([
    ['/', 'wordmark'],
    ['/about', '/about'],
    ['/cv', '/cv']
  ] as const)('marks the active nav item on %s', (path, active) => {
    const html = renderPage(path, OPTS)
    const wordmark = tagById(html, 'wordmark')
    const about = navLink(html, '/about')
    const cv = navLink(html, '/cv')

    expect(attr(wordmark!, 'aria-current')).toBe(active === 'wordmark' ? 'page' : undefined)
    expect(attr(about!, 'aria-current')).toBe(active === '/about' ? 'page' : undefined)
    expect(attr(cv!, 'aria-current')).toBe(active === '/cv' ? 'page' : undefined)
  })

  it('renders the contact menu closed, hidden, and populated with social links', () => {
    const html = renderPage('/', OPTS)
    const menu = tagById(html, 'contact-menu')
    const toggle = tagById(html, 'contact-toggle')
    const content = tagById(html, 'contact-content')

    expect(attr(menu!, 'data-state')).toBe('closed')
    expect(attr(toggle!, 'type')).toBe('button')
    expect(attr(toggle!, 'aria-expanded')).toBe('false')
    expect(attr(toggle!, 'aria-controls')).toBe('contact-content')
    expect(content!).toMatch(/\shidden(?:\s|>)/)

    for (const social of socialBarData) {
      expect(html).toContain(`href="${social.link}"`)
      expect(html).toContain(`aria-label="${social.name} ${social.link}"`)
      expect(html).toContain(`data-umami-event="Contact Menu Social Link Clicked: ${social.name}"`)
      expect(html).toContain(`<span>${social.name}</span>`)
    }
  })

  it('renders about page content', () => {
    const html = renderPage('/about', OPTS)

    expect(html).toContain('>ABOUT</h1>')
    expect(html).toContain(`>${RESUME_DATA.name}</h2>`)
    expect(html).toContain(`href="${RESUME_DATA.locationLink}"`)
    expect(html).toContain(`>${RESUME_DATA.location}</a>`)
    expect(html).toContain(`>${RESUME_DATA.summary}</p>`)

    const back = backLink(html)
    expect(back).toBeDefined()
    expect(attr(back!, 'href')).toBe('/')
    expect(attr(back!, 'aria-label')).toBe('Back to Home')
    expect(attr(back!, 'data-umami-event')).toBe('Back to Home Clicked')
    expect(html).not.toContain('>EXPERIENCE</h1>')
  })

  it('renders cv page content, grouped roles, education, skills, and projects', () => {
    const html = renderPage('/cv', OPTS)

    expect(html).toContain('>EXPERIENCE</h1>')
    for (const heading of ['Work Experience', 'Education', 'Skills', 'Projects']) {
      expect(html).toContain(`>${heading}</h2>`)
    }

    for (const work of RESUME_DATA.work) {
      expect(html).toContain(work.company)
      expect(html).toContain(work.title)
      for (const highlight of work.highlights) expect(html).toContain(highlight)
    }

    for (const education of RESUME_DATA.education) {
      expect(html).toContain(education.school)
      expect(html).toContain(education.degree)
    }

    for (const skill of RESUME_DATA.skills) {
      expect(html).toContain(skill.label)
      expect(html).toContain(skill.details)
    }

    for (const project of RESUME_DATA.projects) {
      expect(html).toContain(project.title)
      expect(html).toContain(project.description)
      expect(html).toContain(project.link.href)
      for (const tech of project.techStack) expect(html).toContain(tech)
    }

    expect(html).toContain('href="/resume.pdf" download="Martin_Miglio_Resume.pdf"')
    expect(html).toContain('aria-label="Download Resume"')
    expect(html).toContain('data-umami-event="Resume Downloaded"')
    expect(backLink(html)).toBeDefined()
  })

  it('renders the 404 page without the app shell', () => {
    const html = renderPage('/404', OPTS)

    expect(html).toContain('>404</h1>')
    expect(html).toContain('>Page Not Found</h2>')
    expect(html).toContain('href="/"')
    expect(html).toContain('data-umami-event="Home Link Clicked"')
    expect(html).toContain('>go home</a>')
    for (const id of ['home-left', 'reading-main', 'route-content', 'contact-menu', 'wordmark']) {
      expect(tagById(html, id)).toBeUndefined()
    }
  })

  it('escapes option values and data in attributes', () => {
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

describe('renderSitemap', () => {
  it('lists exactly the indexable routes with the normalized site URL', () => {
    expect([...ROUTES]).toEqual(['/', '/about', '/cv'])

    const xml = renderSitemap('https://example.test/')
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true)
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')
    const locs = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1])
    expect(locs).toEqual([
      'https://example.test/',
      'https://example.test/about',
      'https://example.test/cv'
    ])
    expect(xml).not.toContain('404')
  })

  it('escapes XML text and replaces invalid controls in loc entries', () => {
    expect(renderSitemap('https://example.test/a&b')).toContain(
      '<loc>https://example.test/a&amp;b/</loc>'
    )

    const xml = renderSitemap('https://example.test/a<b>&"\'\u0001')
    expect(xml).toContain('<loc>https://example.test/a&lt;b&gt;&amp;&quot;&apos;\uFFFD/</loc>')
  })
})
