// Minimal browser host for the Blood capsules background.
// Renders a full-viewport, pointer-transparent canvas and forwards window
// pointer events + the DOM nav state into the Blood surface.
import { openWindow } from './window.js'
import { renderer } from './render.js'

const EV = { tick: 1, resize: 2, move: 3, key: 7, blur: 12 }
const KEY_O = 'o'.codePointAt(0)
const KEY_C = 'c'.codePointAt(0)
const reducedQuery =
  typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null

let active = null
let generation = 0
let pendingStart = null

export function start(root) {
  if (!root) return Promise.resolve(null)
  if (active) {
    if (active.root === root && root.isConnected) return Promise.resolve(active)
    active.stop()
  }
  if (pendingStart && pendingStart.generation === generation) return pendingStart.promise
  const gen = ++generation
  const promise = run(root, gen).finally(() => {
    if (pendingStart?.generation === gen) pendingStart = null
  })
  pendingStart = { generation: gen, promise }
  return promise
}

async function run(root, gen) {
  const cancelled = () => gen !== generation || !root.isConnected
  const prefersReduced = () => (reducedQuery ? reducedQuery.matches : false)

  let ui = null
  let destroyRenderer = null
  let handedOff = false
  let stopFn = null

  try {
    const canvas = root.querySelector('canvas')
    if (!canvas) return null
    const [kind, draw, destroy] = await renderer(canvas, (err) => {
      console.error('[blood]', err)
      stopFn?.()
    })
    destroyRenderer = destroy
    if (cancelled()) return null

    // Canvas2D renderer replaces the source canvas with a clone; sizing queries live nodes.
    const response = await fetch(new URL('./surface.wasm', import.meta.url))
    if (!response.ok) throw Error(`surface.wasm: HTTP ${response.status}`)
    const bytes = await response.arrayBuffer()
    if (cancelled()) return null

    const width0 = Math.max(1, root.clientWidth)
    const height0 = Math.max(1, root.clientHeight)
    ui = await openWindow(bytes, width0, height0, prefersReduced())
    if (cancelled()) return null

    let width = 0
    let height = 0
    let scale = 1
    let raf = 0
    let timer = 0
    let dead = false
    let detail = false
    let reduced = prefersReduced()
    let pointerActive = false
    let pendingMove = null
    let tickPending = false
    let lastMoveX = Number.NaN
    let lastMoveY = Number.NaN
    let controller = null
    let clockBase = 0
    const nowMs = () => performance.now() + clockBase

    const observers = []
    let resizeObserver = null
    let mutationObserver = null

    const listen = (target, type, fn, opts) => {
      if (!target) return
      target.addEventListener(type, fn, opts)
      observers.push(() => target.removeEventListener(type, fn, opts))
    }

    const clearSchedule = () => {
      if (raf) {
        cancelAnimationFrame(raf)
        raf = 0
      }
      if (timer) {
        clearTimeout(timer)
        timer = 0
      }
      tickPending = false
    }

    const stop = () => {
      if (dead) return
      dead = true
      generation++
      clearSchedule()
      pendingMove = null
      resizeObserver?.disconnect()
      mutationObserver?.disconnect()
      for (const off of observers) off()
      observers.length = 0
      try {
        ui.close()
      } catch {}
      try {
        destroyRenderer()
      } catch {}
      if (active === controller) active = null
    }
    stopFn = stop
    controller = { root, kind, stop }

    const send = (eventKind, a = 0, b = 0) => {
      if (dead) return
      if (ui.dead) {
        stop()
        return
      }
      let frame
      try {
        frame = ui.step(nowMs(), eventKind, 0, a, b)
        draw(frame, width, height, scale, { showShapes: true, showLabels: false })
      } catch (err) {
        console.error('[blood]', err)
        stop()
        return
      }
      if (frame.quit) {
        stop()
        return
      }
      applyWakeup(frame.wakeup)
    }

    const onFrame = () => {
      raf = 0
      if (dead) return
      if (pendingMove) {
        const move = pendingMove
        pendingMove = null
        if (!flushMove(move) && tickPending) send(EV.tick)
      } else if (tickPending) {
        send(EV.tick)
      }
    }

    const requestFrame = () => {
      if (dead || raf) return
      raf = requestAnimationFrame(onFrame)
    }

    const applyWakeup = (wakeup) => {
      if (dead) return
      if (timer) {
        clearTimeout(timer)
        timer = 0
      }
      tickPending = wakeup?.kind === 'now'
      if (wakeup?.kind === 'now') {
        requestFrame()
      } else if (wakeup?.kind === 'at') {
        const wait = Math.max(0, wakeup.deadline - nowMs())
        timer = setTimeout(() => {
          timer = 0
          if (dead) return
          tickPending = true
          if (pendingMove) requestFrame()
          else send(EV.tick)
        }, wait)
      }
    }

    const flushMove = (move) => {
      if (dead || !width || !height) return false
      const box = root.getBoundingClientRect()
      if (!box.width || !box.height) return false
      const x = Math.round((16 * (move.x - box.left) * width) / box.width)
      const y = Math.round((16 * (move.y - box.top) * height) / box.height)
      if (pointerActive && x === lastMoveX && y === lastMoveY) return false
      pointerActive = true
      lastMoveX = x
      lastMoveY = y
      send(EV.move, x, y)
      return true
    }

    const resize = () => {
      if (dead) return
      const nextW = root.clientWidth
      const nextH = root.clientHeight
      const dpr = Math.min(devicePixelRatio || 1, 3)
      if (!nextW || !nextH || (nextW === width && nextH === height && dpr === scale)) return
      width = nextW
      height = nextH
      scale = dpr
      for (const c of root.querySelectorAll('canvas')) {
        c.width = Math.round(width * scale)
        c.height = Math.round(height * scale)
      }
      send(EV.resize, Math.round(width * 16), Math.round(height * 16))
    }

    const isDetail = () => !!root.closest('[data-nav-state="detail"]')
    const syncDetail = () => {
      if (dead) return
      const next = isDetail()
      if (next === detail) return
      detail = next
      if (detail) {
        // CSS keeps pointer influence active while parting; only a pointer move in
        // detail deactivates it. Drop any queued move but preserve pointerActive.
        pendingMove = null
      }
      send(EV.key, detail ? KEY_O : KEY_C)
    }

    const deactivate = () => {
      if (dead) return
      pendingMove = null
      if (!pointerActive) return
      pointerActive = false
      send(EV.blur)
    }

    const onPointerMove = (e) => {
      if (dead) return
      if (reduced || isDetail()) {
        deactivate()
        return
      }
      pendingMove = { x: e.clientX, y: e.clientY }
      requestFrame()
    }

    const onPointerUp = (e) => {
      if (e.pointerType !== 'mouse') deactivate()
    }
    const onReducedChange = () => {
      reduced = prefersReduced()
      if (reduced) deactivate()
    }

    listen(window, 'pointermove', onPointerMove, { passive: true })
    listen(window, 'pointerup', onPointerUp, { passive: true })
    listen(window, 'pointercancel', onPointerUp, { passive: true })
    listen(document.documentElement, 'pointerleave', deactivate, { passive: true })
    listen(document, 'visibilitychange', deactivate, { passive: true })
    listen(window, 'blur', deactivate, { passive: true })
    listen(reducedQuery, 'change', onReducedChange)
    listen(window, 'resize', resize)

    resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(root)

    const navHost = root.closest('[data-nav-state]')
    if (navHost) {
      mutationObserver = new MutationObserver(syncDetail)
      mutationObserver.observe(navHost, { attributes: true, attributeFilter: ['data-nav-state'] })
    }

    detail = false
    const initialDetail = !!root.closest('[data-nav-state="detail"]')
    if (initialDetail) {
      // Deep links start already parted (CSS applies the detail state on first paint).
      // Prime bindings + Open in the past so the first visible frame is snapped open,
      // while normal in-page navigations still animate.
      clockBase = Math.max(0, 2001 - performance.now())
      const past = nowMs() - 2000
      try {
        ui.step(past, EV.tick, 0, 0, 0)
        ui.step(past, EV.key, 0, KEY_O, 0)
      } catch (err) {
        console.error('[blood]', err)
        stop()
        return null
      }
      detail = true
    }
    resize()
    if (dead) return null
    // Draw once before routing nav state so the first key event has bindings.
    send(EV.tick)
    if (dead) return null
    syncDetail()
    if (dead) return null

    active = controller
    handedOff = true
    return controller
  } finally {
    if (!handedOff) {
      if (ui && !ui.dead) {
        try {
          ui.close()
        } catch {}
      }
      try {
        destroyRenderer?.()
      } catch {}
    }
  }
}

function boot() {
  const root = document.getElementById('blood-surface')
  if (!root) return
  start(root).catch((err) => console.error('[blood]', err))
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true })
  } else {
    boot()
  }
  window.addEventListener('blood:start', boot)
  window.addEventListener('blood:stop', () => {
    if (active) active.stop()
    else generation++
  })
}
