import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import type { Plugin } from 'vite'
import { MARKDOWN_OUTPUTS } from './render'

/**
 * Writes the plain-Markdown mirrors (`public/*.md`, `public/llms*.txt`) before
 * Vite copies `public/` into the build, so they ship as static assets and are
 * also served by the dev server. Nothing renders at request time.
 *
 * Mirrors `resume/vite-plugin.ts`: run once per process, strict during builds
 * and best-effort in dev so a bad edit surfaces without killing `vite dev`.
 */
export function staticMarkdownPlugin(): Plugin {
  let root = process.cwd()
  let ran = false

  function render(strict: boolean) {
    try {
      for (const [file, render] of Object.entries(MARKDOWN_OUTPUTS)) {
        const target = resolve(root, 'public', file)
        mkdirSync(dirname(target), { recursive: true })
        writeFileSync(target, render(), 'utf8')
      }
      console.log(
        `[static-markdown] wrote ${Object.keys(MARKDOWN_OUTPUTS).length} files to public/`
      )
    } catch (err) {
      if (strict) throw err
      console.warn('[static-markdown]', err)
    }
  }

  function runOnce(strict: boolean) {
    if (ran) return
    ran = true
    render(strict)
  }

  return {
    name: 'static-markdown',
    configResolved(config) {
      root = config.root
    },
    buildStart() {
      runOnce(true)
    },
    configureServer() {
      setImmediate(() => {
        runOnce(false)
      })
    }
  }
}
