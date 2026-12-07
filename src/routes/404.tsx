import { createFileRoute } from '@tanstack/react-router'
import NotFoundPage from '@/pages/404'

export const Route = createFileRoute('/404')({
  head: () => ({
    meta: [
      { title: 'Page Not Found | Martin Miglio' },
      // Not an indexable page — keep it out of search results.
      { name: 'robots', content: 'noindex' }
    ]
  }),
  component: NotFoundPage
})
