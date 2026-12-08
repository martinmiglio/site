import {
  createFileRoute,
  Outlet,
  useLocation,
  useNavigate,
  useRouter
} from '@tanstack/react-router'
import { Suspense, useCallback, useEffect, useEffectEvent, useState } from 'react'
import HomePage, { WORDMARK_ID } from '@/pages/home'

export const Route = createFileRoute('/_home')({
  component: RouteComponent
})

const CONTENT_EXIT_MS = 140

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function RouteComponent() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const router = useRouter()
  const isHome = pathname === '/'
  const [leavingFrom, setLeavingFrom] = useState<string | null>(null)
  const leaving = leavingFrom === pathname

  const goHome = useCallback(async () => {
    if (isHome || leavingFrom !== null) return

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!reduceMotion) {
      setLeavingFrom(pathname)
      await wait(CONTENT_EXIT_MS)
    }

    if (router.state.location.pathname !== pathname) {
      setLeavingFrom(null)
      return
    }

    try {
      await navigate({ to: '/', replace: true })
    } catch {}
    setLeavingFrom(null)
    requestAnimationFrame(() => document.getElementById(WORDMARK_ID)?.focus())
  }, [isHome, leavingFrom, navigate, pathname, router])

  const onEscape = useEffectEvent(() => {
    void goHome()
  })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      if ((event.target as Element | null)?.closest('[data-state="open"]')) return
      onEscape()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const attachSurface = useCallback((surface: HTMLDivElement | null) => {
    if (!surface || surface.dataset.route === '/') return
    surface.closest('main')?.focus({ preventScroll: true })
  }, [])

  return (
    <HomePage hideNav={!isHome} onNavigateHome={goHome}>
      <div className="h-full md:h-dvh">
        <main
          tabIndex={-1}
          className="h-full outline-none [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-theme-300 [&::-webkit-scrollbar-track]:bg-transparent md:h-full md:overflow-y-auto"
        >
          <div
            key={pathname}
            ref={attachSurface}
            data-route={pathname}
            data-leaving={leaving}
            className="route-content min-h-full"
          >
            <Suspense fallback={null}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    </HomePage>
  )
}
