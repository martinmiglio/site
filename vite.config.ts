import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import { resumePdfPlugin } from './resume/vite-plugin'
import { bloodSitePlugin } from './src/blood-site/vite-plugin'
import { staticMarkdownPlugin } from './src/lib/markdown/vite-plugin'

export default defineConfig({
  appType: 'mpa',
  plugins: [resumePdfPlugin(), staticMarkdownPlugin(), bloodSitePlugin(), tailwindcss()],
  resolve: {
    tsconfigPaths: true
  },
  build: {
    outDir: 'dist/client',
    emptyOutDir: true,
    manifest: true,
    rolldownOptions: {
      input: fileURLToPath(new URL('./src/blood-site/client.ts', import.meta.url))
    }
  }
})
