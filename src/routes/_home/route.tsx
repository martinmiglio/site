import { createFileRoute, Outlet, useLocation, useNavigate } from '@tanstack/react-router'
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import HomePage, { WORDMARK_ID } from '@/pages/home'

export const Route = createFileRoute('/_home')({
  component: RouteComponent
})

/** Matches the `.route-content` exit transition in index.css. */
const CONTENT_EXIT_MS = 140

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function RouteComponent() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const isHome = pathname === '/'
  const paneRef = useRef<HTMLElement>(null)
  const leavingRef = useRef(false)
  const exitFromRef = useRef(pathname)
  const exitTimerRef = useRef<number | null>(null)
  const restoreFocusRef = useRef(false)
  const [leaving, setLeaving] = useState(false)

  // Returning home is a two-step: fade the reading pane out, then switch
  // routes, so the capsules slide back in behind a clean surface.
  const goHome = useCallback(() => {
    if (pathname === '/' || leavingRef.current) return

    leavingRef.current = true
    restoreFocusRef.current = true
    if (prefersReducedMotion()) {
      navigate({ to: '/' })
      leavingRef.current = false
      return
    }

    exitFromRef.current = pathname
    setLeaving(true)
    exitTimerRef.current = window.setTimeout(() => {
      exitTimerRef.current = null
      navigate({ to: '/' })
    }, CONTENT_EXIT_MS)
  }, [navigate, pathname])

  // Any route change settles a pending exit; the timer only exists to reach /.
  useEffect(() => {
    if (!leavingRef.current || pathname === exitFromRef.current) return

    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current)
      exitTimerRef.current = null
    }
    leavingRef.current = false
    setLeaving(false)
  }, [pathname])

  useEffect(
    () => () => {
      if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current)
    },
    []
  )

  useEffect(() => {
    if (isHome) return

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      goHome()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [goHome, isHome])

  // Focus follows the pane: entering a reading route lands on its content, and
  // closing it (Escape, back pill, wordmark) returns to the MARTIN link so
  // keyboard users are not dropped at the top of the document.
  useEffect(() => {
    if (!isHome) {
      paneRef.current?.focus({ preventScroll: true })
      return
    }
    if (!restoreFocusRef.current) return

    restoreFocusRef.current = false
    const frame = requestAnimationFrame(() => document.getElementById(WORDMARK_ID)?.focus())
    return () => cancelAnimationFrame(frame)
  }, [isHome, pathname])

  // The reading pane, not the window, owns the scroll on desktop; small screens
  // scroll the document, so reset that too.
  useEffect(() => {
    if (isHome) return

    paneRef.current?.scrollTo({ top: 0 })
    if (window.matchMedia('(max-width: 767px)').matches) window.scrollTo({ top: 0 })
  }, [isHome, pathname])

  return (
    <HomePage hideNav={!isHome} onNavigateHome={goHome}>
      <div className="h-full md:h-dvh">
        <main
          ref={paneRef}
          tabIndex={-1}
          className="h-full outline-none [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-theme-300 [&::-webkit-scrollbar-track]:bg-transparent md:h-full md:overflow-y-auto"
        >
          <div key={pathname} className="route-content min-h-full" data-leaving={leaving}>
            <Suspense fallback={null}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    </HomePage>
  )
}
