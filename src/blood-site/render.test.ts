import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { RESUME_DATA } from '../data/resume-data'
import { socialBarData } from '../data/social-bar'
import { ROUTES, renderPage, renderSitemap } from './render'

const SITE_URL = 'https://example.test'
const CSS_HREF = '/assets/index.css'
const SCRIPT_SRC = '/assets/client.js'
const OPTS = { cssHref: CSS_HREF, scriptSrc: SCRIPT_SRC, siteUrl: SITE_URL }

const HOME_LEFT_CLASS = 'flex w-1/2 cursor-default flex-col justify-center px-8 py-16 print:hidden'
const DETAIL_LEFT_CLASS =
  'hidden w-1/2 cursor-default flex-col justify-center px-8 py-16 print:hidden h-full md:flex md:h-dvh md:justify-start'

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

describe('renderPage', () => {
  it.each(['/', '/about', '/cv', '/404'] as const)(
    'renders a complete document shell for %s',
    (path) => {
      const html = renderPage(path, OPTS)

      expect(html.startsWith('<!doctype html>')).toBe(true)
      expect(html).toContain('<html lang="en">')
      expect(html).toContain('<body class="bg-theme-50 font-sans antialiased">')
      expect(html).toContain('<meta charset="utf-8">')
      expect(metaContent(html, 'viewport')).toBe('width=device-width, initial-scale=1.0')
      expect(metaContent(html, 'keywords')).toBe(
        'Martin Miglio, Site, Software Engineer, Web Developer'
      )
      expect(metaContent(html, 'creator')).toBe('Martin Miglio')

      expect(metaContent(html, 'og:site_name', 'property')).toBe('Martin Miglio')
      expect(metaContent(html, 'og:type', 'property')).toBe('video.other')
      expect(metaContent(html, 'og:image', 'property')).toBe(`${SITE_URL}/opengraph.png?v2`)
      expect(metaContent(html, 'og:image:type', 'property')).toBe('image/png')
      expect(metaContent(html, 'og:image:width', 'property')).toBe('1200')
      expect(metaContent(html, 'og:image:height', 'property')).toBe('630')
      expect(metaContent(html, 'og:image:alt', 'property')).toBe(
        'Martin Miglio, Product Engineer, beside seven green capsule columns'
      )
      expect(metaContent(html, 'og:video', 'property')).toBe(`${SITE_URL}/og-video.mp4?v1`)
      expect(metaContent(html, 'og:video:url', 'property')).toBe(`${SITE_URL}/og-video.mp4?v1`)
      expect(metaContent(html, 'og:video:secure_url', 'property')).toBe(
        `${SITE_URL}/og-video.mp4?v1`
      )
      expect(metaContent(html, 'og:video:type', 'property')).toBe('video/mp4')
      expect(metaContent(html, 'og:video:width', 'property')).toBe('1200')
      expect(metaContent(html, 'og:video:height', 'property')).toBe('630')

      expect(metaContent(html, 'twitter:card')).toBe('summary_large_image')
      expect(metaContent(html, 'twitter:image')).toBe(`${SITE_URL}/opengraph.png?v2`)
      expect(metaContent(html, 'twitter:image:alt')).toBe(
        'Martin Miglio, Product Engineer, beside seven green capsule columns'
      )

      expect(linkHref(html, 'icon')).toBe('/favicon.ico?v1')
      expect(linkHref(html, 'preconnect')).toBe('https://analytics.martinmiglio.dev')
      expect(linkHref(html, 'stylesheet')).toBe(CSS_HREF)
      if (path !== '/404') {
        expect(html).toContain(
          '<script async src="https://analytics.martinmiglio.dev/script.js" data-website-id="6b71e8bb-208f-4cce-a1a7-10802153c6cc" data-domains="martinmiglio.dev,www.martinmiglio.dev"></script>'
        )
        expect(html).toContain(
          '<script defer src="https://analytics.martinmiglio.dev/recorder.js" data-website-id="6b71e8bb-208f-4cce-a1a7-10802153c6cc" data-domains="martinmiglio.dev,www.martinmiglio.dev"></script>'
        )
      } else {
        expect(html).not.toContain('analytics.martinmiglio.dev/script.js')
        expect(html).not.toContain('analytics.martinmiglio.dev/recorder.js')
      }
      expect(html).toContain(`<script type="module" src="${SCRIPT_SRC}"></script>`)
      expect(html).toContain('<script type="module" src="/blood/host.js"></script>')

      expect(tagById(html, 'capsules-bg')).toBeDefined()
      expect(tagById(html, 'blood-surface')).toBeDefined()
      expect(html).toContain('<canvas id="blood-back"></canvas>')
      expect(html).toContain('capsules-wash capsules-wash--desktop')
      expect(html).toContain('capsules-wash capsules-wash--mobile md:hidden')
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
    expect(html).not.toContain('analytics.martinmiglio.dev/script.js')
    expect(html).not.toContain('analytics.martinmiglio.dev/recorder.js')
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
    expect(html.match(/<\/script>/g)).toHaveLength(4)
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
    { path: '/', state: 'home', detail: false },
    { path: '/about', state: 'detail', detail: true },
    { path: '/cv', state: 'detail', detail: true },
    { path: '/404', state: 'home', detail: false }
  ] as const)('renders Blood background state for $path', ({ path, state, detail }) => {
    const html = renderPage(path, OPTS)
    const background = tagById(html, 'capsules-bg')

    expect(background).toBeDefined()
    expect(attr(background!, 'data-nav-state')).toBe(state)
    expect(attr(background!, 'aria-hidden')).toBe('true')
    const classes = attr(background!, 'class')?.split(/\s+/) ?? []
    expect(classes).toEqual(
      expect.arrayContaining([
        'pointer-events-none',
        'fixed',
        'inset-0',
        'overflow-hidden',
        '-z-50'
      ])
    )
    if (detail) expect(classes).toContain('md:z-20')
    else expect(classes).not.toContain('md:z-20')
  })

  it('renders the correct home-left pane classes', () => {
    expect(attr(tagById(renderPage('/', OPTS), 'home-left')!, 'class')).toBe(HOME_LEFT_CLASS)
    expect(attr(tagById(renderPage('/about', OPTS), 'home-left')!, 'class')).toBe(DETAIL_LEFT_CLASS)
    expect(attr(tagById(renderPage('/cv', OPTS), 'home-left')!, 'class')).toBe(DETAIL_LEFT_CLASS)
    expect(tagById(renderPage('/404', OPTS), 'home-left')).toBeUndefined()
  })

  it('renders reading pane route content for each page', () => {
    const home = renderPage('/', OPTS)
    expect(tagById(home, 'reading-main')).toBeDefined()
    expect(attr(tagById(home, 'route-content')!, 'data-route')).toBe('/')
    expect(attr(tagById(home, 'route-content')!, 'class')).toBe('route-content min-h-full')
    expect(home).toContain(
      '<div id="route-content" data-route="/" class="route-content min-h-full"></div>'
    )

    const about = renderPage('/about', OPTS)
    expect(tagById(about, 'reading-main')).toBeDefined()
    expect(attr(tagById(about, 'route-content')!, 'data-route')).toBe('/about')

    const cv = renderPage('/cv', OPTS)
    expect(tagById(cv, 'reading-main')).toBeDefined()
    expect(attr(tagById(cv, 'route-content')!, 'data-route')).toBe('/cv')

    const notFound = renderPage('/404', OPTS)
    expect(tagById(notFound, 'reading-main')).toBeUndefined()
    expect(tagById(notFound, 'route-content')).toBeUndefined()
  })

  it('marks the active nav link and wordmark', () => {
    const home = renderPage('/', OPTS)
    expect(attr(tagById(home, 'wordmark')!, 'aria-current')).toBe('page')
    expect(attr(navLink(home, '/about')!, 'aria-current')).toBeUndefined()
    expect(attr(navLink(home, '/about')!, 'class')).toContain('text-theme-700')
    expect(attr(navLink(home, '/cv')!, 'aria-current')).toBeUndefined()
    expect(attr(navLink(home, '/cv')!, 'class')).toContain('text-theme-700')

    const about = renderPage('/about', OPTS)
    expect(attr(tagById(about, 'wordmark')!, 'aria-current')).toBeUndefined()
    expect(attr(navLink(about, '/about')!, 'aria-current')).toBe('page')
    expect(attr(navLink(about, '/about')!, 'class')).toContain('text-theme-500')
    expect(attr(navLink(about, '/about')!, 'class')).not.toContain('text-theme-700')
    expect(attr(navLink(about, '/cv')!, 'aria-current')).toBeUndefined()
    expect(attr(navLink(about, '/cv')!, 'class')).toContain('text-theme-700')

    const cv = renderPage('/cv', OPTS)
    expect(attr(navLink(cv, '/about')!, 'aria-current')).toBeUndefined()
    expect(attr(navLink(cv, '/about')!, 'class')).toContain('text-theme-700')
    expect(attr(navLink(cv, '/cv')!, 'aria-current')).toBe('page')
    expect(attr(navLink(cv, '/cv')!, 'class')).toContain('text-theme-500')
    expect(attr(navLink(cv, '/cv')!, 'class')).not.toContain('text-theme-700')
  })

  it('renders the contact menu closed, hidden, and populated with social links', () => {
    const html = renderPage('/', OPTS)
    const menu = tagById(html, 'contact-menu')
    const toggle = tagById(html, 'contact-toggle')
    const content = tagById(html, 'contact-content')

    expect(attr(menu!, 'class')).toBe('w-fit')
    expect(attr(menu!, 'data-state')).toBe('closed')
    expect(attr(toggle!, 'type')).toBe('button')
    expect(attr(toggle!, 'aria-expanded')).toBe('false')
    expect(attr(toggle!, 'aria-controls')).toBe('contact-content')
    expect(attr(toggle!, 'data-umami-event')).toBe('Home Contact Menu Toggled')
    expect(attr(content!, 'class')).toBe('collapsible-content overflow-hidden')
    expect(content!).toMatch(/\shidden(?:\s|>)/)

    for (const social of socialBarData) {
      expect(html).toContain(`href="${social.link}"`)
      expect(html).toContain(`aria-label="${social.name} ${social.link}"`)
      expect(html).toContain(`data-umami-event="Contact Menu Social Link Clicked: ${social.name}"`)
      expect(html).toContain(`<span>${social.name}</span>`)
    }
    expect(html).toContain('target="_blank" rel="noopener noreferrer"')
  })

  it('renders about page content', () => {
    const html = renderPage('/about', OPTS)

    expect(html).toContain('>ABOUT</h1>')
    expect(html).toContain(`>${RESUME_DATA.name}</h2>`)
    expect(html).toContain(`href="${RESUME_DATA.locationLink}"`)
    expect(html).toContain(`>${RESUME_DATA.location}</a>`)
    expect(html).toContain(`>${RESUME_DATA.summary}</p>`)
    expect(html).toMatch(/<svg[^>]*class="h-4 w-4"/)

    const back = tags(html, 'a').find(
      (tag) => attr(tag, 'data-nav-link') === '/' && attr(tag, 'data-nav-replace') === 'true'
    )
    expect(back).toBeDefined()
    expect(attr(back!, 'href')).toBe('/')
    expect(attr(back!, 'aria-label')).toBe('Back to Home')
    expect(attr(back!, 'data-umami-event')).toBe('Back to Home Clicked')
    expect(html).not.toContain('>EXPERIENCE</h1>')
    expect(html).not.toContain('>Work Experience</h2>')
  })

  it('renders cv page content, grouped roles, education, skills, and projects', () => {
    const html = renderPage('/cv', OPTS)

    expect(html).toContain('>EXPERIENCE</h1>')
    for (const heading of ['Work Experience', 'Education', 'Skills', 'Projects']) {
      expect(html).toContain(`>${heading}</h2>`)
    }

    expect(html).toContain('Vitable Health')
    expect(html).toContain('Revv')
    expect(html.match(/CV Company - Vitable Health Link Clicked/g)).toHaveLength(1)
    expect(html).toContain('Product Engineer II')
    expect(html).toContain('Product Engineer I')
    expect(html).toContain('October 2026 - Present')
    expect(html).toContain('April 2025 - September 2026')
    for (const work of RESUME_DATA.work) {
      expect(html).toContain(work.company)
      expect(html).toContain(work.title)
      for (const highlight of work.highlights) expect(html).toContain(highlight)
    }

    for (const education of RESUME_DATA.education) {
      expect(html).toContain(education.school)
      expect(html).toContain(education.degree)
    }
    expect(html).toContain('Kettering University')
    expect(html).toContain("Bachelor's Degree in Computer Science")
    expect(html).toContain('2018 - 2023')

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

    const back = tags(html, 'a').find(
      (tag) => attr(tag, 'data-nav-link') === '/' && attr(tag, 'data-nav-replace') === 'true'
    )
    expect(back).toBeDefined()
  })

  it('renders the 404 page without the app shell', () => {
    const html = renderPage('/404', OPTS)

    expect(html).toContain('<h1 class="text-center text-9xl">404</h1>')
    expect(html).toContain('<h2 class="text-center text-4xl">Page Not Found</h2>')
    expect(html).toContain('href="/" class="text-theme-500 hover:underline"')
    expect(html).toContain('data-umami-event="Home Link Clicked"')
    expect(html).toContain('>go home</a>')
    expect(tagById(html, 'home-left')).toBeUndefined()
    expect(tagById(html, 'reading-main')).toBeUndefined()
    expect(tagById(html, 'route-content')).toBeUndefined()
    expect(tagById(html, 'contact-menu')).toBeUndefined()
    expect(attr(tagById(html, 'capsules-bg')!, 'data-nav-state')).toBe('home')
  })

  it.each(['/', '/about', '/cv', '/404'] as const)(
    'emits no React or TanStack runtime markers for %s',
    (path) => {
      const html = renderPage(path, OPTS)
      const lowered = html.toLowerCase()

      for (const marker of [
        'data-reactroot',
        'react-dom',
        'react.development',
        'react.production',
        '__react',
        '__tanstack',
        '@tanstack',
        'data-tsr',
        'className='
      ]) {
        expect(lowered).not.toContain(marker.toLowerCase())
      }
      expect(html).not.toContain('<!--$-->')
      const scripts = tags(html, 'script').map((tag) => tag.toLowerCase())
      expect(scripts.some((tag) => tag.includes('react') || tag.includes('tanstack'))).toBe(false)
    }
  )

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
  it('lists exactly the indexable routes with the given site URL', () => {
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
    expect(xml.match(/<url>/g)).toHaveLength(3)
    expect(xml).not.toContain('404')
  })

  it('escapes the site URL in loc entries', () => {
    const xml = renderSitemap('https://example.test/a&b')
    expect(xml).toContain('<loc>https://example.test/a&amp;b/</loc>')
  })

  it('escapes XML text and replaces invalid controls in loc entries', () => {
    const xml = renderSitemap('https://example.test/a<b>&"\'\u0001')
    expect(xml).toContain('<loc>https://example.test/a&lt;b&gt;&amp;&quot;&apos;\uFFFD/</loc>')
  })
})
