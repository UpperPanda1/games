import { existsSync, readFileSync, writeFileSync } from 'node:fs'

/** Adds to .dev.vars what the example has and it lacks. Changes nothing that is there. */
const file = new URL('../apps/api/.dev.vars', import.meta.url)
const example = readFileSync(new URL('../apps/api/.dev.vars.example', import.meta.url), 'utf8')
const own = existsSync(file) ? readFileSync(file, 'utf8') : ''
const missing = example
  .split('\n')
  .filter((line) => /^\w+=/.test(line) && !new RegExp(`^${line.split('=')[0]}=`, 'm').test(own))
if (missing.length > 0) writeFileSync(file, `${own.trimEnd()}\n${missing.join('\n')}\n`.trimStart())
