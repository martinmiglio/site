import { afterEach, describe, expect, it, vi } from 'vitest'

type Listener = (event: unknown) => void

const kebab = (name: string): string =>
  name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)

const noop = (): void => {}

class Emitter {
  private listeners = new Map<string, Set<Listener>>()
  addEventListener(type: string, fn: Listener): void {
    const set = this.listeners.get(type) ?? new Set<Listener>()
    set.add(fn)
    this.listeners.set(type, set)
  }
  removeEventListener(type: string, fn: Listener): void {
    this.listeners.get(type)?.delete(fn)
  }
  dispatch(type: string, event: unknown): void {
    for (const fn of this.listeners.get(type) ?? []) fn(event)
  }
}

function matchSimple(node: El, selector: string): boolean {
  const match = selector.match(/^([a-z0-9]*)(?:#([\w-]+))?(?:\[([\w-]+)(?:="([^"]*)")?\])?$/i)
  if (!match) return false
  const [, tag, id, attr, value] = match
  if (tag && node.tagName !== tag.toLowerCase()) return false
  if (id && node.id !== id) return false
  if (
    attr &&
    (!node.hasAttribute(attr) || (value !== undefined && node.getAttribute(attr) !== value))
  ) {
    return false
  }
  return Boolean(tag || id || attr)
}

class El {
  readonly tagName: string
  readonly doc: Doc
  attrs = new Map<string, string>()
  style = { setProperty: noop, removeProperty: noop }
  children: El[] = []
  parentNode: El | null = null
  hidden = false
  scrollTop = 0
  scrollHeight = 0
  textContent = ''
  classList = { add: noop, remove: noop }

  constructor(doc: Doc, tagName: string) {
    this.doc = doc
    this.tagName = tagName.toLowerCase()
  }

  get dataset(): Record<string, string> {
    const attrs = this.attrs
    return new Proxy<Record<string, string>>(
      {},
      {
        get: (_t, prop) =>
          typeof prop === 'string' ? attrs.get(`data-${kebab(prop)}`) : undefined,
        set: (_t, prop, value) => {
          if (typeof prop !== 'string') return false
          attrs.set(`data-${kebab(prop)}`, String(value))
          return true
        },
        deleteProperty: (_t, prop) => {
          if (typeof prop !== 'string') return false
          attrs.delete(`data-${kebab(prop)}`)
          return true
        }
      }
    )
  }
  id = ''
  href = ''
  getAttribute = (name: string): string | null => this.attrs.get(name) ?? null
  hasAttribute = (name: string): boolean => this.attrs.has(name)
  setAttribute = (name: string, value: string): void => void this.attrs.set(name, value)
  removeAttribute = (name: string): void => void this.attrs.delete(name)

  appendChild(child: El): El {
    child.parentNode?.remove()
    child.parentNode = this
    this.children.push(child)
    return child
  }
  remove(): void {
    const parent = this.parentNode
    if (!parent) return
    parent.children = parent.children.filter((child) => child !== this)
    this.parentNode = null
  }
  replaceWith(next: El): void {
    const parent = this.parentNode
    if (!parent) return
    const index = parent.children.indexOf(this)
    if (index < 0) return
    next.parentNode = parent
    parent.children[index] = next
    this.parentNode = null
  }
  contains(node: El | null): boolean {
    for (let current = node; current; current = current.parentNode) {
      if (current === this) return true
    }
    return false
  }
  focus(): void {
    this.doc.activeElement = this
  }

  descendants = (): El[] => this.children.flatMap((child) => [child, ...child.descendants()])
  matches = (selector: string): boolean =>
    selector.split(',').some((part) => part.trim() && matchSimple(this, part.trim()))
  closest(selector: string): El | null {
    return this.matches(selector) ? this : (this.parentNode?.closest(selector) ?? null)
  }
  querySelectorAll = (selector: string): El[] =>
    this.descendants().filter((node) => node.matches(selector))
  querySelector = (selector: string): El | null => this.querySelectorAll(selector)[0] ?? null
}

class Doc extends Emitter {
  title = ''
  readyState = 'complete'
  activeElement: El | null = null
  readonly root = new El(this, 'html')
  readonly head = new El(this, 'head')
  readonly body = new El(this, 'body')
  readonly scrollingElement = new El(this, 'html')

  constructor() {
    super()
    this.root.appendChild(this.head)
    this.root.appendChild(this.body)
  }
  getElementById(id: string): El | null {
    return this.root.descendants().find((node) => node.id === id) ?? null
  }
  querySelectorAll(selector: string): El[] {
    return this.root.querySelectorAll(selector)
  }
  querySelector(selector: string): El | null {
    return this.root.querySelector(selector)
  }
  createElement(tagName: string): El {
    return new El(this, tagName)
  }
  importNode(node: El, _deep: boolean): El {
    const copy = new El(this, node.tagName)
    copy.attrs = new Map(node.attrs)
    copy.id = node.id
    copy.href = node.href
    copy.textContent = node.textContent
    return copy
  }
}

class Win extends Emitter {
  timers = new Map<number, () => void>()
  scrollCalls: Array<[number, number]> = []
  selection = ''
  private nextTimerId = 1
  matchMedia = (): MediaQueryList => ({ matches: false }) as MediaQueryList
  getSelection = (): Selection => ({ toString: () => this.selection }) as unknown as Selection
  scrollTo = (x: number, y: number): void => {
    this.scrollCalls.push([x, y])
  }
  setTimeout(fn: () => void): number {
    const id = this.nextTimerId++
    this.timers.set(id, fn)
    return id
  }
  clearTimeout(id: number): void {
    this.timers.delete(id)
  }
}

class Loc {
  origin = 'https://example.test'
  pathname = '/'
  hrefValue = 'https://example.test/'
  get href(): string {
    return this.hrefValue
  }
  set href(value: string) {
    this.hrefValue = value
  }
  setPath(path: string): void {
    this.pathname = path
    this.hrefValue = `${this.origin}${path}`
  }
  reload = noop
}

class Hist {
  throwOnWrite = false
  pushState = (): void => {
    if (this.throwOnWrite) throw new Error('history blocked')
  }
  replaceState = (): void => {
    if (this.throwOnWrite) throw new Error('history blocked')
  }
}

function el(doc: Doc, tag: string, attrs: Record<string, string> = {}, text = ''): El {
  const node = doc.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
  if (attrs.id) node.id = attrs.id
  if (attrs.href) node.href = attrs.href
  node.textContent = text
  return node
}

function makePage(path: string, options: { jsonLd?: string; shell?: boolean } = {}): Doc {
  const doc = new Doc()
  const add = (parent: El, tag: string, attrs: Record<string, string> = {}, text = ''): El =>
    parent.appendChild(el(doc, tag, attrs, text))
  doc.title = `Title ${path}`
  add(doc.head, 'meta', { name: 'description', content: `Description ${path}` })
  add(doc.head, 'link', { rel: 'canonical', href: `https://example.test${path}` })
  if (options.jsonLd) {
    add(doc.head, 'script', { type: 'application/ld+json' }, options.jsonLd)
  }
  const detail = path !== '/'
  add(doc.body, 'div', {
    id: 'capsules-bg',
    class: detail ? 'capsules-detail md:z-20' : 'capsules-home',
    'data-nav-state': detail ? 'detail' : 'home'
  })
  if (options.shell === false) return doc

  const left = add(doc.body, 'div', {
    id: 'home-left',
    class: detail ? 'detail-left' : 'home-left'
  })
  add(left, 'a', {
    id: 'wordmark',
    href: '/',
    class: 'wordmark',
    ...(detail ? {} : { 'aria-current': 'page' })
  })
  add(left, 'a', {
    href: '/about',
    'data-nav-link': '/about',
    class: 'inactive-nav',
    ...(path === '/about' ? { 'aria-current': 'page' } : {})
  })
  add(left, 'a', {
    href: '/cv',
    'data-nav-link': '/cv',
    class: 'inactive-nav',
    ...(path === '/cv' ? { 'aria-current': 'page' } : {})
  })
  const menu = add(left, 'div', { id: 'contact-menu', class: 'w-fit', 'data-state': 'closed' })
  add(menu, 'button', {
    id: 'contact-toggle',
    'aria-expanded': 'false',
    'aria-controls': 'contact-content'
  })
  const content = add(menu, 'div', {
    id: 'contact-content',
    class: 'collapsible-content overflow-hidden'
  })
  content.hidden = true
  content.scrollHeight = 140
  add(content, 'a', { href: 'https://github.com/example', class: 'social-link', target: '_blank' })
  const main = add(doc.body, 'main', { id: 'reading-main', tabindex: '-1' })
  add(
    main,
    'div',
    { id: 'route-content', class: 'route-content min-h-full', 'data-route': path },
    `content ${path}`
  )
  return doc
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

function createHarness(
  options: {
    path?: string
    shell?: boolean
    delays?: Map<string, Promise<void>>
    streamingFails?: boolean
  } = {}
) {
  const path = options.path ?? '/'
  const pages = new Map<string, Doc>([
    ['/', makePage('/', { jsonLd: '{"@type":"VideoObject"}' })],
    ['/about', makePage('/about')],
    ['/cv', makePage('/cv')]
  ])
  const doc =
    options.shell === false
      ? makePage(path, { shell: false })
      : makePage(path, path === '/' ? { jsonLd: '{"@type":"VideoObject"}' } : {})
  const window = new Win()
  const location = new Loc()
  location.setPath(path)
  const history = new Hist()
  const fetchCalls: string[] = []
  const decoder = new TextDecoder()
  const memory = new WebAssembly.Memory({ initial: 1 })
  const calls = {
    mount: [] as Array<{ path: string; shell: number }>,
    click: [] as Array<{ kind: number; flags: number; path: string }>,
    contactToggle: 0,
    key: [] as number[],
    popstate: [] as string[],
    unmount: [] as bigint[]
  }
  let imports: WasmImports | null = null

  const read = (ptr: number, len: number): string =>
    len === 0 ? '' : decoder.decode(new Uint8Array(memory.buffer, ptr, len))
  const exports = {
    memory,
    blood_alloc: (): number => 1024,
    blood_free: (): void => {},
    mount: (ptr: number, len: number, shell: number): bigint => {
      calls.mount.push({ path: read(ptr, len), shell })
      return 1n
    },
    click: (_handle: bigint, kind: number, flags: number, ptr: number, len: number): number => {
      calls.click.push({ kind, flags, path: read(ptr, len) })
      return 1
    },
    contact_toggle: (): number => {
      calls.contactToggle += 1
      return 1
    },
    key: (_handle: bigint, code: number): number => {
      calls.key.push(code)
      return 1
    },
    timer: (): number => 1,
    popstate: (_handle: bigint, ptr: number, len: number): number => {
      calls.popstate.push(read(ptr, len))
      return 1
    },
    unmount: (handle: bigint): number => {
      calls.unmount.push(handle)
      return 1
    }
  }
  const instantiated = (importsObject: unknown) => {
    imports = importsObject as WasmImports
    return {
      module: {} as WebAssembly.Module,
      instance: { exports } as unknown as WebAssembly.Instance
    }
  }
  class Parser {
    parseFromString(html: string): Doc {
      const page = pages.get(html.replace(/^DOC:/, ''))
      if (!page) throw new Error(`Unknown fake document: ${html}`)
      return page
    }
  }

  vi.spyOn(WebAssembly, 'instantiate').mockImplementation((async (
    _bytes: unknown,
    importsObject?: unknown
  ) => instantiated(importsObject)) as unknown as typeof WebAssembly.instantiate)
  const streamingSpy = vi.spyOn(WebAssembly, 'instantiateStreaming')
  if (options.streamingFails) streamingSpy.mockRejectedValue(new TypeError('streaming failed'))
  else {
    streamingSpy.mockImplementation((async (_source: unknown, importsObject?: unknown) =>
      instantiated(importsObject)) as unknown as typeof WebAssembly.instantiateStreaming)
  }

  vi.stubGlobal('document', doc as unknown as Document)
  vi.stubGlobal('window', window as unknown as Window)
  vi.stubGlobal('location', location as unknown as Location)
  vi.stubGlobal('history', history as unknown as History)
  vi.stubGlobal('Element', El as unknown as typeof Element)
  vi.stubGlobal('DOMParser', Parser as unknown as typeof DOMParser)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      const pathname = new URL(url, 'https://example.test').pathname
      fetchCalls.push(pathname)
      if (pathname === '/blood-ui/ui.wasm') return response('') as unknown as Response
      const delay = options.delays?.get(pathname)
      if (delay) await delay
      if (!pages.has(pathname)) throw new Error(`unexpected fetch: ${pathname}`)
      return response(`DOC:${pathname}`) as unknown as Response
    })
  )

  return {
    doc,
    window,
    location,
    history,
    pages,
    fetchCalls,
    calls,
    get imports(): WasmImports {
      if (!imports) throw new Error('wasm imports not captured')
      return imports
    },
    hasImports: (): boolean => imports !== null,
    write(text: string): { ptr: number; len: number } {
      const bytes = new TextEncoder().encode(text)
      if (bytes.length === 0) return { ptr: 0, len: 0 }
      new Uint8Array(memory.buffer, 1024, bytes.length).set(bytes)
      return { ptr: 1024, len: bytes.length }
    },
    async flush(): Promise<void> {
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((resolve) => setTimeout(resolve, 0))
    },
    async boot(): Promise<void> {
      vi.resetModules()
      const runtime = await import('./runtime')
      await runtime.boot()
    }
  }
}

type FakeResponse = {
  ok: boolean
  status: number
  text: () => Promise<string>
  arrayBuffer: () => Promise<ArrayBuffer>
  clone: () => FakeResponse
}

function response(text: string): FakeResponse {
  const make = (): FakeResponse => ({
    ok: true,
    status: 200,
    text: async () => text,
    arrayBuffer: async () => new Uint8Array([0, 97, 115, 109]).buffer,
    clone: () => make()
  })
  return make()
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void
  const promise = new Promise<void>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

type ClickEvent = {
  button: number
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  defaultPrevented: boolean
  preventDefault: () => void
  target: El
}

function click(target: El, overrides: Partial<ClickEvent> = {}): ClickEvent {
  const event = {
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
    preventDefault: () => {},
    target
  } as ClickEvent
  event.preventDefault = () => {
    event.defaultPrevented = true
  }
  Object.assign(event, overrides)
  return event
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('runtime bridge', () => {
  it('boots with instantiateStreaming and mounts the shell without prefetching home', async () => {
    const harness = createHarness({ path: '/' })
    await harness.boot()

    expect(harness.calls.mount).toEqual([{ path: '/', shell: 1 }])
    expect(harness.fetchCalls).toEqual(['/blood-ui/ui.wasm'])
    expect(harness.hasImports()).toBe(true)
  })

  it('falls back to arrayBuffer instantiation when streaming fails', async () => {
    const harness = createHarness({ path: '/', streamingFails: true })
    await harness.boot()

    expect(harness.calls.mount).toEqual([{ path: '/', shell: 1 }])
    expect(harness.hasImports()).toBe(true)
  })

  it('prefetches home only from a detail route', async () => {
    const harness = createHarness({ path: '/about' })
    await harness.boot()
    await harness.flush()

    expect(harness.fetchCalls.filter((path) => path === '/')).toHaveLength(1)
    expect(harness.fetchCalls.filter((path) => path === '/about')).toHaveLength(0)
  })

  it('skips wasm loading on shell-less pages', async () => {
    const harness = createHarness({ path: '/', shell: false })
    await harness.boot()

    expect(harness.fetchCalls).toEqual([])
    expect(harness.calls.mount).toEqual([])
    expect(harness.hasImports()).toBe(false)
  })

  it('keeps state on persisted pagehide and tears down on unload', async () => {
    const harness = createHarness({ path: '/' })
    await harness.boot()
    harness.imports.env.dom_schedule(2, 350, 1)
    expect(harness.window.timers.size).toBe(1)

    harness.window.dispatch('pagehide', { persisted: true })
    expect(harness.calls.unmount).toEqual([])
    expect(harness.window.timers.size).toBe(1)

    harness.window.dispatch('pagehide', { persisted: false })
    expect(harness.calls.unmount).toEqual([1n])
    expect(harness.window.timers.size).toBe(0)

    const event = click(harness.doc.getElementById('wordmark')!)
    harness.doc.dispatch('click', event)
    expect(harness.calls.click).toEqual([])
    expect(event.defaultPrevented).toBe(false)
  })

  it('syncs head metadata and JSON-LD on SPA navigation', async () => {
    const harness = createHarness({ path: '/' })
    await harness.boot()
    const { env } = harness.imports
    expect(harness.doc.head.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(1)

    const aboutDoc = harness.pages.get('/about')!
    aboutDoc.title = 'About Title'
    aboutDoc.head
      .querySelector('meta[name="description"]')
      ?.setAttribute('content', 'About description')
    aboutDoc.head
      .querySelector('link[rel="canonical"]')
      ?.setAttribute('href', 'https://example.test/about')

    const about = harness.write('/about')
    env.dom_apply_route(about.ptr, about.len, 1)
    await harness.flush()

    expect(harness.doc.title).toBe('About Title')
    expect(
      harness.doc.head.querySelector('meta[name="description"]')?.getAttribute('content')
    ).toBe('About description')
    expect(harness.doc.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://example.test/about'
    )
    expect(harness.doc.head.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(0)

    const home = harness.write('/')
    env.dom_apply_route(home.ptr, home.len, 0)
    await harness.flush()
    const ld = harness.doc.head.querySelectorAll('script[type="application/ld+json"]')
    expect(ld).toHaveLength(1)
    expect(ld[0].textContent).toBe('{"@type":"VideoObject"}')
  })

  it('copies fetched shell and route markup instead of hardcoding it', async () => {
    const harness = createHarness({ path: '/' })
    await harness.boot()
    const { env } = harness.imports

    const aboutDoc = harness.pages.get('/about')!
    aboutDoc.getElementById('home-left')!.setAttribute('class', 'custom-detail-left')
    const bg = aboutDoc.getElementById('capsules-bg')!
    bg.setAttribute('class', 'custom-capsules-detail')
    bg.setAttribute('data-nav-state', 'detail')
    aboutDoc.querySelector('a[data-nav-link="/about"]')!.setAttribute('class', 'custom-active')
    aboutDoc.querySelector('a[data-nav-link="/cv"]')!.setAttribute('class', 'custom-inactive')
    const sourceRoute = aboutDoc.getElementById('route-content')!
    sourceRoute.setAttribute('class', 'route-content min-h-full custom-route')
    sourceRoute.setAttribute('data-extra', 'copied-about')

    const about = harness.write('/about')
    env.dom_apply_route(about.ptr, about.len, 1)
    await harness.flush()

    expect(harness.doc.getElementById('home-left')?.getAttribute('class')).toBe(
      'custom-detail-left'
    )
    expect(harness.doc.getElementById('capsules-bg')?.getAttribute('class')).toBe(
      'custom-capsules-detail'
    )
    expect(harness.doc.getElementById('capsules-bg')?.getAttribute('data-nav-state')).toBe('detail')
    const aboutLink = harness.doc.querySelector('a[data-nav-link="/about"]')
    expect(aboutLink?.getAttribute('class')).toBe('custom-active')
    expect(aboutLink?.getAttribute('aria-current')).toBe('page')
    expect(harness.doc.querySelector('a[data-nav-link="/cv"]')?.getAttribute('class')).toBe(
      'custom-inactive'
    )

    const route = harness.doc.getElementById('route-content')
    expect(route?.getAttribute('class')).toBe('route-content min-h-full custom-route')
    expect(route?.getAttribute('data-route')).toBe('/about')
    expect(route?.getAttribute('data-extra')).toBe('copied-about')
    expect(route?.textContent).toBe('content /about')
  })

  it('resets scroll and focuses the reading pane on route change', async () => {
    const harness = createHarness({ path: '/' })
    await harness.boot()
    const main = harness.doc.getElementById('reading-main')!
    main.scrollTop = 420
    harness.doc.scrollingElement.scrollTop = 240

    const about = harness.write('/about')
    harness.imports.env.dom_apply_route(about.ptr, about.len, 1)
    await harness.flush()

    expect(main.scrollTop).toBe(0)
    expect(harness.doc.scrollingElement.scrollTop).toBe(0)
    expect(harness.window.scrollCalls).toContainEqual([0, 0])
    expect(harness.doc.activeElement).toBe(main)
  })

  it('returns focus to the contact toggle when hiding a focused menu', async () => {
    const harness = createHarness({ path: '/' })
    await harness.boot()
    const { env } = harness.imports
    const menu = harness.doc.getElementById('contact-menu')!
    const toggle = harness.doc.getElementById('contact-toggle')!
    const content = harness.doc.getElementById('contact-content')!

    env.dom_contact(1)
    expect(content.hidden).toBe(false)
    expect(menu.getAttribute('data-state')).toBe('open')
    expect(toggle.getAttribute('aria-expanded')).toBe('true')

    const socialLink = content.querySelector('a')!
    socialLink.focus()
    env.dom_contact(0)
    expect(menu.getAttribute('data-state')).toBe('closed')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(content.hidden).toBe(false)

    env.dom_contact_hide()
    expect(content.hidden).toBe(true)
    expect(harness.doc.activeElement).toBe(toggle)
    expect(menu.getAttribute('data-state')).toBe('closed')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')

    const wordmark = harness.doc.getElementById('wordmark')!
    wordmark.focus()
    env.dom_contact(1)
    env.dom_contact(0)
    env.dom_contact_hide()
    expect(harness.doc.activeElement).toBe(wordmark)
  })

  it('sets and clears data-leaving, including when applying a new route', async () => {
    const harness = createHarness({ path: '/' })
    await harness.boot()
    const { env } = harness.imports
    const route = harness.doc.getElementById('route-content')!

    env.dom_route_leaving(1)
    expect(route.dataset.leaving).toBe('true')
    env.dom_route_leaving(0)
    expect(route.dataset.leaving).toBeUndefined()

    env.dom_route_leaving(1)
    const about = harness.write('/about')
    env.dom_apply_route(about.ptr, about.len, 1)
    await harness.flush()
    expect(harness.doc.getElementById('route-content')?.dataset.leaving).toBeUndefined()
  })

  it('ignores stale route fetches and cancels in-flight fetches while leaving', async () => {
    const slowAbout = deferred()
    const delays = new Map<string, Promise<void>>([['/about', slowAbout.promise]])
    const harness = createHarness({ path: '/', delays })
    await harness.boot()
    const { env } = harness.imports

    const about = harness.write('/about')
    env.dom_apply_route(about.ptr, about.len, 1)
    const cv = harness.write('/cv')
    env.dom_apply_route(cv.ptr, cv.len, 1)
    await harness.flush()
    expect(harness.doc.getElementById('route-content')?.getAttribute('data-route')).toBe('/cv')

    slowAbout.resolve()
    await harness.flush()
    expect(harness.doc.getElementById('route-content')?.getAttribute('data-route')).toBe('/cv')

    const slowHome = deferred()
    delays.set('/', slowHome.promise)
    const home = harness.write('/')
    env.dom_apply_route(home.ptr, home.len, 0)
    env.dom_route_leaving(1)
    slowHome.resolve()
    await harness.flush()
    expect(harness.doc.getElementById('route-content')?.getAttribute('data-route')).toBe('/cv')
  })

  it('keeps dom_* bridge imports non-throwing when DOM or history calls fail', async () => {
    const harness = createHarness({ path: '/' })
    await harness.boot()
    const { env } = harness.imports
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    harness.history.throwOnWrite = true
    harness.window.matchMedia = () => {
      throw new Error('matchMedia failed')
    }

    const about = harness.write('/about')
    expect(() => env.dom_push_state(about.ptr, about.len)).not.toThrow()
    expect(() => env.dom_replace_state(about.ptr, about.len)).not.toThrow()
    expect(env.dom_reduced_motion()).toBe(0)
    expect(errorSpy).toHaveBeenCalled()
  })

  it('maps delegated clicks, Escape, and popstate to the Blood wasm exports', async () => {
    const harness = createHarness({ path: '/about' })
    await harness.boot()
    await harness.flush()

    const navClick = click(harness.doc.querySelector('a[data-nav-link="/about"]')!)
    harness.doc.dispatch('click', navClick)
    expect(harness.calls.click).toEqual([{ kind: 2, flags: 0, path: '/about' }])
    expect(navClick.defaultPrevented).toBe(true)

    const toggleEvent = click(harness.doc.getElementById('contact-toggle')!)
    harness.doc.dispatch('click', toggleEvent)
    expect(harness.calls.contactToggle).toBe(1)
    expect(toggleEvent.defaultPrevented).toBe(true)

    const escape = {
      key: 'Escape',
      defaultPrevented: false,
      isComposing: false,
      preventDefault() {
        this.defaultPrevented = true
      }
    }
    harness.window.dispatch('keydown', escape)
    expect(harness.calls.key).toEqual([1])
    expect(escape.defaultPrevented).toBe(true)

    harness.location.setPath('/cv')
    harness.window.dispatch('popstate', {})
    expect(harness.calls.popstate).toEqual(['/cv'])
  })

  it('maps wordmark, replace-nav, and left-pane clicks and ignores ineligible clicks', async () => {
    const harness = createHarness({ path: '/' })
    await harness.boot()

    const wordmarkClick = click(harness.doc.getElementById('wordmark')!)
    harness.doc.dispatch('click', wordmarkClick)
    expect(harness.calls.click).toEqual([{ kind: 1, flags: 0, path: '/' }])
    expect(wordmarkClick.defaultPrevented).toBe(true)

    const replace = el(harness.doc, 'a', { href: '/', 'data-nav-replace': 'true' })
    harness.doc.body.appendChild(replace)
    const replaceClick = click(replace)
    harness.doc.dispatch('click', replaceClick)
    expect(harness.calls.click[1]).toEqual({ kind: 2, flags: 1, path: '/' })
    expect(replaceClick.defaultPrevented).toBe(true)

    const pane = harness.doc.getElementById('home-left')!
    harness.doc.dispatch('click', click(pane))
    expect(harness.calls.click[2]).toEqual({ kind: 3, flags: 0, path: '' })
    harness.window.selection = 'selected text'
    harness.doc.dispatch('click', click(pane))
    expect(harness.calls.click).toHaveLength(3)

    const aboutLink = harness.doc.querySelector('a[data-nav-link="/about"]')!
    const ignoredLinks = [
      el(harness.doc, 'a', { href: 'https://external.test/about' }),
      el(harness.doc, 'a', { href: '/about', target: '_blank' }),
      el(harness.doc, 'a', { href: '/about', download: '' }),
      el(harness.doc, 'a', { href: '/nope' })
    ]
    const ignoredEvents = [
      click(aboutLink, { metaKey: true }),
      click(aboutLink, { ctrlKey: true }),
      click(aboutLink, { shiftKey: true }),
      click(aboutLink, { altKey: true }),
      click(aboutLink, { button: 1 }),
      ...ignoredLinks.map((target) => click(target)),
      click(harness.doc.getElementById('route-content')!)
    ]
    for (const event of ignoredEvents) {
      harness.doc.dispatch('click', event)
      expect(event.defaultPrevented).toBe(false)
    }
    expect(harness.calls.click).toHaveLength(3)
  })
})
