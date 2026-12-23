import { useRouterState } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import type React from 'react'

type Tone = 'light' | 'mid' | 'deep' | 'accent'
type Column = {
  id: string
  setpointY: number
  gapSize: number
  tone: Tone
  desktopOnly?: boolean
}

const COLUMNS: Column[] = [
  { id: 'c0', setpointY: 0.28, gapSize: 0.05, tone: 'light', desktopOnly: true },
  { id: 'c1', setpointY: 0.62, gapSize: 0.07, tone: 'mid', desktopOnly: true },
  { id: 'c2', setpointY: 0.38, gapSize: 0.06, tone: 'deep', desktopOnly: true },
  { id: 'c3', setpointY: 0.55, gapSize: 0.08, tone: 'accent', desktopOnly: true },
  { id: 'c4', setpointY: 0.42, gapSize: 0.05, tone: 'light' },
  { id: 'c5', setpointY: 0.7, gapSize: 0.07, tone: 'mid' },
  { id: 'c6', setpointY: 0.33, gapSize: 0.06, tone: 'accent' }
]

// Desktop-only columns are display:none on mobile, so their -1 mobile index is never read.
const COLUMN_INDICES: { desktopIndex: number; mobileIndex: number }[] = (() => {
  let mobile = 0
  return COLUMNS.map((c, i) => ({
    desktopIndex: i,
    mobileIndex: c.desktopOnly ? -1 : mobile++
  }))
})()

const attachStage = (stage: HTMLDivElement | null) => {
  if (!stage) return

  let rafHandle = 0
  let updatePending = false
  let pointerClientX = 0
  let pointerClientY = 0
  // The stage is positioned in viewport percentages, so its rect only shifts on resize.
  let stageRect = stage.getBoundingClientRect()
  let lastActive = ''
  let lastX = Number.NaN
  let lastY = Number.NaN

  const refreshStageRect = () => {
    const rect = stage.getBoundingClientRect()
    if (rect.width && rect.height) stageRect = rect
  }

  const commit = () => {
    updatePending = false
    if (stageRect.width === 0 || stageRect.height === 0) return
    const relX = (pointerClientX - stageRect.left) / stageRect.width
    const relY = (pointerClientY - stageRect.top) / stageRect.height
    const inRange = relY >= 0 && relY <= 1
    if (inRange) {
      const nextX = Math.round(relX * 1000) / 1000
      const nextY = Math.round(Math.max(0.01, Math.min(0.87, relY)) * 1000) / 1000
      if (nextX !== lastX) {
        lastX = nextX
        stage.style.setProperty('--pointer-x', String(nextX))
      }
      if (nextY !== lastY) {
        lastY = nextY
        stage.style.setProperty('--pointer-y', String(nextY))
      }
    }
    const nextActive = inRange ? '1' : '0'
    if (nextActive !== lastActive) {
      lastActive = nextActive
      stage.style.setProperty('--active', nextActive)
    }
  }

  const scheduleCommit = () => {
    if (!updatePending) {
      updatePending = true
      rafHandle = requestAnimationFrame(commit)
    }
  }

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  const onPointerMove = (e: PointerEvent) => {
    if (reduceMotion.matches || stage.closest('[data-nav-state="detail"]')) {
      deactivate()
      return
    }
    if (stageRect.width === 0 || stageRect.height === 0) refreshStageRect()
    pointerClientX = e.clientX
    pointerClientY = e.clientY
    scheduleCommit()
  }

  const deactivate = () => {
    if (lastActive !== '0') {
      lastActive = '0'
      stage.style.setProperty('--active', '0')
    }
  }

  // Mouse button release leaves the cursor in place; only touch/pen lift deactivates.
  const deactivateOnTouchOrPenRelease = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') deactivate()
  }

  window.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('pointerup', deactivateOnTouchOrPenRelease, { passive: true })
  window.addEventListener('pointercancel', deactivateOnTouchOrPenRelease, { passive: true })
  window.addEventListener('resize', refreshStageRect)
  document.documentElement.addEventListener('pointerleave', deactivate, { passive: true })
  document.addEventListener('visibilitychange', deactivate, { passive: true })
  window.addEventListener('blur', deactivate, { passive: true })

  return () => {
    cancelAnimationFrame(rafHandle)
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', deactivateOnTouchOrPenRelease)
    window.removeEventListener('pointercancel', deactivateOnTouchOrPenRelease)
    window.removeEventListener('resize', refreshStageRect)
    document.documentElement.removeEventListener('pointerleave', deactivate)
    document.removeEventListener('visibilitychange', deactivate)
    window.removeEventListener('blur', deactivate)
  }
}

type BloodHandle = {
  stop: () => void
}

type BloodHostModule = {
  start: (root: HTMLElement) => Promise<BloodHandle | null>
}

// Build the URL at runtime so Vite dev does not resolve `/blood/host.js` to the
// source file in blood/ instead of the static asset in public/blood/.
const bloodHostUrl = () => new URL('/blood/host.js', window.location.origin).href

// The host is a static ES module that only evaluates once per URL. Importing it
// here (instead of appending a script tag) lets remounts call its exported
// start() again, and serialising teardown prevents a remount from starting a
// second surface while the previous one is still stopping.
let pendingTeardown: Promise<void> = Promise.resolve()

export default function CapsulesBackground({ open = false }: { open?: boolean }) {
  const [useBlood, setUseBlood] = useState(import.meta.env.VITE_BLOOD_BG === '1')
  const [hostReady, setHostReady] = useState(false)
  const surfaceRef = useRef<HTMLDivElement>(null)
  const searchStr = useRouterState({ select: (state) => state.location.searchStr })

  useEffect(() => {
    if (new URLSearchParams(searchStr).get('blood') === '1') setUseBlood(true)
  }, [searchStr])

  useEffect(() => {
    if (!useBlood) return
    setHostReady(false)
    let cancelled = false
    let pending: Promise<BloodHandle | null> | null = null
    let handle: BloodHandle | null = null

    const run = async () => {
      // Import while the surface has no #blood-surface id so the host's own
      // boot() is a no-op; we start it explicitly against our ref below.
      if (document.readyState === 'loading') {
        await new Promise<void>((resolve) => {
          document.addEventListener('DOMContentLoaded', () => resolve(), { once: true })
        })
      }
      if (cancelled) return
      const mod = (await import(/* @vite-ignore */ bloodHostUrl())) as BloodHostModule
      if (cancelled) return
      await pendingTeardown
      if (cancelled) return
      const root = surfaceRef.current
      if (!root) return
      setHostReady(true)
      pending = mod.start(root)
      const started = await pending
      if (!started) {
        if (!cancelled) setHostReady(false)
        return
      }
      if (cancelled) {
        started.stop()
        return
      }
      handle = started
    }

    run().catch((err) => {
      console.error('[blood]', err)
      if (!cancelled) {
        setHostReady(false)
        setUseBlood(false)
      }
    })

    return () => {
      cancelled = true
      window.dispatchEvent(new Event('blood:stop'))
      const stop = async () => {
        const started = pending ? await pending.catch(() => null) : handle
        started?.stop()
        handle = null
      }
      pendingTeardown = stop()
    }
  }, [useBlood])

  return (
    <div
      className={`pointer-events-none fixed inset-0 overflow-hidden ${
        open ? '-z-50 md:z-20' : '-z-50'
      }`}
      aria-hidden="true"
      data-nav-state={open ? 'detail' : 'home'}
    >
      {useBlood ? (
        <div
          ref={surfaceRef}
          id={hostReady ? 'blood-surface' : undefined}
          className="blood-capsules absolute inset-0"
        >
          <canvas id="blood-back" />
        </div>
      ) : (
        <div
          ref={attachStage}
          className="capsules-stage absolute top-[-8%] right-[-8%] bottom-[-8%] left-[45%] flex gap-[1.5%] md:right-auto md:bottom-auto md:left-[40%] md:h-[116%] md:w-[76%]"
        >
          {COLUMNS.map((c, i) => {
            const { desktopIndex, mobileIndex } = COLUMN_INDICES[i]
            return (
              <div
                key={c.id}
                data-tone={c.tone}
                className={`capsules-col ${c.desktopOnly ? 'hidden md:block' : ''}`}
                style={
                  {
                    '--column-index-desktop': desktopIndex,
                    '--column-index-mobile': mobileIndex,
                    '--setpoint': c.setpointY,
                    '--gap-size': c.gapSize
                  } as React.CSSProperties
                }
              >
                <div className="capsules-pill capsules-pill--top" />
                <div className="capsules-pill capsules-pill--bottom" />
              </div>
            )
          })}
        </div>
      )}

      <div className="capsules-wash capsules-wash--desktop" />
      <div className="capsules-wash capsules-wash--mobile md:hidden" />
    </div>
  )
}
