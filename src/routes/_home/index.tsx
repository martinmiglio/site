import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/_home/')({
  component: RouteComponent
})

function RouteComponent() {
  return null // The layout owns the home view; this route only marks the index.
}
