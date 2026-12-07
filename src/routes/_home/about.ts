import { createFileRoute } from '@tanstack/react-router'
import { pageSeo } from '@/lib/seo'
import AboutPage from '@/pages/about'

export const Route = createFileRoute('/_home/about')({
  head: () =>
    pageSeo({
      title: 'About',
      description:
        'About Martin Miglio: a full-stack developer focused on building intuitive, reliable web applications with modern tooling.',
      path: '/about'
    }),
  component: AboutPage
})
