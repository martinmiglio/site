import { createFileRoute } from '@tanstack/react-router'
import { pageSeo } from '@/lib/seo'

export const Route = createFileRoute('/_home/')({
  head: () =>
    pageSeo({
      title: 'Full-Stack Developer',
      description:
        'Martin Miglio is a full-stack developer building intuitive web applications. Explore his background, experience, and selected projects.',
      path: '/'
    }),
  component: RouteComponent
})

function RouteComponent() {
  return null // SheetPage is closed on index
}
