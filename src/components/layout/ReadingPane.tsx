import { useLocation, useNavigate, useRouter } from '@tanstack/react-router'
import { type ReactNode, Suspense, useCallback, useEffect, useEffectEvent, useState } from 'react'

const CONTENT_EXIT_MS = 140

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export function useReadingPane(returnFocusId?: string) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const router = useRouter()
  const isOpen = pathname !== '/'
  const [leavingFrom, setLeavingFrom] = useState<string | null>(null)
  const leaving = leavingFrom === pathname

  const close = useCallback(async () => {
    if (!isOpen || leavingFrom !== null) return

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
    if (returnFocusId) {
      requestAnimationFrame(() => document.getElementById(returnFocusId)?.focus())
    }
  }, [isOpen, leavingFrom, navigate, pathname, returnFocusId, router])

  const onEscape = useEffectEvent(() => {
    void close()
  })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      if (document.querySelector('[data-state="open"]')) return
      onEscape()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return { isOpen, leaving, pathname, close }
}

interface ReadingPaneProps {
  routeKey: string
  leaving: boolean
  children: ReactNode
}

export function ReadingPane({ routeKey, leaving, children }: ReadingPaneProps) {
  const attachSurface = useCallback((surface: HTMLDivElement | null) => {
    if (!surface || surface.dataset.route === '/') return
    surface.closest('main')?.focus({ preventScroll: true })
  }, [])

  return (
    <div className="h-full md:h-dvh">
      <main
        tabIndex={-1}
        className="h-full outline-none [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-theme-300 [&::-webkit-scrollbar-track]:bg-transparent md:h-full md:overflow-y-auto"
      >
        <div
          key={routeKey}
          ref={attachSurface}
          data-route={routeKey}
          data-leaving={leaving}
          className="route-content min-h-full"
        >
          <Suspense fallback={null}>{children}</Suspense>
        </div>
      </main>
    </div>
  )
}
