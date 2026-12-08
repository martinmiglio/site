import { Globe } from 'lucide-react'
import { StickyBackButton } from '@/components/ui/sticky-back-button'
import { RESUME_DATA } from '@/data/resume-data'

export default function AboutPage() {
  return (
    <div id="page">
      {/* The 72px wordmark's cap sits 12px below its box, so the pane starts at
          72px (pt-18) to put the first line's cap on the same optical top. */}
      <div className="mx-auto w-full max-w-4xl px-6 pt-4 pb-16 sm:px-8 md:pt-18 md:pr-12 md:pb-16">
        <StickyBackButton />
        <section className="space-y-8">
          <h1 className="font-bold text-2xl text-theme-800 tracking-tight max-md:mb-6 sm:text-3xl md:sr-only">
            ABOUT
          </h1>

          <div>
            <h2 className="mb-2 font-bold text-2xl text-theme-800">{RESUME_DATA.name}</h2>
            <p className="mb-4 text-lg text-theme-700">{RESUME_DATA.about}</p>
            <p className="items-center text-theme-600">
              <a
                className="inline-flex gap-x-1.5 align-baseline leading-none transition-colors duration-200 hover:text-theme-500"
                href={RESUME_DATA.locationLink}
                target="_blank"
                rel="noopener"
              >
                <Globe className="h-4 w-4" />
                {RESUME_DATA.location}
              </a>
            </p>
          </div>

          <section className="flex min-h-0 flex-col gap-y-4">
            <h2 className="font-bold text-2xl text-theme-800">About</h2>
            <p className="text-lg text-theme-700 leading-relaxed">{RESUME_DATA.summary}</p>
          </section>
        </section>
      </div>
    </div>
  )
}
