// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderPage } from './render'

const OPTS = {
  cssHref: '/assets/index.css',
  scriptSrc: '/assets/client.js',
  siteUrl: 'https://example.test'
}

function loadHtml(html: string): void {
  document.open()
  document.write(html)
  document.close()
}

function stubFetch(pages: Record<string, string>): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const path = typeof input === 'string' ? input : input.toString()
      const html = pages[path]
      if (!html) return { ok: false, status: 404, text: async () => '' }
      return { ok: true, status: 200, text: async () => html }
    })
  )
}

async function bootFresh(): Promise<void> {
  vi.resetModules()
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const { boot } = await import('./runtime')
  await boot()
  await Promise.resolve()
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('routeOf', () => {
  it('recognizes the site routes with optional trailing slash', async () => {
    vi.resetModules()
    const { routeOf } = await import('./runtime')
    expect(routeOf('/')).toBe('home')
    expect(routeOf('/about')).toBe('about')
    expect(routeOf('/about/')).toBe('about')
    expect(routeOf('/cv')).toBe('cv')
    expect(routeOf('/nope')).toBe('other')
  })
})

describe('client runtime', () => {
  it('toggles the contact menu and returns focus on Escape', async () => {
    loadHtml(renderPage('/', OPTS))
    await bootFresh()

    const toggle = document.getElementById('contact-toggle')!
    const content = document.getElementById('contact-content')!
    const menu = document.getElementById('contact-menu')!
    toggle.click()
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(content.hidden).toBe(false)
    expect(menu.getAttribute('data-state')).toBe('open')

    const link = content.querySelector('a')!
    link.focus()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(document.activeElement).toBe(toggle)
  })

  it('swaps routes, syncs head/JSON-LD, and ignores active nav clicks', async () => {
    loadHtml(renderPage('/', OPTS))
    stubFetch({
      '/about': renderPage('/about', OPTS),
      '/cv': renderPage('/cv', OPTS)
    })
    await bootFresh()

    const aboutLink = document.querySelector<HTMLAnchorElement>('a[data-nav-link="/about"]')!
    aboutLink.click()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(location.pathname).toBe('/about')
    expect(document.title).toBe('About | Martin Miglio')
    expect(document.getElementById('route-content')?.querySelector('h1')?.textContent).toBe('ABOUT')
    expect(document.head.querySelector('script[type="application/ld+json"]')).toBeNull()

    // Clicking the active nav link is a handled no-op.
    const active = document.querySelector<HTMLAnchorElement>('a[data-nav-link="/about"]')!
    active.click()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(location.pathname).toBe('/about')
  })

  it('does not mount client routing on 404 pages', async () => {
    loadHtml(renderPage('/404', OPTS))
    await bootFresh()
    expect(document.getElementById('reading-main')).toBeNull()
    expect(document.getElementById('route-content')).toBeNull()
  })
})
