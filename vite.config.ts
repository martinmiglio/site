import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { resumePdfPlugin } from './resume/vite-plugin'

export default defineConfig({
  plugins: [
    resumePdfPlugin(),
    tanstackStart({
      customViteReactPlugin: true,
      // Explicit indexable pages: keep non-page files (e.g. /resume.pdf) out of
      // the prerender output, the sitemap, and therefore search results.
      pages: [{ path: '/' }, { path: '/about' }, { path: '/cv' }],
      prerender: {
        enabled: true,
        autoSubfolderIndex: true,
        crawlLinks: false
      },
      sitemap: {
        enabled: true,
        host: 'https://martinmiglio.dev'
      }
    }),
    tailwindcss(),
    viteReact()
  ],
  resolve: {
    tsconfigPaths: true
  }
})
