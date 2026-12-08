import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { resumePdfPlugin } from './resume/vite-plugin'
import { staticMarkdownPlugin } from './src/lib/markdown/vite-plugin'

const siteUrl = (process.env.VITE_SITE_URL?.trim() || 'https://martinmiglio.dev').replace(
  /\/+$/,
  ''
)

export default defineConfig({
  plugins: [
    resumePdfPlugin(),
    staticMarkdownPlugin(),
    tanstackStart({
      customViteReactPlugin: true,
      // Explicit indexable pages: keep non-page files (e.g. /resume.pdf) out of
      // the prerender output, the sitemap, and therefore search results.
      pages: [
        { path: '/' },
        { path: '/about' },
        { path: '/cv' },
        // Served by Cloudflare's `404-page` asset handling for unmatched paths;
        // prerendered to /404.html so it stays out of the sitemap and routes.
        {
          path: '/404',
          prerender: { enabled: true, outputPath: '/404.html' },
          sitemap: { exclude: true }
        }
      ],
      prerender: {
        enabled: true,
        autoSubfolderIndex: true,
        crawlLinks: false
      },
      sitemap: {
        enabled: true,
        host: siteUrl
      }
    }),
    tailwindcss(),
    viteReact()
  ],
  resolve: {
    tsconfigPaths: true
  }
})
