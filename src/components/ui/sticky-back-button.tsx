import { Link } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'

export function StickyBackButton() {
  return (
    <div className="sticky top-0 z-20 -mx-6 -mt-4 mb-6 flex h-14 items-center bg-theme-50 pr-4 pl-6 after:absolute after:inset-x-0 after:top-full after:h-4 after:bg-linear-to-b after:from-theme-50 after:to-transparent sm:-mx-8 sm:pl-8 md:hidden">
      <Link
        to="/"
        replace
        data-umami-event="Back to Home Clicked"
        aria-label="Back to Home"
        className="pebble group flex h-12 w-12 items-center overflow-hidden rounded-full pr-4 pl-[14px] font-semibold text-[12px] text-theme-800 uppercase tracking-[0.22em] outline-none transition-[width,transform] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] hover:w-36 focus-visible:w-36 active:scale-[0.96]"
      >
        <ArrowLeft
          strokeWidth={2.25}
          className="h-5 w-5 shrink-0 text-theme-700 transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-x-[1px] group-focus-visible:-translate-x-[1px]"
        />
        <span className="ml-4 whitespace-nowrap opacity-0 transition-opacity duration-300 delay-100 group-hover:opacity-100 group-focus-visible:opacity-100">
          Home
        </span>
      </Link>
    </div>
  )
}
