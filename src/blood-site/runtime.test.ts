// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

function golden(name: string): string {
  return readFileSync(resolve(process.cwd(), 'src/blood-site/golden', name), 'utf8')
}

const PAGES = {
  home: golden('home.html'),
  about: golden('about.html'),
  cv: golden('cv.html'),
  notFound: golden('404.html')
}

function loadHtml(html: string): void {
  document.open()
  document.write(html)
  document.close()
}

function stubFetch(pages: Record<string, string>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const path = typeof input === 'string' ? input : input.toString()
    const html = pages[path]
    if (!html) return { ok: false, status: 404, text: async () => '' }
    return { ok: true, status: 200, text: async () => html }
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

async function bootFresh() {
  vi.resetModules()
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const { boot } = await import('./runtime')
  await boot()
  await Promise.resolve()
  return { scrollTo }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('routeOf', () => {
  it.each([
    ['/', 'home'],
    ['/about', 'about'],
    ['/about/', 'about'],
    ['/cv', 'cv'],
    ['/cv/', 'cv'],
    ['/nope', 'other']
  ] as const)('maps %s to %s', async (path, expected) => {
    vi.resetModules()
    const { routeOf } = await import('./runtime')
    expect(routeOf(path)).toBe(expected)
  })
})

describe('client runtime', () => {
  it('toggles the contact menu and returns focus on Escape', async () => {
    loadHtml(PAGES.home)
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
    vi.useFakeTimers()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(menu.getAttribute('data-state')).toBe('closed')
    await vi.advanceTimersByTimeAsync(350)
    expect(content.hidden).toBe(true)
    expect(document.activeElement).toBe(toggle)
  })

  it('swaps routes and syncs head, history, focus, scroll, and JSON-LD', async () => {
    loadHtml(PAGES.home)
    stubFetch({ '/about': PAGES.about, '/cv': PAGES.cv })
    const main = document.getElementById('reading-main')!
    const { scrollTo } = await bootFresh()
    main.scrollTop = 42

    const aboutLink = document.querySelector<HTMLAnchorElement>('a[data-nav-link="/about"]')!
    aboutLink.click()
    await flush()

    expect(location.pathname).toBe('/about')
    expect(document.title).toBe('About | Martin Miglio')
    expect(document.getElementById('route-content')?.querySelector('h1')?.textContent).toBe('ABOUT')
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://example.test/about'
    )
    expect(document.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(
      'https://example.test/about'
    )
    expect(document.head.querySelector('script[type="application/ld+json"]')).toBeNull()
    expect(document.activeElement).toBe(main)
    expect(main.scrollTop).toBe(0)
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('ignores clicks on the active nav link', async () => {
    loadHtml(PAGES.about)
    const fetchMock = stubFetch({ '/': PAGES.home })
    await bootFresh()
    await flush()
    const callsAfterBoot = fetchMock.mock.calls.length

    const active = document.querySelector<HTMLAnchorElement>('a[data-nav-link="/about"]')!
    active.click()
    await flush()

    expect(location.pathname).toBe('/about')
    expect(fetchMock).toHaveBeenCalledTimes(callsAfterBoot)
  })

  it('restores homepage JSON-LD when navigating back to /', async () => {
    loadHtml(PAGES.about)
    stubFetch({ '/': PAGES.home })
    await bootFresh()

    history.pushState(null, '', '/')
    window.dispatchEvent(new PopStateEvent('popstate'))
    await flush()

    expect(location.pathname).toBe('/')
    expect(document.title).toBe('Martin Miglio — Full-Stack Developer')
    expect(document.getElementById('route-content')?.getAttribute('data-route')).toBe('/')
    expect(document.head.querySelector('script[type="application/ld+json"]')).not.toBeNull()
  })

  it('does not mount client routing or prefetch on 404 pages', async () => {
    loadHtml(PAGES.notFound)
    const fetchMock = stubFetch({})
    await bootFresh()

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
