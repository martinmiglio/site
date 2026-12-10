/// <reference types="vite/client" />

import { createRootRoute, HeadContent, Outlet, Scripts, useMatches } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import appCss from '@/assets/index.css?url'
import CapsulesBackground from '@/components/backgrounds/CapsulesBackground'
import { SITE_URL } from '@/lib/site'
import { videoObject } from '@/lib/video-object'
import NotFoundPage from '@/pages/404'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      {
        title: 'Martin Miglio'
      },
      {
        charSet: 'utf-8'
      },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1.0'
      },
      {
        name: 'description',
        content: "Martin Miglio's Site"
      },
      {
        name: 'keywords',
        content: 'Martin Miglio, Site, Software Engineer, Web Developer'
      },
      {
        name: 'creator',
        content: 'Martin Miglio'
      },
      {
        property: 'og:title',
        content: 'Martin Miglio'
      },
      {
        property: 'og:description',
        content: "Martin Miglio's Site"
      },
      {
        property: 'og:site_name',
        content: 'Martin Miglio'
      },
      {
        property: 'og:image',
        content: `${SITE_URL}/opengraph.png?v2`
      },
      {
        property: 'og:image:type',
        content: 'image/png'
      },
      {
        property: 'og:image:width',
        content: '1200'
      },
      {
        property: 'og:image:height',
        content: '630'
      },
      {
        property: 'og:image:alt',
        content: 'Martin Miglio, Product Engineer, beside seven green capsule columns'
      },
      {
        property: 'og:type',
        content: 'video.other'
      },
      {
        property: 'og:video',
        content: `${SITE_URL}/og-video.mp4?v1`
      },
      {
        property: 'og:video:url',
        content: `${SITE_URL}/og-video.mp4?v1`
      },
      {
        property: 'og:video:secure_url',
        content: `${SITE_URL}/og-video.mp4?v1`
      },
      {
        property: 'og:video:type',
        content: 'video/mp4'
      },
      {
        property: 'og:video:width',
        content: '1200'
      },
      {
        property: 'og:video:height',
        content: '630'
      },
      {
        name: 'twitter:card',
        content: 'summary_large_image'
      },
      {
        name: 'twitter:title',
        content: 'Martin Miglio'
      },
      {
        name: 'twitter:description',
        content: "Martin Miglio's Site"
      },
      {
        name: 'twitter:image',
        content: `${SITE_URL}/opengraph.png?v2`
      },
      {
        name: 'twitter:image:alt',
        content: 'Martin Miglio, Product Engineer, beside seven green capsule columns'
      }
    ],
    links: [
      {
        rel: 'icon',
        href: '/favicon.ico?v1'
      },
      {
        rel: 'preconnect',
        href: 'https://analytics.martinmiglio.dev'
      },
      { rel: 'stylesheet', href: appCss }
    ]
  }),
  component: RootComponent,
  notFoundComponent: NotFoundPage
})

function RootComponent() {
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  )
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  const matches = useMatches()
  const capsulesOpen = matches.some(
    (m) => m.routeId.startsWith('/_home/') && m.routeId !== '/_home/'
  )
  const isHome = !capsulesOpen && matches.some((m) => m.routeId === '/_home/')

  return (
    <html lang="en">
      <head>
        <HeadContent />
        {isHome && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(videoObject) }}
          />
        )}
        <script
          async
          src="https://analytics.martinmiglio.dev/script.js"
          data-website-id="6b71e8bb-208f-4cce-a1a7-10802153c6cc"
          data-domains="martinmiglio.dev,www.martinmiglio.dev"
        />
        <script
          defer
          src="https://analytics.martinmiglio.dev/recorder.js"
          data-website-id="6b71e8bb-208f-4cce-a1a7-10802153c6cc"
        />
      </head>
      <body className="bg-theme-50 font-sans antialiased">
        <CapsulesBackground open={capsulesOpen} />
        {children}
        <Scripts />
      </body>
    </html>
  )
}
