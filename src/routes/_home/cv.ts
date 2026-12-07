import { createFileRoute } from '@tanstack/react-router'
import { pageSeo } from '@/lib/seo'
import CVPage from '@/pages/cv'

export const Route = createFileRoute('/_home/cv')({
  head: () =>
    pageSeo({
      title: 'Experience',
      description:
        "Martin Miglio's work experience, education, projects, and skills — the full CV of a full-stack developer.",
      path: '/cv'
    }),
  component: CVPage
})
