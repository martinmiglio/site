import {
  createFileRoute,
  Outlet,
  useLocation,
  useNavigate,
  useRouter
} from '@tanstack/react-router'
import { type ComponentType, Suspense, useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import HomePage from '@/pages/home'

const DETAIL_PATHS = new Set(['/about', '/cv'])
const PANE_FADE_MS = 150

export const Route = createFileRoute('/_home')({
  component: RouteComponent
})

function RouteComponent() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const router = useRouter()
  const isDetail = DETAIL_PATHS.has(pathname)
  const paneRef = useRef<HTMLDivElement>(null)

  // `/` renders nothing through the Outlet, so keep the last reading page for
  // the exit fade instead of swapping in an empty pane. The page module is
  // already loaded by the time it has rendered, so this adds no eager import.
  const lastPage = useRef<ComponentType | null>(null)
  useEffect(() => {
    if (!isDetail) return
    const routeId = pathname === '/about' ? '/_home/about' : '/_home/cv'
    lastPage.current = (router.routesById[routeId]?.options.component as ComponentType) ?? null
  }, [isDetail, pathname, router])

  const [paneMounted, setPaneMounted] = useState(isDetail)
  const [paneVisible, setPaneVisible] = useState(isDetail)

  useEffect(() => {
    if (isDetail) {
      setPaneMounted(true)
      // Enter on the next frame so there is a starting point for the fade.
      const frame = requestAnimationFrame(() => setPaneVisible(true))
      return () => cancelAnimationFrame(frame)
    }

    setPaneVisible(false)
    const timer = window.setTimeout(() => setPaneMounted(false), PANE_FADE_MS)
    return () => window.clearTimeout(timer)
  }, [isDetail])

  // Each reading page starts at its own top, desktop pane and mobile page alike.
  useEffect(() => {
    if (!isDetail) return
    paneRef.current?.scrollTo({ top: 0 })
    window.scrollTo({ top: 0 })
  }, [isDetail, pathname, paneMounted])

  // Escape mirrors the current-section shortcut in the menu.
  useEffect(() => {
    if (!isDetail) return

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      navigate({ to: '/', startTransition: true })
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isDetail, navigate])

  const LastPage = lastPage.current

  return (
    <>
      <HomePage detail={isDetail} />
      {paneMounted && (
        <div
          ref={paneRef}
          aria-hidden={!isDetail}
          inert={!isDetail}
          className={cn(
            'min-h-dvh w-full bg-white/35 transition-opacity duration-150 ease-out motion-reduce:transition-none',
            'md:fixed md:inset-y-0 md:right-0 md:z-10 md:h-dvh md:min-h-0 md:w-1/2 md:overflow-y-auto md:overflow-x-hidden md:border-theme-300/60 md:border-l',
            paneVisible ? 'opacity-100' : 'opacity-0',
            !isDetail && 'max-md:hidden md:pointer-events-none'
          )}
        >
          <Suspense fallback={null}>
            {isDetail ? <Outlet /> : LastPage ? <LastPage /> : null}
          </Suspense>
        </div>
      )}
    </>
  )
}
