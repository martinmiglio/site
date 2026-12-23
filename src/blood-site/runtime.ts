// Minimal DOM bridge for the Blood-owned UI state machine in public/blood-ui/ui.wasm.
// Blood decides route/contact transitions; this module only performs DOM mechanics,
// history updates, fetches, timers and focus management.

type WasmExports = {
  memory: WebAssembly.Memory
  blood_alloc: (size: number, align: number) => number
  blood_free: (ptr: number, size: number) => void
  __wasm_call_ctors?: () => void
  mount: (ptr: number, len: number, shell: number) => bigint
  click: (handle: bigint, kind: number, flags: number, ptr: number, len: number) => number
  contact_toggle: (handle: bigint) => number
  key: (handle: bigint, code: number) => number
  timer: (handle: bigint, kind: number, token: number) => number
  popstate: (handle: bigint, ptr: number, len: number) => number
  unmount: (handle: bigint) => number
}

type WasmImports = {
  env: {
    dom_init: (route: number) => void
    dom_contact: (open: number) => void
    dom_contact_hide: () => void
    dom_route_leaving: (leaving: number) => void
    dom_apply_route: (ptr: number, len: number, focus: number) => void
    dom_push_state: (ptr: number, len: number) => void
    dom_replace_state: (ptr: number, len: number) => void
    dom_schedule: (kind: number, ms: number, token: number) => void
    dom_reduced_motion: () => number
    dom_reload: () => void
  }
}

const WASM_URL = '/blood-ui/ui.wasm'
const ROUTES = new Set(['/', '/about', '/cv'])
const SOCIAL_ANIMATION_CLASSES = [
  'animate-slide-in-1',
  'animate-slide-in-2',
  'animate-slide-in-3',
  'animate-slide-in-4',
  'animate-slide-in-5'
]

// Must match the wire constants in blood-ui/runtime/src/ui.blood.
const ROUTE_HOME = 0
const CLICK_WORDMARK = 1
const CLICK_NAV = 2
const CLICK_LEFT_PANE = 3
const NAV_REPLACE = 1
const KEY_ESCAPE = 1
const FOCUS_READING = 1
const FOCUS_WORDMARK = 2

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8')

const pageCache = new Map<string, Document>()
const pendingPages = new Map<string, Promise<Document>>()

let wasm: WasmExports | null = null
let handle: bigint | null = null
let dead = false
let routeSeq = 0
let hasShell = false
let listenersBound = false
const timers = new Map<number, number>()

function logBridgeError(label: string, err: unknown): void {
  console.error(`[blood-ui] ${label}`, err)
}

function safely(label: string, fn: () => void): void {
  try {
    fn()
  } catch (err) {
    logBridgeError(label, err)
  }
}

function safelyValue<T>(label: string, fn: () => T, fallback: T): T {
  try {
    return fn()
  } catch (err) {
    logBridgeError(label, err)
    return fallback
  }
}

function normalizePath(path: string): string {
  const withSlash = path.startsWith('/') ? path : `/${path}`
  const trimmed = withSlash.replace(/\/+$/, '')
  return trimmed || '/'
}

function withSlice<T>(value: string, fn: (ptr: number, len: number) => T): T {
  if (!wasm) throw new Error('Blood UI is not loaded')
  const bytes = encoder.encode(value)
  if (bytes.length === 0) return fn(0, 0)
  const ptr = wasm.blood_alloc(bytes.length, 16) >>> 0
  if (!ptr) throw new Error('blood_alloc failed')
  new Uint8Array(wasm.memory.buffer, ptr, bytes.length).set(bytes)
  try {
    return fn(ptr, bytes.length)
  } finally {
    wasm.blood_free(ptr, bytes.length)
  }
}

function readString(ptr: number, len: number): string {
  if (!wasm) return ''
  const p = ptr >>> 0
  const n = len >>> 0
  if (n === 0) return ''
  return decoder.decode(new Uint8Array(wasm.memory.buffer, p, n))
}

function invoke<T>(fn: () => T, fallback: T): T {
  if (dead) return fallback
  try {
    return fn()
  } catch (err) {
    logBridgeError('wasm', err)
    if (err instanceof WebAssembly.RuntimeError) dead = true
    return fallback
  }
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

function focusRoute(focus: number): void {
  if (focus === FOCUS_READING) {
    document.getElementById('reading-main')?.focus({ preventScroll: true })
  } else if (focus === FOCUS_WORDMARK) {
    document.getElementById('wordmark')?.focus({ preventScroll: true })
  }
}

async function applyRoute(path: string, focus: number): Promise<void> {
  if (!hasShell) return
  const route = normalizePath(path)
  const seq = ++routeSeq
  let doc: Document
  try {
    doc = await loadPage(route)
  } catch (err) {
    logBridgeError('loadPage', err)
    if (seq === routeSeq) location.href = route
    return
  }
  if (seq !== routeSeq || dead) return

  const next = doc.getElementById('route-content')
  const current = document.getElementById('route-content')
  const parent = current?.parentNode
  if (!next || !current || !parent) {
    location.href = route
    return
  }

  try {
    syncHead(doc)
  } catch (err) {
    logBridgeError('syncHead', err)
  }
  try {
    syncShellFrom(doc)
  } catch (err) {
    logBridgeError('syncShellFrom', err)
  }

  // Import the fetched node wholesale so template-owned attributes (class,
  // data-route, analytics hooks, etc.) stay in sync with server markup.
  const fresh = document.importNode(next, true) as HTMLElement
  fresh.removeAttribute('data-leaving')
  current.replaceWith(fresh)

  try {
    resetScroll()
  } catch (err) {
    logBridgeError('resetScroll', err)
  }
  try {
    focusRoute(focus)
  } catch (err) {
    logBridgeError('focusRoute', err)
  }
}

function schedule(kind: number, ms: number, token: number): void {
  const previous = timers.get(kind)
  if (previous !== undefined) window.clearTimeout(previous)
  const id = window.setTimeout(() => {
    timers.delete(kind)
    if (!wasm || handle === null || dead) return
    invoke(() => wasm!.timer(handle!, kind, token), 0)
  }, ms)
  timers.set(kind, id)
}

function createImports(): WasmImports {
  return {
    env: {
      dom_init(route) {
        safely('dom_init', () => {
          if (!hasShell) return
          if (route > 2) return
          // The server-rendered shell already matches the initial route; only
          // reset transient contact state and place focus on detail pages.
          resetContact()
          if (route !== ROUTE_HOME) focusRoute(FOCUS_READING)
        })
      },
      dom_contact(open) {
        safely('dom_contact', () => setContact(open !== 0))
      },
      dom_contact_hide() {
        safely('dom_contact_hide', hideContact)
      },
      dom_route_leaving(leaving) {
        safely('dom_route_leaving', () => {
          // Entering the leaving transition invalidates any in-flight route fetch
          // so a closing detail page can't paint over the fade.
          if (leaving !== 0) routeSeq += 1
          const content = document.getElementById('route-content')
          if (!content) return
          if (leaving !== 0) content.dataset.leaving = 'true'
          else delete content.dataset.leaving
        })
      },
      dom_apply_route(ptr, len, focus) {
        safely('dom_apply_route', () => {
          const path = readString(ptr, len)
          void applyRoute(path, focus).catch((err) => logBridgeError('applyRoute', err))
        })
      },
      dom_push_state(ptr, len) {
        safely('dom_push_state', () => {
          history.pushState(null, '', normalizePath(readString(ptr, len)))
        })
      },
      dom_replace_state(ptr, len) {
        safely('dom_replace_state', () => {
          history.replaceState(null, '', normalizePath(readString(ptr, len)))
        })
      },
      dom_schedule(kind, ms, token) {
        safely('dom_schedule', () => schedule(kind, ms, token))
      },
      dom_reduced_motion() {
        return safelyValue(
          'dom_reduced_motion',
          () => {
            if (typeof window.matchMedia !== 'function') return 0
            return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0
          },
          0
        )
      },
      dom_reload() {
        safely('dom_reload', () => location.reload())
      }
    }
  }
}

function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
}

function onClick(event: MouseEvent): void {
  if (!wasm || handle === null || dead) return
  if (event.defaultPrevented) return
  const target = event.target instanceof Element ? event.target : null
  if (!target) return

  if (target.closest('#contact-toggle')) {
    event.preventDefault()
    invoke(() => wasm!.contact_toggle(handle!), 0)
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

    const kind = anchor.id === 'wordmark' ? CLICK_WORDMARK : CLICK_NAV
    const flags = anchor.getAttribute('data-nav-replace') === 'true' ? NAV_REPLACE : 0
    const handled = invoke(
      () => withSlice(path, (ptr, len) => wasm!.click(handle!, kind, flags, ptr, len)),
      0
    )
    if (handled !== 0) event.preventDefault()
    return
  }

  if (target.closest('#home-left')) {
    if (target.closest('nav, a, button, input, select, textarea, [role="button"]')) return
    if (window.getSelection()?.toString()) return
    invoke(() => withSlice('', (ptr, len) => wasm!.click(handle!, CLICK_LEFT_PANE, 0, ptr, len)), 0)
  }
}

function onKeyDown(event: KeyboardEvent): void {
  if (!wasm || handle === null || dead) return
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
  const handled = invoke(() => wasm!.key(handle!, KEY_ESCAPE), 0)
  if (handled !== 0) event.preventDefault()
}

function onPopState(): void {
  if (!wasm || handle === null || dead) return
  const path = normalizePath(location.pathname)
  invoke(() => withSlice(path, (ptr, len) => wasm!.popstate(handle!, ptr, len)), 0)
}

function onPageHide(event: PageTransitionEvent): void {
  // Keep the boxed state alive for bfcache restores; only tear down on unload.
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
  if (wasm && handle !== null && !dead) {
    invoke(() => wasm!.unmount(handle!), 0)
  }
  handle = null
  wasm = null
  dead = true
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
    hasShell = Boolean(
      document.getElementById('reading-main') && document.getElementById('route-content')
    )
    // 404/no-shell pages keep normal anchors and don't need the Blood UI wasm.
    if (!hasShell) return

    const response = await fetch(WASM_URL)
    if (!response.ok) throw new Error(`${WASM_URL}: HTTP ${response.status}`)
    const imports = createImports()
    let instance: WebAssembly.Instance
    if (typeof WebAssembly.instantiateStreaming === 'function') {
      try {
        const streaming = await WebAssembly.instantiateStreaming(response.clone(), imports)
        instance = streaming.instance
      } catch {
        const bytes = await response.arrayBuffer()
        const instantiated = await WebAssembly.instantiate(bytes, imports)
        instance = instantiated.instance
      }
    } else {
      const bytes = await response.arrayBuffer()
      const instantiated = await WebAssembly.instantiate(bytes, imports)
      instance = instantiated.instance
    }
    wasm = instance.exports as unknown as WasmExports
    if (typeof wasm.__wasm_call_ctors === 'function') wasm.__wasm_call_ctors()

    const path = normalizePath(location.pathname)
    const mounted = invoke(
      () => withSlice(path, (ptr, len) => wasm!.mount(ptr, len, hasShell ? 1 : 0)),
      0n
    )
    if (typeof mounted !== 'bigint' || mounted === 0n) return
    handle = mounted

    document.addEventListener('click', onClick)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('popstate', onPopState)
    window.addEventListener('pagehide', onPageHide)
    listenersBound = true

    // Prefetch home for detail -> home transitions, but never prefetch the
    // current route (especially when already on home).
    if (path !== '/') void loadPage('/').catch(() => undefined)
  } catch (err) {
    logBridgeError('boot', err)
  }
}
