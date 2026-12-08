import { createFileRoute, Outlet } from '@tanstack/react-router'
import { ReadingPane } from '@/components/layout/ReadingPane'

export const Route = createFileRoute('/_home')({
  component: RouteComponent
})

function RouteComponent() {
  return (
    <ReadingPane>
      <Outlet />
    </ReadingPane>
  )
}
