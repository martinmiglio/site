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
  // The landing page is the nav column; the empty right pane lets the capsules show.
  return null
}
