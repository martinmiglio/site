import { Link, useLocation } from '@tanstack/react-router'
import { ArrowUpRight } from 'lucide-react'
import type { MouseEvent, ReactNode } from 'react'
import ContactMenu from '@/components/ContactMenu'
import { cn } from '@/lib/utils'

const PAGE_LINKS = [
  { to: '/about', label: 'ABOUT', event: 'Home Bio Link Clicked' },
  { to: '/cv', label: 'EXPERIENCE', event: 'Home CV Link Clicked' }
] as const

/** Focus target when a reading pane closes (Escape or the back pill). */
export const WORDMARK_ID = 'wordmark'

interface HomePageProps {
  children?: ReactNode
  /** Hide the nav column on small screens so the right pane can own the page. */
  hideNav?: boolean
  /** Leave the reading pane gracefully instead of switching routes instantly. */
  onNavigateHome?: () => void
}

function isPlainClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
}

export default function HomePage({ children, hideNav, onNavigateHome }: HomePageProps) {
  const { pathname } = useLocation()
  const isHome = pathname === '/'

  // Clicking the wordmark from a reading page (or the already-active nav link)
  // returns home rather than re-entering the page you are already on.
  const onHomeClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return
    if (isHome) {
      event.preventDefault()
      return
    }
    if (!onNavigateHome) return
    event.preventDefault()
    onNavigateHome()
  }

  // Anywhere blank on the left half closes the reading pane on desktop. Links,
  // buttons and text selections are left alone so the nav keeps working.
  const onLeftPaneClick = (event: MouseEvent<HTMLDivElement>) => {
    if (isHome || !onNavigateHome) return
    const target = event.target as Element | null
    if (target?.closest('a, button, input, select, textarea, [role="button"]')) return
    if (window.getSelection()?.toString()) return
    onNavigateHome()
  }

  return (
    <div className="flex h-full grow items-start">
      {/* Left Side - Menu */}
      {/* Escape is the keyboard path home, so this click target needs no key handler. */}
      {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
      <div
        onClick={onLeftPaneClick}
        className={cn(
          'flex w-1/2 cursor-default flex-col justify-center px-8 py-16',
          // Reading routes stretch the column to the full pane so the whole
          // left half is a click-to-close target without moving the nav.
          hideNav && 'hidden h-full md:flex md:h-dvh md:justify-start'
        )}
      >
        {/* Main Title */}
        <h1 className="mb-12 font-extrabold text-5xl text-theme-950 sm:text-6xl md:text-7xl">
          <Link
            to="/"
            id={WORDMARK_ID}
            onClick={onHomeClick}
            aria-current={isHome ? 'page' : undefined}
            className="block w-fit"
          >
            <span className="animate-shine bg-linear-to-r from-35% from-theme-500 via-theme-300 to-65% to-theme-500 bg-clip-text fill-mode-forwards text-transparent">
              MARTIN
            </span>
          </Link>
        </h1>

        {/* Navigation Links */}
        <nav className="mb-8 flex flex-col gap-4">
          {PAGE_LINKS.map((link) => {
            const isActive = pathname === link.to

            return (
              <Link
                key={link.to}
                to={link.to}
                preload="render"
                startTransition
                aria-current={isActive ? 'page' : undefined}
                onClick={(event) => {
                  if (!isActive || !isPlainClick(event) || !onNavigateHome) return
                  event.preventDefault()
                  onNavigateHome()
                }}
                className={cn(
                  'w-fit text-left font-bold text-2xl transition-colors duration-200 hover:text-theme-500',
                  isActive ? 'text-theme-500' : 'text-theme-700'
                )}
                data-umami-event={link.event}
              >
                {link.label}
              </Link>
            )
          })}
          <a
            href="https://github.com/martinmiglio"
            target="_blank"
            className="inline-flex w-fit items-center gap-1 font-bold text-2xl text-theme-700 transition-colors duration-200 hover:text-theme-500"
            data-umami-event="Home Projects Link Clicked"
            rel="noopener"
          >
            PROJECTS
            <ArrowUpRight aria-hidden="true" strokeWidth={2.5} className="h-6 w-6 shrink-0" />
          </a>
          <ContactMenu />
        </nav>

        {/* Small Caption */}
        <p className="max-w-sm text-sm text-theme-600">
          Full-stack developer building intuitive web applications
        </p>
      </div>

      {/* Right Side - Reading pane (the capsules show through it on the landing page).
          It is its own width container: pages inside query the pane, not the viewport. */}
      <div className="relative min-w-0 flex-1 md:w-1/2 md:flex-none md:[container-type:inline-size]">
        {children}
      </div>
    </div>
  )
}
