import { createFileRoute, Outlet } from '@tanstack/react-router'
import { ReadingPane, useReadingPane } from '@/components/layout/ReadingPane'
import HomePage, { WORDMARK_ID } from '@/pages/home'

export const Route = createFileRoute('/_home')({
  component: RouteComponent
})

function RouteComponent() {
  const { isOpen, leaving, pathname, close } = useReadingPane(WORDMARK_ID)

  return (
    <HomePage hideNav={isOpen} onNavigateHome={close}>
      <ReadingPane routeKey={pathname} leaving={leaving}>
        <Outlet />
      </ReadingPane>
    </HomePage>
  )
}
