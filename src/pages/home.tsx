import { Link, useLocation, useNavigate } from '@tanstack/react-router'
import type { MouseEvent } from 'react'
import ContactMenu from '@/components/ContactMenu'
import { cn } from '@/lib/utils'

const HOME_LINKS = [
  { to: '/about', label: 'ABOUT', event: 'Home Bio Link Clicked' },
  { to: '/cv', label: 'EXPERIENCE', event: 'Home CV Link Clicked' }
] as const

interface HomePageProps {
  /** Hides the menu on small screens while a reading pane is open. */
  detail?: boolean
}

export default function HomePage({ detail = false }: HomePageProps) {
  const { pathname } = useLocation()
  const navigate = useNavigate()

  // Re-selecting the current section is a shortcut back to the index view.
  const handleNavClick = (to: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (pathname !== to || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    navigate({ to: '/', startTransition: true })
  }

  return (
    <div className={cn('flex h-full grow', detail && 'max-md:hidden')}>
      {/* Left Side - Menu */}
      <div className="flex w-1/2 flex-col justify-center px-8 py-16">
        {/* Main Title */}
        <h1 className="mb-12 font-extrabold text-5xl text-theme-950 sm:text-6xl md:text-7xl">
          <Link to="/" aria-label="Martin Miglio, home">
            <span className="animate-shine bg-linear-to-r from-35% from-theme-500 via-theme-300 to-65% to-theme-500 bg-clip-text fill-mode-forwards text-transparent">
              MARTIN
            </span>
          </Link>
        </h1>

        {/* Navigation Links */}
        <nav className="mb-8 flex flex-col gap-4">
          {HOME_LINKS.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              preload="render"
              startTransition
              onClick={handleNavClick(link.to)}
              className={cn(
                'w-fit transform text-left font-bold text-2xl text-theme-700 transition-colors duration-200 hover:scale-105 hover:text-theme-500',
                pathname === link.to && 'text-theme-500'
              )}
              data-umami-event={link.event}
            >
              {link.label}
            </Link>
          ))}
          <a
            href="https://github.com/martinmiglio"
            target="_blank"
            className="w-fit transform font-bold text-2xl text-theme-700 transition-colors duration-200 hover:scale-105 hover:text-theme-500"
            data-umami-event="Home GitHub Link Clicked"
            rel="noopener"
          >
            GITHUB
          </a>
          <ContactMenu />
        </nav>

        {/* Small Caption */}
        <p className="max-w-sm text-sm text-theme-600">
          Full-stack developer building intuitive web applications
        </p>
      </div>

      {/* Right Side - Background Area */}
      <div className="relative w-1/2">
        {/* This area will be filled by the background component */}
      </div>
    </div>
  )
}
