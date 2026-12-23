import { afterEach, describe, expect, it, vi } from 'vitest'

class FakeStyle {
  private props = new Map<string, string>()

  setProperty(name: string, value: string): void {
    this.props.set(name, value)
  }

  removeProperty(name: string): string {
    const old = this.props.get(name) ?? ''
    this.props.delete(name)
    return old
  }

  getPropertyValue(name: string): string {
    return this.props.get(name) ?? ''
  }

  clone(): FakeStyle {
    const copy = new FakeStyle()
    for (const [key, value] of this.props) copy.props.set(key, value)
    return copy
  }
}

function camelToKebab(value: string): string {
  return value.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
}

class FakeElement {
  readonly tagName: string
  readonly ownerDocument: FakeDocument
  parentNode: FakeElement | null = null
  children: FakeElement[] = []
  readonly attributes = new Map<string, string>()
  readonly style = new FakeStyle()
  hidden = false
  scrollTop = 0
  scrollHeight = 120
  href = ''
  textContent = ''
  readonly dataset: Record<string, string>
  readonly classList: {
    add: (...names: string[]) => void
    remove: (...names: string[]) => void
    toggle: (name: string, force?: boolean) => boolean
    contains: (name: string) => boolean
  }

  constructor(doc: FakeDocument, tagName: string) {
    this.ownerDocument = doc
    this.tagName = tagName.toLowerCase()
    this.dataset = new Proxy<Record<string, string>>(
      {},
      {
        get: (_target, prop) => {
          if (typeof prop !== 'string') return undefined
          return this.attributes.get(`data-${camelToKebab(prop)}`)
        },
        set: (_target, prop, value) => {
          if (typeof prop !== 'string') return false
          this.attributes.set(`data-${camelToKebab(prop)}`, String(value))
          return true
        },
        deleteProperty: (_target, prop) => {
          if (typeof prop !== 'string') return false
          this.attributes.delete(`data-${camelToKebab(prop)}`)
          return true
        }
      }
    )
    this.classList = {
      add: (...names) => {
        const set = new Set(this.classNames())
        for (const name of names) set.add(name)
        this.setAttribute('class', [...set].join(' '))
      },
      remove: (...names) => {
        const drop = new Set(names)
        this.setAttribute(
          'class',
          this.classNames()
            .filter((name) => !drop.has(name))
            .join(' ')
        )
      },
      toggle: (name, force) => {
        const has = this.classNames().includes(name)
        const want = force === undefined ? !has : force
        if (want) this.classList.add(name)
        else this.classList.remove(name)
        return want
      },
      contains: (name) => this.classNames().includes(name)
    }
  }

  private classNames(): string[] {
    return (this.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)
  }

  get id(): string {
    return this.getAttribute('id') ?? ''
  }

  set id(value: string) {
    this.setAttribute('id', value)
  }

  get className(): string {
    return this.getAttribute('class') ?? ''
  }

  set className(value: string) {
    this.setAttribute('class', value)
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name)
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value)
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name)
  }

  appendChild(child: FakeElement): FakeElement {
    if (child.parentNode) child.remove()
    child.parentNode = this
    this.children.push(child)
    return child
  }

  remove(): void {
    if (!this.parentNode) return
    const siblings = this.parentNode.children
    const index = siblings.indexOf(this)
    if (index >= 0) siblings.splice(index, 1)
    this.parentNode = null
  }

  replaceWith(replacement: FakeElement): void {
    if (!this.parentNode) return
    const siblings = this.parentNode.children
    const index = siblings.indexOf(this)
    if (index < 0) return
    if (replacement.parentNode) replacement.remove()
    replacement.parentNode = this.parentNode
    siblings[index] = replacement
    this.parentNode = null
  }

  contains(node: FakeElement | null): boolean {
    let current = node
    while (current) {
      if (current === this) return true
      current = current.parentNode
    }
    return false
  }

  focus(_options?: FocusOptions): void {
    this.ownerDocument.activeElement = this
  }

  descendants(): FakeElement[] {
    const out: FakeElement[] = []
    const walk = (node: FakeElement) => {
      for (const child of node.children) {
        out.push(child)
        walk(child)
      }
    }
    walk(this)
    return out
  }

  matchesSimple(selector: string): boolean {
    const match = selector.match(
      /^([a-z0-9]*)(?:#([A-Za-z0-9_-]+))?(?:\[([A-Za-z0-9_-]+)(?:="([^"]*)")?\])?$/i
    )
    if (!match) return false
    const [, tag, id, attr, attrValue] = match
    if (tag && this.tagName !== tag.toLowerCase()) return false
    if (id && this.id !== id) return false
    if (attr) {
      if (!this.hasAttribute(attr)) return false
      if (attrValue !== undefined && this.getAttribute(attr) !== attrValue) return false
    }
    return Boolean(tag || id || attr)
  }

  matches(selector: string): boolean {
    return selector
      .split(',')
      .map((part) => part.trim())
      .some((part) => part && this.matchesSimple(part))
  }

  closest(selector: string): FakeElement | null {
    if (this.matches(selector)) return this
    let current = this.parentNode
    while (current) {
      if (current.matches(selector)) return current
      current = current.parentNode
    }
    return null
  }

  querySelectorAll(selector: string): FakeElement[] {
    return this.descendants().filter((node) => node.matches(selector))
  }

  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null
  }

  clone(ownerDocument: FakeDocument): FakeElement {
    const copy = new FakeElement(ownerDocument, this.tagName)
    for (const [key, value] of this.attributes) copy.attributes.set(key, value)
    for (const [key, value] of this.style['props']) copy.style.setProperty(key, value)
    copy.hidden = this.hidden
    copy.scrollTop = this.scrollTop
    copy.scrollHeight = this.scrollHeight
    copy.href = this.href
    copy.textContent = this.textContent
    copy.children = this.children.map((child) => {
      const childCopy = child.clone(ownerDocument)
      childCopy.parentNode = copy
      return childCopy
    })
    return copy
  }
}

class FakeDocument {
  title = ''
  readyState = 'complete'
  activeElement: FakeElement | null = null
  readonly root = new FakeElement(this, 'html')
  readonly head = new FakeElement(this, 'head')
  readonly body = new FakeElement(this, 'body')
  readonly scrollingElement = new FakeElement(this, 'html')
  private readonly listeners = new Map<string, Set<(event: unknown) => void>>()

  constructor() {
    this.root.appendChild(this.head)
    this.root.appendChild(this.body)
  }

  getElementById(id: string): FakeElement | null {
    return this.root.descendants().find((node) => node.id === id) ?? null
  }

  querySelectorAll(selector: string): FakeElement[] {
    return this.root.descendants().filter((node) => node.matches(selector))
  }

  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null
  }

  createElement(tagName: string): FakeElement {
    return new FakeElement(this, tagName)
  }

  importNode(node: FakeElement, deep: boolean): FakeElement {
    const copy = node.clone(this)
    if (!deep) copy.children = []
    return copy
  }

  addEventListener(type: string, listener: (event: unknown) => void): void {
    let set = this.listeners.get(type)
    if (!set) {
      set = new Set()
      this.listeners.set(type, set)
    }
    set.add(listener)
  }

  removeEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.get(type)?.delete(listener)
  }

  dispatch(type: string, event: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event)
  }
}

class FakeWindow {
  readonly listeners = new Map<string, Set<(event: unknown) => void>>()
  readonly timers = new Map<number, () => void>()
  readonly scrollCalls: Array<[number, number]> = []
  reducedMotion = false
  selection = ''
  private nextTimerId = 1
  matchMedia = (query: string): MediaQueryList =>
    ({ matches: this.reducedMotion && query.includes('reduce') }) as MediaQueryList
  getSelection = (): Selection => ({ toString: () => this.selection }) as unknown as Selection
  scrollTo = (x: number, y: number): void => {
    this.scrollCalls.push([x, y])
  }

  setTimeout(handler: () => void, _timeout?: number): number {
    const id = this.nextTimerId++
    this.timers.set(id, handler)
    return id
  }

  clearTimeout(id: number): void {
    this.timers.delete(id)
  }

  addEventListener(type: string, listener: (event: unknown) => void): void {
    let set = this.listeners.get(type)
    if (!set) {
      set = new Set()
      this.listeners.set(type, set)
    }
    set.add(listener)
  }

  removeEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.get(type)?.delete(listener)
  }

  dispatch(type: string, event: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event)
  }
}

class FakeLocation {
  origin = 'https://example.test'
  pathname = '/'
  hrefValue = 'https://example.test/'
  readonly assigned: string[] = []
  reloads = 0

  get href(): string {
    return this.hrefValue
  }

  set href(value: string) {
    this.assigned.push(value)
    this.hrefValue = value
  }

  setPath(path: string): void {
    this.pathname = path
    this.hrefValue = `${this.origin}${path}`
  }

  reload(): void {
    this.reloads += 1
  }
}

class FakeHistory {
  readonly pushes: string[] = []
  readonly replaces: string[] = []
  throwOnWrite = false

  pushState(_data: unknown, _unused: string, url?: string | URL | null): void {
    if (this.throwOnWrite) throw new Error('history blocked')
    this.pushes.push(String(url))
  }

  replaceState(_data: unknown, _unused: string, url?: string | URL | null): void {
    if (this.throwOnWrite) throw new Error('history blocked')
    this.replaces.push(String(url))
  }
}

type FakeResponse = {
  ok: boolean
  status: number
  text: () => Promise<string>
  arrayBuffer: () => Promise<ArrayBuffer>
  clone: () => FakeResponse
}

function pageResponse(path: string): FakeResponse {
  const make = (): FakeResponse => ({
    ok: true,
    status: 200,
    text: async () => `DOC:${path}`,
    arrayBuffer: async () => new Uint8Array([0, 97, 115, 109]).buffer,
    clone: () => make()
  })
  return make()
}

function wasmResponse(): FakeResponse {
  const make = (): FakeResponse => ({
    ok: true,
    status: 200,
    text: async () => '',
    arrayBuffer: async () => new Uint8Array([0, 97, 115, 109]).buffer,
    clone: () => make()
  })
  return make()
}

function link(doc: FakeDocument, href: string, attrs: Record<string, string> = {}): FakeElement {
  const anchor = doc.createElement('a')
  anchor.setAttribute('href', href)
  anchor.href = href.startsWith('http') ? href : `https://example.test${href}`
  for (const [key, value] of Object.entries(attrs)) anchor.setAttribute(key, value)
  return anchor
}

type PageOptions = {
  homeLeftClass?: string
  capsulesClass?: string
  navState?: string
  navAboutClass?: string
  navCvClass?: string
  navAboutCurrent?: boolean
  navCvCurrent?: boolean
  wordmarkCurrent?: boolean
  title?: string
  description?: string
  canonical?: string
  jsonLd?: string
  routeClass?: string
  routeExtra?: string
}

function makePageDoc(path: string, options: PageOptions = {}): FakeDocument {
  const doc = new FakeDocument()
  const detail = path !== '/'
  doc.title = options.title ?? `Title ${path}`
  doc.head.appendChild(doc.createElement('meta'))
  const description = doc.head.querySelector('meta')!
  description.setAttribute('name', 'description')
  description.setAttribute('content', options.description ?? `Description ${path}`)
  for (const [key, kind] of [
    ['og:title', 'property'],
    ['og:description', 'property'],
    ['og:url', 'property'],
    ['twitter:title', 'name'],
    ['twitter:description', 'name']
  ] as const) {
    const meta = doc.createElement('meta')
    meta.setAttribute(kind, key)
    meta.setAttribute('content', `${key} ${path}`)
    doc.head.appendChild(meta)
  }
  const canonical = doc.createElement('link')
  canonical.setAttribute('rel', 'canonical')
  canonical.setAttribute('href', options.canonical ?? `https://example.test${path}`)
  doc.head.appendChild(canonical)
  if (options.jsonLd) {
    const script = doc.createElement('script')
    script.setAttribute('type', 'application/ld+json')
    script.textContent = options.jsonLd
    doc.head.appendChild(script)
  }

  const bg = doc.createElement('div')
  bg.id = 'capsules-bg'
  bg.setAttribute(
    'class',
    options.capsulesClass ?? (detail ? 'capsules-detail md:z-20' : 'capsules-home')
  )
  bg.setAttribute('data-nav-state', options.navState ?? (detail ? 'detail' : 'home'))
  doc.body.appendChild(bg)

  const left = doc.createElement('div')
  left.id = 'home-left'
  left.setAttribute('class', options.homeLeftClass ?? (detail ? 'detail-left' : 'home-left'))
  doc.body.appendChild(left)

  const wordmark = link(doc, '/', { id: 'wordmark', class: 'wordmark' })
  if (options.wordmarkCurrent ?? !detail) wordmark.setAttribute('aria-current', 'page')
  left.appendChild(wordmark)

  const about = link(doc, '/about', {
    'data-nav-link': '/about',
    class: options.navAboutClass ?? (detail ? 'inactive-nav' : 'inactive-nav')
  })
  if (options.navAboutCurrent ?? path === '/about') about.setAttribute('aria-current', 'page')
  left.appendChild(about)
  const cv = link(doc, '/cv', {
    'data-nav-link': '/cv',
    class: options.navCvClass ?? 'inactive-nav'
  })
  if (options.navCvCurrent ?? path === '/cv') cv.setAttribute('aria-current', 'page')
  left.appendChild(cv)

  const menu = doc.createElement('div')
  menu.id = 'contact-menu'
  menu.setAttribute('class', 'w-fit')
  menu.setAttribute('data-state', 'closed')
  left.appendChild(menu)
  const toggle = doc.createElement('button')
  toggle.id = 'contact-toggle'
  toggle.setAttribute('aria-expanded', 'false')
  toggle.setAttribute('aria-controls', 'contact-content')
  menu.appendChild(toggle)
  const content = doc.createElement('div')
  content.id = 'contact-content'
  content.setAttribute('class', 'collapsible-content overflow-hidden')
  content.hidden = true
  content.scrollHeight = 140
  menu.appendChild(content)
  const social = link(doc, 'https://github.com/example', {
    class: 'social-link',
    target: '_blank'
  })
  content.appendChild(social)
  const socialTwo = link(doc, 'https://linkedin.com/in/example', {
    class: 'social-link',
    target: '_blank'
  })
  content.appendChild(socialTwo)

  const reading = doc.createElement('main')
  reading.id = 'reading-main'
  reading.setAttribute('tabindex', '-1')
  doc.body.appendChild(reading)
  const route = doc.createElement('div')
  route.id = 'route-content'
  route.setAttribute('class', options.routeClass ?? 'route-content min-h-full')
  route.setAttribute('data-route', path)
  if (options.routeExtra) route.setAttribute('data-extra', options.routeExtra)
  route.textContent = `content ${path}`
  reading.appendChild(route)

  return doc
}

function make404Doc(): FakeDocument {
  const doc = new FakeDocument()
  doc.title = 'Page Not Found'
  return doc
}

type HarnessOptions = {
  path?: string
  reducedMotion?: boolean
  pages?: Map<string, FakeDocument>
  delays?: Map<string, Promise<void>>
  streamingFails?: boolean
}

type WasmImportsShape = {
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

function createHarness(options: HarnessOptions = {}) {
  const path = options.path ?? '/'
  const pages = options.pages ?? new Map<string, FakeDocument>()
  if (!pages.has('/')) {
    pages.set('/', makePageDoc('/', { jsonLd: '{"@type":"VideoObject"}', routeExtra: 'home' }))
  }
  if (!pages.has('/about')) pages.set('/about', makePageDoc('/about', { routeExtra: 'about' }))
  if (!pages.has('/cv')) pages.set('/cv', makePageDoc('/cv', { routeExtra: 'cv' }))
  if (!pages.has('/404')) pages.set('/404', make404Doc())

  const doc = makePageDoc(path, path === '/' ? { jsonLd: '{"@type":"VideoObject"}' } : {})
  const window = new FakeWindow()
  window.reducedMotion = options.reducedMotion ?? false
  const location = new FakeLocation()
  location.setPath(path)
  const history = new FakeHistory()
  const fetchCalls: string[] = []
  const decoder = new TextDecoder()

  const memory = new WebAssembly.Memory({ initial: 1 })
  const calls = {
    mount: [] as Array<{ path: string; shell: number }>,
    click: [] as Array<{ kind: number; flags: number; path: string }>,
    contactToggle: 0,
    key: [] as number[],
    timer: [] as Array<{ kind: number; token: number }>,
    popstate: [] as string[],
    unmount: [] as bigint[]
  }
  let imports: WasmImportsShape | null = null

  const read = (ptr: number, len: number): string =>
    len === 0 ? '' : decoder.decode(new Uint8Array(memory.buffer, ptr, len))

  const exports = {
    memory,
    blood_alloc: (_size: number, _align: number): number => 1024,
    blood_free: (_ptr: number, _size: number): void => {},
    mount: (ptr: number, len: number, shell: number): bigint => {
      calls.mount.push({ path: read(ptr, len), shell })
      return 1n
    },
    click: (_handle: bigint, kind: number, flags: number, ptr: number, len: number): number => {
      calls.click.push({ kind, flags, path: read(ptr, len) })
      return 1
    },
    contact_toggle: (_handle: bigint): number => {
      calls.contactToggle += 1
      return 1
    },
    key: (_handle: bigint, code: number): number => {
      calls.key.push(code)
      return 1
    },
    timer: (_handle: bigint, kind: number, token: number): number => {
      calls.timer.push({ kind, token })
      return 1
    },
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
    imports = importsObject as WasmImportsShape
    return {
      module: {} as WebAssembly.Module,
      instance: { exports } as unknown as WebAssembly.Instance
    }
  }

  vi.spyOn(WebAssembly, 'instantiate').mockImplementation((async (
    _bytes: unknown,
    importsObject?: unknown
  ) => instantiated(importsObject)) as unknown as typeof WebAssembly.instantiate)
  const streamingSpy = vi.spyOn(WebAssembly, 'instantiateStreaming')
  if (options.streamingFails) {
    streamingSpy.mockRejectedValue(new TypeError('streaming failed'))
  } else {
    streamingSpy.mockImplementation((async (_source: unknown, importsObject?: unknown) =>
      instantiated(importsObject)) as unknown as typeof WebAssembly.instantiateStreaming)
  }

  vi.stubGlobal('document', doc as unknown as Document)
  vi.stubGlobal('window', window as unknown as Window)
  vi.stubGlobal('location', location as unknown as Location)
  vi.stubGlobal('history', history as unknown as History)
  vi.stubGlobal('Element', FakeElement as unknown as typeof Element)
  vi.stubGlobal('DOMParser', FakeDOMParser as unknown as typeof DOMParser)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      const pathname = new URL(url, 'https://example.test').pathname
      fetchCalls.push(pathname)
      if (pathname === '/blood-ui/ui.wasm') return wasmResponse() as unknown as Response
      const delay = options.delays?.get(pathname)
      if (delay) await delay
      const page = pages.get(pathname)
      if (!page) {
        return {
          ok: false,
          status: 404,
          text: async () => '',
          arrayBuffer: async () => new ArrayBuffer(0),
          clone: () => ({}) as FakeResponse
        } as unknown as Response
      }
      return pageResponse(pathname) as unknown as Response
    })
  )

  function FakeDOMParser(): void {
    // Constructor replacement; instances are built with Object.create below.
  }
  FakeDOMParser.prototype.parseFromString = function parseFromString(html: string): FakeDocument {
    const page = pages.get(html.replace(/^DOC:/, ''))
    if (!page) throw new Error(`Unknown fake document: ${html}`)
    return page
  }

  return {
    doc,
    window,
    location,
    history,
    pages,
    fetchCalls,
    calls,
    memory,
    get imports(): WasmImportsShape {
      if (!imports) throw new Error('wasm imports not captured')
      return imports
    },
    hasImports(): boolean {
      return imports !== null
    },
    write(text: string): { ptr: number; len: number } {
      const bytes = new TextEncoder().encode(text)
      if (bytes.length === 0) return { ptr: 0, len: 0 }
      const ptr = 1024
      new Uint8Array(memory.buffer, ptr, bytes.length).set(bytes)
      return { ptr, len: bytes.length }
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

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void
  const promise = new Promise<void>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('runtime bridge', () => {
  it('boots with instantiateStreaming, skips home prefetch on home, and wires pagehide teardown', async () => {
    const harness = createHarness({ path: '/' })
    await harness.boot()
    expect(harness.calls.mount).toEqual([{ path: '/', shell: 1 }])
    expect(harness.fetchCalls).toEqual(['/blood-ui/ui.wasm'])
    expect(harness.hasImports()).toBe(true)

    const { env } = harness.imports
    env.dom_schedule(2, 350, 1)
    expect(harness.window.timers.size).toBe(1)

    // bfcache pagehide keeps the state and listeners alive.
    harness.window.dispatch('pagehide', { persisted: true })
    expect(harness.calls.unmount).toEqual([])
    expect(harness.window.timers.size).toBe(1)

    harness.window.dispatch('pagehide', { persisted: false })
    expect(harness.calls.unmount).toEqual([1n])
    expect(harness.window.timers.size).toBe(0)

    const clickEvent = {
      button: 0,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true
      },
      target: harness.doc.getElementById('wordmark')
    }
    harness.doc.dispatch('click', clickEvent)
    expect(harness.calls.click).toEqual([])
    expect(clickEvent.defaultPrevented).toBe(false)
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

  it('syncs head metadata and JSON-LD on SPA navigation', async () => {
    const harness = createHarness({ path: '/' })
    await harness.boot()
    const { env } = harness.imports

    expect(harness.doc.head.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(1)

    const aboutDoc = harness.pages.get('/about')!
    aboutDoc.title = 'About Title'
    const aboutDescription = aboutDoc.head.querySelector('meta[name="description"]')
    aboutDescription?.setAttribute('content', 'About description')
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

  it('copies fetched route and shell markup instead of hardcoding classes', async () => {
    const harness = createHarness({ path: '/' })
    await harness.boot()
    const { env } = harness.imports

    const aboutDoc = harness.pages.get('/about')!
    const aboutShell = makePageDoc('/about', {
      homeLeftClass: 'custom-detail-left',
      capsulesClass: 'custom-capsules-detail',
      navState: 'detail',
      navAboutClass: 'custom-active',
      navAboutCurrent: true,
      navCvClass: 'custom-inactive',
      routeClass: 'route-content min-h-full custom-route',
      routeExtra: 'copied-about'
    })
    aboutDoc.body.remove()
    aboutDoc.root.appendChild(aboutShell.body)
    aboutDoc.head.replaceWith(aboutShell.head)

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
    expect(harness.doc.querySelector('a[data-nav-link="/about"]')?.getAttribute('class')).toBe(
      'custom-active'
    )
    expect(
      harness.doc.querySelector('a[data-nav-link="/about"]')?.getAttribute('aria-current')
    ).toBe('page')
    expect(harness.doc.querySelector('a[data-nav-link="/cv"]')?.getAttribute('class')).toBe(
      'custom-inactive'
    )

    const route = harness.doc.getElementById('route-content')
    expect(route?.getAttribute('class')).toBe('route-content min-h-full custom-route')
    expect(route?.getAttribute('data-route')).toBe('/about')
    expect(route?.getAttribute('data-extra')).toBe('copied-about')
    expect(route?.textContent).toBe('content /about')
  })

  it('resets both reading-main and window/document scroll on route change', async () => {
    const harness = createHarness({ path: '/' })
    await harness.boot()
    const { env } = harness.imports
    const main = harness.doc.getElementById('reading-main')!
    main.scrollTop = 420
    harness.doc.scrollingElement.scrollTop = 240

    const about = harness.write('/about')
    env.dom_apply_route(about.ptr, about.len, 1)
    await harness.flush()

    expect(main.scrollTop).toBe(0)
    expect(harness.doc.scrollingElement.scrollTop).toBe(0)
    expect(harness.window.scrollCalls).toContainEqual([0, 0])
    expect(harness.doc.activeElement).toBe(main)
  })

  it('returns focus to the contact toggle when hiding a focused contact menu', async () => {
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
    expect(content.getAttribute('style')).toBeNull()

    const link = content.querySelector('a')!
    link.focus()
    expect(harness.doc.activeElement).toBe(link)

    env.dom_contact(0)
    expect(menu.getAttribute('data-state')).toBe('closed')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(content.hidden).toBe(false)

    env.dom_contact_hide()
    expect(content.hidden).toBe(true)
    expect(harness.doc.activeElement).toBe(toggle)
    expect(menu.getAttribute('data-state')).toBe('closed')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
  })

  it('does not steal focus when hiding the contact menu from outside content', async () => {
    const harness = createHarness({ path: '/' })
    await harness.boot()
    const { env } = harness.imports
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

    const slowAgain = deferred()
    delays.set('/about', slowAgain.promise)
    const aboutAgain = harness.write('/about')
    env.dom_apply_route(aboutAgain.ptr, aboutAgain.len, 1)
    env.dom_route_leaving(1)
    slowAgain.resolve()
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

    const aboutLink = harness.doc.querySelector('a[data-nav-link="/about"]')!
    const clickEvent = {
      button: 0,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true
      },
      target: aboutLink
    }
    harness.doc.dispatch('click', clickEvent)
    expect(harness.calls.click).toEqual([{ kind: 2, flags: 0, path: '/about' }])
    expect(clickEvent.defaultPrevented).toBe(true)

    const toggle = harness.doc.getElementById('contact-toggle')!
    const toggleEvent = {
      ...clickEvent,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true
      },
      target: toggle
    }
    harness.doc.dispatch('click', toggleEvent)
    expect(harness.calls.contactToggle).toBe(1)
    expect(toggleEvent.defaultPrevented).toBe(true)

    const escapeEvent = {
      key: 'Escape',
      defaultPrevented: false,
      isComposing: false,
      preventDefault() {
        this.defaultPrevented = true
      }
    }
    harness.window.dispatch('keydown', escapeEvent)
    expect(harness.calls.key).toEqual([1])
    expect(escapeEvent.defaultPrevented).toBe(true)

    harness.location.setPath('/cv')
    harness.window.dispatch('popstate', {})
    expect(harness.calls.popstate).toEqual(['/cv'])
  })
})
