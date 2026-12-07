import { StickyBackButton } from '@/components/ui/sticky-back-button'
import { RESUME_DATA } from '@/data/resume-data'

export default function AboutPage() {
  return (
    <div id="page">
      {/* The 72px wordmark's cap sits 12px below its box, so the pane starts at
          72px (pt-18) to put the first line's cap on the same optical top. */}
      <div className="mx-auto w-full max-w-4xl px-6 pt-4 pb-16 sm:px-8 md:pt-18 md:pr-12 md:pb-16">
        {/* Sticky Back Button */}
        <StickyBackButton />
        {/* Page Title */}
        <h1 className="font-bold text-2xl text-theme-800 tracking-tight max-md:mb-6 sm:text-3xl md:sr-only">
          ABOUT
        </h1>

        {/* Bio Content */}
        <div className="space-y-6 text-lg text-theme-700 leading-relaxed">
          {/* Short Bio */}
          <p className="font-medium text-theme-800 text-xl">{RESUME_DATA.about}</p>

          {/* Detailed Summary */}
          <p className="text-base">{RESUME_DATA.summary}</p>

          {/* Location */}
          <div className="pt-4">
            <p className="text-sm text-theme-600">
              <a
                href={RESUME_DATA.locationLink}
                target="_blank"
                className="transition-colors duration-200 hover:text-theme-500"
              >
                {RESUME_DATA.location}
              </a>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
