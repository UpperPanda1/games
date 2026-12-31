import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'

const PUBLIC = fileURLToPath(new URL('public', import.meta.url))
/** Read by servers and robots, not by the app. */
const NOT_FOR_THE_APP = new Set(['_headers', 'robots.txt'])

/** Builds sw.js and gives it the list of files to keep, and a version that changes with them. */
export function precache(): Plugin {
  return {
    name: 'precache',
    apply: 'build',
    enforce: 'post',
    applyToEnvironment: (environment) => environment.name === 'client',
    buildStart() {
      this.emitFile({ type: 'chunk', id: 'sw/sw.ts', fileName: 'sw.js' })
    },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const worker = bundle['sw.js']
        if (worker?.type !== 'chunk') throw new Error('The service worker was not built')
        const hash = createHash('sha256')
        const files = ['/']
        for (const [name, file] of Object.entries(bundle)) {
          if (name === 'sw.js' || name.startsWith('.')) continue
          hash.update(name)
          if (name === 'index.html' && file.type === 'asset') hash.update(file.source)
          // Fonts for rare letters load when a name needs them.
          else if (!/-(latin-ext|extra)-/.test(name)) files.push(`/${name}`)
        }
        for (const name of readdirSync(PUBLIC)) {
          // The headers are stored together with the files, so they count as a change too.
          hash.update(readFileSync(`${PUBLIC}/${name}`))
          if (!NOT_FOR_THE_APP.has(name)) files.push(`/${name}`)
        }
        worker.code = worker.code
          .replace('__FILES__', JSON.stringify(files))
          .replace('__VERSION__', JSON.stringify(hash.digest('hex').slice(0, 12)))
      },
    },
  }
}
