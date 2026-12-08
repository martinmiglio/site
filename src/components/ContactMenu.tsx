import { useEffect, useState } from 'react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { socialBarData } from '@/data/social-bar'

const ANIMATION_CLASSES = [
  'animate-slide-in-1',
  'animate-slide-in-2',
  'animate-slide-in-3',
  'animate-slide-in-4',
  'animate-slide-in-5'
]

export default function ContactMenu() {
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen])

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen} className="w-fit">
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="w-fit font-bold text-2xl text-theme-700 transition-colors duration-200 hover:text-theme-500"
          data-umami-event="Home Contact Menu Toggled"
        >
          CONTACT
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="collapsible-content overflow-hidden">
        {/* Spacing lives inside the clipped container so it collapses with the height. */}
        <div className="pt-4">
          <div className="flex flex-col gap-3 border-theme-200 border-l-2 pl-4">
            {socialBarData.map((social, index) => {
              const Icon = social.icon

              return (
                <a
                  key={social.name}
                  href={social.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${social.name} ${social.link}`}
                  data-umami-event={`Contact Menu Social Link Clicked: ${social.name}`}
                  className={`flex w-fit items-center gap-3 font-medium text-lg text-theme-600 transition-colors duration-200 hover:text-theme-500 ${isOpen ? ANIMATION_CLASSES[index] || 'animate-slide-in-5' : ''}`}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  <span>{social.name}</span>
                </a>
              )
            })}
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
