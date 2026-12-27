// Browser-native client runtime for the static site: contact menu, client-side
// route swaps, head/shell syncing, history, focus management and the CSS
// capsule pointer effect. All page markup is rendered at build time by Blood.
import { attachCapsules } from './capsules'

type Route = 'home' | 'about' | 'cv' | 'other'
type Focus = 'none' | 'reading' | 'wordmark'

const ROUTES = new Set(['/', '/about', '/cv'])
const ROUTE_CLOSE_MS = 140
const CONTACT_HIDE_MS = 350
const SOCIAL_ANIMATION_CLASSES = [
  'animate-slide-in-1',
  'animate-slide-in-2',
  'animate-slide-in-3',
  'animate-slide-in-4',
  'animate-slide-in-5'
]

type State = {
  route: Route
  shell: boolean
  contact: boolean
  leaving: boolean
  routeToken: number
  contactToken: number
}

const state: State = {
  route: 'other',
  shell: false,
  contact: false,
  leaving: false,
  routeToken: 0,
  contactToken: 0
}

const pageCache = new Map<string, Document>()
const pendingPages = new Map<string, Promise<Document>>()
const timers = new Map<'route' | 'contact', number>()

let routeSeq = 0
let listenersBound = false
let capsulesCleanup: (() => void) | null = null

function logError(label: string, err: unknown): void {
  console.error(`[blood-site] ${label}`, err)
}

function safely(label: string, fn: () => void): void {
  try {
    fn()
  } catch (err) {
    logError(label, err)
  }
}

function normalizePath(path: string): string {
  const withSlash = path.startsWith('/') ? path : `/${path}`
  const trimmed = withSlash.replace(/\/+$/, '')
  return trimmed || '/'
}

export function routeOf(path: string): Route {
  const normalized = normalizePath(path)
  if (normalized === '/') return 'home'
  if (normalized === '/about') return 'about'
  if (normalized === '/cv') return 'cv'
  return 'other'
}

function focusFor(route: Route): Focus {
  if (route === 'about' || route === 'cv') return 'reading'
  return 'none'
}

function reducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function contactElements(): {
  menu: HTMLElement
  toggle: HTMLElement
  content: HTMLElement
} | null {
  const menu = document.getElementById('contact-menu')
  const toggle = document.getElementById('contact-toggle')
  const content = document.getElementById('contact-content')
  if (!menu || !toggle || !content) return null
  return { menu, toggle, content }
}

function socialLinks(content: HTMLElement): HTMLAnchorElement[] {
  return Array.from(content.querySelectorAll<HTMLAnchorElement>('a'))
}

function resetContact(): void {
  const els = contactElements()
  if (!els) return
  const { menu, toggle, content } = els
  menu.setAttribute('data-state', 'closed')
  toggle.setAttribute('aria-expanded', 'false')
  content.hidden = true
  content.style.removeProperty('--radix-collapsible-content-height')
  for (const link of socialLinks(content)) link.classList.remove(...SOCIAL_ANIMATION_CLASSES)
}

function setContact(open: boolean): void {
  const els = contactElements()
  if (!els) return
  const { menu, toggle, content } = els
  const links = socialLinks(content)

  if (open) {
    content.hidden = false
    content.style.setProperty('--radix-collapsible-content-height', `${content.scrollHeight}px`)
    menu.setAttribute('data-state', 'open')
    toggle.setAttribute('aria-expanded', 'true')
    links.forEach((link, index) => {
      link.classList.remove(...SOCIAL_ANIMATION_CLASSES)
      link.classList.add(
        SOCIAL_ANIMATION_CLASSES[Math.min(index, SOCIAL_ANIMATION_CLASSES.length - 1)]
      )
    })
  } else {
    content.style.setProperty('--radix-collapsible-content-height', `${content.scrollHeight}px`)
    menu.setAttribute('data-state', 'closed')
    toggle.setAttribute('aria-expanded', 'false')
    for (const link of links) link.classList.remove(...SOCIAL_ANIMATION_CLASSES)
  }
}

function hideContact(): void {
  const els = contactElements()
  if (!els) return
  const { menu, toggle, content } = els
  const active = document.activeElement
  if (active && content.contains(active)) {
    toggle.focus({ preventScroll: true })
  }
  content.hidden = true
  menu.setAttribute('data-state', 'closed')
  toggle.setAttribute('aria-expanded', 'false')
  content.style.removeProperty('--radix-collapsible-content-height')
  for (const link of socialLinks(content)) link.classList.remove(...SOCIAL_ANIMATION_CLASSES)
}

function schedule(kind: 'route' | 'contact', ms: number, token: number): void {
  const previous = timers.get(kind)
  if (previous !== undefined) window.clearTimeout(previous)
  const id = window.setTimeout(() => {
    timers.delete(kind)
    if (kind === 'route') {
      if (token !== state.routeToken || !state.leaving) return
      finishHome()
    } else {
      if (token !== state.contactToken || state.contact) return
      hideContact()
    }
  }, ms)
  timers.set(kind, id)
}

function setLeaving(leaving: boolean): void {
  if (leaving) routeSeq += 1
  const content = document.getElementById('route-content')
  if (!content) return
  if (leaving) content.dataset.leaving = 'true'
  else delete content.dataset.leaving
}

function closeContact(): boolean {
  if (!state.contact) return false
  state.contact = false
  state.contactToken += 1
  setContact(false)
  if (reducedMotion()) hideContact()
  else schedule('contact', CONTACT_HIDE_MS, state.contactToken)
  return true
}

function toggleContact(): void {
  if (state.contact) {
    closeContact()
    return
  }
  state.contact = true
  state.contactToken += 1
  setContact(true)
}

function finishHome(): void {
  state.leaving = false
  state.route = 'home'
  safely('replaceState', () => history.replaceState(null, '', '/'))
  setLeaving(false)
  void applyRoute('/', 'wordmark')
}

function closeHome(): boolean {
  if (state.route === 'home' || state.leaving || !state.shell) return false
  state.routeToken += 1
  closeContact()
  if (reducedMotion()) {
    finishHome()
  } else {
    state.leaving = true
    setLeaving(true)
    schedule('route', ROUTE_CLOSE_MS, state.routeToken)
  }
  return true
}

function navigate(path: string, target: Route, replace: boolean): boolean {
  state.routeToken += 1
  state.leaving = false
  setLeaving(false)
  state.route = target
  closeContact()
  safely('history', () => {
    if (replace) history.replaceState(null, '', normalizePath(path))
    else history.pushState(null, '', normalizePath(path))
  })
  void applyRoute(path, focusFor(target))
  return true
}

function copyAttr(target: Element, source: Element | null | undefined, name: string): void {
  if (!source) return
  const value = source.getAttribute(name)
  if (value === null) target.removeAttribute(name)
  else target.setAttribute(name, value)
}

function navLinkKey(link: Element): string {
  const target = link.getAttribute('data-nav-link')
  if (target === null) return ''
  return `${target}|${link.getAttribute('data-nav-replace') ?? ''}`
}

/**
 * Mirrors shell state (pane visibility, background nav state, active nav links
 * and wordmark) from the fetched document's server-rendered shell so class
 * changes in the Blood templates stay in sync without hardcoding them here.
 */
function syncShellFrom(doc: Document): void {
  const leftTarget = document.getElementById('home-left')
  const leftSource = doc.getElementById('home-left')
  if (leftTarget && leftSource) copyAttr(leftTarget, leftSource, 'class')
  const bgTarget = document.getElementById('capsules-bg')
  const bgSource = doc.getElementById('capsules-bg')
  if (bgTarget && bgSource) {
    copyAttr(bgTarget, bgSource, 'class')
    copyAttr(bgTarget, bgSource, 'data-nav-state')
  }
  const wordTarget = document.getElementById('wordmark')
  const wordSource = doc.getElementById('wordmark')
  if (wordTarget && wordSource) copyAttr(wordTarget, wordSource, 'aria-current')

  const sources = new Map<string, Element>()
  for (const link of Array.from(doc.querySelectorAll('a[data-nav-link]'))) {
    const key = navLinkKey(link)
    if (key) sources.set(key, link)
  }
  for (const link of Array.from(document.querySelectorAll('a[data-nav-link]'))) {
    const key = navLinkKey(link)
    const source = key ? sources.get(key) : undefined
    if (!source) continue
    copyAttr(link, source, 'class')
    copyAttr(link, source, 'aria-current')
  }
}

function syncHead(doc: Document): void {
  if (doc.title) document.title = doc.title

  const metas: Array<[string, 'name' | 'property']> = [
    ['description', 'name'],
    ['og:title', 'property'],
    ['og:description', 'property'],
    ['og:url', 'property'],
    ['twitter:title', 'name'],
    ['twitter:description', 'name']
  ]
  for (const [key, attr] of metas) {
    const source = doc.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
    if (!source) continue
    let target = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
    if (!target) {
      target = document.createElement('meta')
      target.setAttribute(attr, key)
      document.head.appendChild(target)
    }
    target.setAttribute('content', source.getAttribute('content') ?? '')
  }

  const sourceCanonical = doc.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  const targetCanonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (sourceCanonical) {
    let target = targetCanonical
    if (!target) {
      target = document.createElement('link')
      target.setAttribute('rel', 'canonical')
      document.head.appendChild(target)
    }
    target.setAttribute('href', sourceCanonical.getAttribute('href') ?? '')
  } else if (targetCanonical) {
    targetCanonical.remove()
  }

  // JSON-LD is page-specific (homepage VideoObject only): copy it when the
  // fetched document has it, and remove it otherwise.
  for (const script of Array.from(
    document.head.querySelectorAll('script[type="application/ld+json"]')
  )) {
    script.remove()
  }
  for (const source of Array.from(
    doc.head.querySelectorAll('script[type="application/ld+json"]')
  )) {
    document.head.appendChild(document.importNode(source, true))
  }
}

function loadPage(path: string): Promise<Document> {
  const cached = pageCache.get(path)
  if (cached) return Promise.resolve(cached)
  const inflight = pendingPages.get(path)
  if (inflight) return inflight
  const promise = (async () => {
    const res = await fetch(path, { headers: { Accept: 'text/html' } })
    if (!res.ok) throw new Error(`fetch ${path}: HTTP ${res.status}`)
    const html = await res.text()
    const doc = new DOMParser().parseFromString(html, 'text/html')
    pageCache.set(path, doc)
    return doc
  })().finally(() => {
    pendingPages.delete(path)
  })
  pendingPages.set(path, promise)
  return promise
}

function resetScroll(): void {
  const main = document.getElementById('reading-main')
  if (main) main.scrollTop = 0
  const scrolling = document.scrollingElement
  if (scrolling) scrolling.scrollTop = 0
  if (typeof window.scrollTo === 'function') window.scrollTo(0, 0)
}

function focusRoute(focus: Focus): void {
  if (focus === 'reading') {
    document.getElementById('reading-main')?.focus({ preventScroll: true })
  } else if (focus === 'wordmark') {
    document.getElementById('wordmark')?.focus({ preventScroll: true })
  }
}

async function applyRoute(path: string, focus: Focus): Promise<void> {
  if (!state.shell) return
  const route = normalizePath(path)
  const seq = ++routeSeq
  let doc: Document
  try {
    doc = await loadPage(route)
  } catch (err) {
    logError('loadPage', err)
    if (seq === routeSeq) location.href = route
    return
  }
  if (seq !== routeSeq) return

  const next = doc.getElementById('route-content')
  const current = document.getElementById('route-content')
  const parent = current?.parentNode
  if (!next || !current || !parent) {
    location.href = route
    return
  }

  safely('syncHead', () => syncHead(doc))
  safely('syncShellFrom', () => syncShellFrom(doc))

  // Import the fetched node wholesale so template-owned attributes (class,
  // data-route, analytics hooks, etc.) stay in sync with server markup.
  const fresh = document.importNode(next, true) as HTMLElement
  fresh.removeAttribute('data-leaving')
  current.replaceWith(fresh)

  safely('resetScroll', resetScroll)
  safely('focusRoute', () => focusRoute(focus))
}

function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
}

function onClick(event: MouseEvent): void {
  if (event.defaultPrevented) return
  const target = event.target instanceof Element ? event.target : null
  if (!target) return

  if (target.closest('#contact-toggle')) {
    event.preventDefault()
    toggleContact()
    return
  }

  const anchor = target.closest('a')
  if (anchor) {
    if (!isPlainClick(event)) return
    if (anchor.hasAttribute('download')) return
    const linkTarget = anchor.getAttribute('target')
    if (linkTarget && linkTarget !== '_self') return
    const href = anchor.getAttribute('href')
    if (!href) return
    let url: URL
    try {
      url = new URL(anchor.href, location.href)
    } catch {
      return
    }
    if (url.origin !== location.origin) return
    const path = normalizePath(url.pathname)
    if (!ROUTES.has(path)) return
    const route = routeOf(path)

    if (anchor.id === 'wordmark') {
      event.preventDefault()
      if (state.route !== 'home' && !state.leaving) closeHome()
      return
    }

    if (route === state.route) {
      event.preventDefault()
      return
    }
    const replace = anchor.getAttribute('data-nav-replace') === 'true'
    event.preventDefault()
    navigate(path, route, replace)
    return
  }

  if (target.closest('#home-left')) {
    if (target.closest('nav, a, button, input, select, textarea, [role="button"]')) return
    if (window.getSelection()?.toString()) return
    if (state.route !== 'home' && !state.leaving) closeHome()
  }
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
  if (state.contact) {
    closeContact()
    event.preventDefault()
    return
  }
  if (state.route !== 'home' && !state.leaving && closeHome()) event.preventDefault()
}

function onPopState(): void {
  state.routeToken += 1
  state.leaving = false
  setLeaving(false)
  const path = normalizePath(location.pathname)
  const target = routeOf(path)
  if (target === 'other') {
    safely('reload', () => location.reload())
    return
  }
  closeContact()
  state.route = target
  void applyRoute(path, focusFor(target))
}

function onPageHide(event: PageTransitionEvent): void {
  // Keep state alive for bfcache restores; only tear down on unload.
  if (event.persisted) return
  teardown()
}

function teardown(): void {
  if (listenersBound) {
    document.removeEventListener('click', onClick)
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('popstate', onPopState)
    window.removeEventListener('pagehide', onPageHide)
    listenersBound = false
  }
  for (const id of timers.values()) window.clearTimeout(id)
  timers.clear()
  if (capsulesCleanup) {
    safely('capsules', capsulesCleanup)
    capsulesCleanup = null
  }
  state.shell = false
}

function whenDomReady(): Promise<void> {
  if (document.readyState !== 'loading') return Promise.resolve()
  return new Promise((resolve) => {
    document.addEventListener('DOMContentLoaded', () => resolve(), { once: true })
  })
}

export async function boot(): Promise<void> {
  try {
    await whenDomReady()
    capsulesCleanup = attachCapsules()
    const hasShell = Boolean(
      document.getElementById('reading-main') && document.getElementById('route-content')
    )
    state.shell = hasShell
    // 404/no-shell pages keep normal anchors and don't need the client runtime.
    if (!hasShell) return

    const path = normalizePath(location.pathname)
    state.route = routeOf(path)
    resetContact()
    if (state.route !== 'home') focusRoute('reading')

    document.addEventListener('click', onClick)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('popstate', onPopState)
    window.addEventListener('pagehide', onPageHide)
    listenersBound = true

    // Prefetch home for detail -> home transitions, but never prefetch the
    // current route (especially when already on home).
    if (path !== '/') void loadPage('/').catch(() => undefined)
  } catch (err) {
    logError('boot', err)
  }
}
