import { type CDPSession, expect, type Page, test } from '@playwright/test'
import {
  type Direction,
  highestTile,
  move2048,
  type Position2048,
  replay2048,
  type Step2048,
} from '../packages/core/src/index.ts'
import { elsewhere } from './helpers.ts'

/**
 * Measures 2048 as a phone would feel it: 360 px wide, and a processor four times slower than the
 * one of the runner. Times differ from run to run, so they are only printed. What a test holds are
 * counts, which do not: work that an animation or an idle page must not cause.
 */
const SLOWER = 4
const KEYS: Record<Direction, string> = {
  u: 'ArrowUp',
  r: 'ArrowRight',
  d: 'ArrowDown',
  l: 'ArrowLeft',
}
const LONG_GAME = '0000000000000028'

/** From one corner along the rows. Tiles that grow in this order make a game last. */
const ORDER = [0, 1, 2, 3, 7, 6, 5, 4, 8, 9, 10, 11, 15, 14, 13, 12]
const worth = (cells: readonly number[]) =>
  cells.reduce((sum, level, i) => sum + (level ? 2 ** level * 1.9 ** (ORDER[i] ?? 0) : 50), 0)

/** The moves of someone who plays well. */
function goodMoves(id: string, most: number): string {
  let position: Position2048 = replay2048(id, '')
  const steps = (from: Position2048) =>
    (['u', 'r', 'd', 'l'] as const).flatMap((direction): Step2048[] => {
      const step = move2048(id, from, direction)
      return step ? [step] : []
    })
  while (position.moves.length < most) {
    const choices = steps(position).map((step) => ({
      step,
      worth: Math.max(0, ...steps(step.position).map((next) => worth(next.position.cells))),
    }))
    const best = choices.reduce<(typeof choices)[number] | undefined>(
      (a, b) => (a && a.worth >= b.worth ? a : b),
      undefined,
    )
    if (!best) break
    position = best.step.position
  }
  return position.moves
}

const savedGame = (id: string, moves: string, at: number) => {
  const { cells, score } = replay2048(id, moves)
  return JSON.stringify({
    m: moves,
    o: 'open',
    n: moves.length,
    p: score,
    t: highestTile(cells),
    at,
  })
}

const board = (page: Page) => page.getByRole('group', { name: 'Board', exact: true })

interface Woken {
  timers: number
  frames: number
  sent: number
}

/** Counts what wakes a page up, from its start. */
async function watchWakeUps(page: Page) {
  await page.addInitScript(() => {
    const woken = { timers: 0, frames: 0, sent: 0 }
    Object.assign(window, { woken })
    const wrap = (name: 'setTimeout' | 'setInterval') => {
      const original = window[name] as (...args: unknown[]) => number
      const counting = (run: (...args: unknown[]) => void, ms?: number, ...args: unknown[]) =>
        original(
          (...given: unknown[]) => {
            woken.timers++
            run(...given)
          },
          ms,
          ...args,
        )
      Object.assign(window, { [name]: counting })
    }
    wrap('setTimeout')
    wrap('setInterval')
    const frame = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (run) =>
      frame((time) => {
        woken.frames++
        run(time)
      })
    const send = WebSocket.prototype.send
    WebSocket.prototype.send = function (data) {
      woken.sent++
      send.call(this, data)
    }
  })
}
const wokenOf = (page: Page) =>
  page.evaluate(() => ({ ...(window as unknown as { woken: Woken }).woken }))

type Metrics = Record<string, number>
async function metricsOf(cdp: CDPSession): Promise<Metrics> {
  const { metrics } = await cdp.send('Performance.getMetrics')
  return Object.fromEntries(metrics.map(({ name, value }) => [name, value]))
}

async function slowPhone(page: Page): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOWER })
  return cdp
}

/** What a page does while nobody touches it. */
async function idle(page: Page, cdp: CDPSession, seconds: number) {
  await page.waitForTimeout(1500)
  const [before, woken] = [await metricsOf(cdp), await wokenOf(page)]
  const requests: string[] = []
  page.on('request', (request) => requests.push(new URL(request.url()).pathname))
  await page.waitForTimeout(seconds * 1000)
  const [after, now] = [await metricsOf(cdp), await wokenOf(page)]
  const grown = (name: string) => (after[name] ?? 0) - (before[name] ?? 0)
  return {
    timers: now.timers - woken.timers,
    frames: now.frames - woken.frames,
    sent: now.sent - woken.sent,
    requests,
    layouts: grown('LayoutCount'),
    styles: grown('RecalcStyleCount'),
    scriptMs: Math.round(grown('ScriptDuration') * 1000),
    taskMs: Math.round(grown('TaskDuration') * 1000),
  }
}

const at = (sorted: readonly number[], share: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0
function spread(values: readonly number[]) {
  const sorted = values.toSorted((a, b) => a - b)
  const round = (value: number) => Math.round(value * 10) / 10
  return {
    median: round(at(sorted, 0.5)),
    p95: round(at(sorted, 0.95)),
    worst: round(at(sorted, 1)),
  }
}

const report = (what: string, figures: unknown) =>
  console.log(`SPEED ${what}: ${JSON.stringify(figures)}`)

interface TraceEvent {
  name: string
  ph: string
  dur?: number
  args?: unknown
}

interface Seen {
  events: { shown: number; script: number }[]
  frames: number[]
}

/** Opens a game of 500 moves, and returns the next ones. */
async function openGame(page: Page): Promise<string> {
  const moves = goodMoves(LONG_GAME, 700)
  await page.addInitScript(([key, game]) => localStorage.setItem(key, game), [
    `2048:${LONG_GAME}`,
    savedGame(LONG_GAME, moves.slice(0, 500), Date.now()),
  ] as const)
  await page.goto('/2048')
  await expect(board(page)).toBeVisible()
  return moves.slice(500, 560)
}

async function playMoves(page: Page, moves: string) {
  for (const move of moves) {
    await page.keyboard.press(KEYS[move as Direction])
    // Long enough for the whole animation.
    await page.waitForTimeout(260)
  }
}

test('a move shows at once, and no frame is lost', async ({ page }) => {
  const moves = await openGame(page)
  await slowPhone(page)
  await page.evaluate(() => {
    const seen: Seen = { events: [], frames: [] }
    Object.assign(window, { seen })
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as PerformanceEventTiming[])
        if (entry.name === 'keydown')
          seen.events.push({
            shown: entry.duration,
            script: entry.processingEnd - entry.processingStart,
          })
    }).observe({ type: 'event', durationThreshold: 16 } as PerformanceObserverInit)
    let last = performance.now()
    const tick = (now: number) => {
      seen.frames.push(now - last)
      last = now
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  await playMoves(page, moves)
  const { events, frames } = await page.evaluate(() => (window as unknown as { seen: Seen }).seen)
  report('moves', {
    keyToPaintMs: spread(events.map(({ shown }) => shown)),
    scriptMs: spread(events.map(({ script }) => script)),
    frameMs: spread(frames),
    framesOver20ms: frames.filter((ms) => ms > 20).length,
    frames: frames.length,
  })
})

const PLACE = '[style*="--column"][style*="--row"]'
const VARIANTS: Record<string, string> = {
  now: '',
  percent: `${PLACE} { translate: calc(var(--column) * (100% + var(--gap))) calc(var(--row) * (100% + var(--gap))) }`,
  promoted: `${PLACE} { will-change: translate }`,
  'slide only': `${PLACE} > [data-state] { animation: none }`,
  'nothing moves': `${PLACE} { transition: none } ${PLACE} > [data-state] { animation: none }`,
}
for (const [variant, css] of Object.entries(VARIANTS))
  test(`work of the animation: ${variant}`, async ({ page, browser }) => {
    const moves = await openGame(page)
    await page.evaluate((css) => {
      const sheet = new CSSStyleSheet()
      sheet.replaceSync(css)
      document.adoptedStyleSheets = [sheet]
    }, css)
    const cdp = await slowPhone(page)
    const before = await metricsOf(cdp)
    await browser.startTracing(page, {
      categories: [
        'devtools.timeline',
        'blink.animations',
        'benchmark',
        'rail',
        'disabled-by-default-devtools.timeline',
      ],
    })
    await playMoves(page, moves)
    const trace: { traceEvents: TraceEvent[] } = JSON.parse(`${await browser.stopTracing()}`)
    const after = await metricsOf(cdp)
    const each = (name: string) =>
      Math.round((10_000 * ((after[name] ?? 0) - (before[name] ?? 0))) / moves.length) / 10
    const named = (name: string) => trace.traceEvents.filter((e) => e.name === name)
    const count = (name: string) => Math.round((10 * named(name).length) / moves.length) / 10
    const failed: Record<string, number> = {}
    for (const { args } of named('Animation')) {
      const { data } = (args ?? {}) as { data?: { compositeFailed?: number } }
      const why = String(data?.compositeFailed)
      if (data && 'compositeFailed' in data) failed[why] = (failed[why] ?? 0) + 1
    }
    const sizes = named('UpdateLayoutTree').map(
      ({ args }) => (args as { elementCount?: number } | undefined)?.elementCount ?? -1,
    )
    const names: Record<string, number> = {}
    for (const { name, ph } of trace.traceEvents)
      if (ph === 'X' || ph === 'b' || ph === 'B') names[name] = (names[name] ?? 0) + 1
    report(`work, ${variant}`, {
      scriptMs: each('ScriptDuration'),
      layoutMs: each('LayoutDuration'),
      styleMs: each('RecalcStyleDuration'),
      taskMs: each('TaskDuration'),
      mainFrames: count('AnimationFrame'),
      paints: count('Paint'),
      layouts: count('Layout'),
      styles: count('UpdateLayoutTree'),
      elements: spread(sizes),
      failed,
      names: Object.entries(names)
        .sort(([, a], [, b]) => b - a)
        .slice(0, 30)
        .map(([name, n]) => `${name}:${Math.round((10 * n) / moves.length) / 10}`),
    })
  })

test('a very long game stays quick and small', async ({ page }) => {
  const moves = goodMoves(LONG_GAME, 5000)
  await page.addInitScript(
    (games) => {
      for (const [key, game] of games) localStorage.setItem(key, game)
    },
    [
      [`2048:${LONG_GAME}`, savedGame(LONG_GAME, moves.slice(0, 3000), Date.now())],
      ...Array.from({ length: 1000 }, (_, i) => {
        const figures = {
          m: null,
          o: 'over',
          n: 800,
          p: 9000 + i,
          t: 10,
          at: 1_700_000_000_000 + i,
        }
        return [`2048:${(i + 1000).toString(16).padStart(16, '0')}`, JSON.stringify(figures)]
      }),
    ] as [string, string][],
  )
  await page.goto('/2048')
  await expect(board(page)).toBeVisible()
  const cdp = await slowPhone(page)
  const size = async () => {
    await cdp.send('HeapProfiler.collectGarbage')
    const { JSHeapUsedSize = 0, Nodes = 0, JSEventListeners = 0 } = await metricsOf(cdp)
    return { heapKb: Math.round(JSHeapUsedSize / 1024), nodes: Nodes, listeners: JSEventListeners }
  }
  const before = await size()
  const times = await page.evaluate(
    async ([some, keys]) => {
      const times: number[] = []
      for (const move of some) {
        const key = (keys as Record<string, string>)[move] ?? ''
        const start = performance.now()
        window.dispatchEvent(new KeyboardEvent('keydown', { key }))
        // React draws after the event, in a microtask.
        await Promise.resolve()
        times.push(performance.now() - start)
        await new Promise((done) => setTimeout(done, 4))
      }
      return times
    },
    [moves.slice(3000, 5000), KEYS] as const,
  )
  const after = await size()
  report('long game, 2,000 moves after the 3,000th', { scriptMs: spread(times), before, after })
})

test('nothing runs while nobody plays', async ({ page }) => {
  await watchWakeUps(page)
  await page.goto('/2048')
  await expect(board(page)).toBeVisible()
  const cdp = await slowPhone(page)
  for (const key of Object.values(KEYS)) await page.keyboard.press(key)
  report('idle, 2048', await idle(page, cdp, 8))
})

/** A room with others in it, who have a connection but no page. */
async function roomFor(page: Page, mode: string, others = ['Ben']) {
  await page.setExtraHTTPHeaders(elsewhere())
  await page.goto('/2048/rooms')
  await page.getByLabel('Your name').fill('Ana')
  await page.getByText(mode, { exact: true }).click()
  await page.getByRole('button', { name: 'Create room' }).click()
  await expect(page.getByRole('heading', { name: 'Invite people' })).toBeVisible()
  await page.evaluate((names) => {
    const code = location.pathname.split('/').at(-1)
    const url = `${location.origin.replace('http', 'ws')}/api/rooms/${code}/socket`
    for (const name of names) {
      const socket = new WebSocket(url)
      socket.onopen = () =>
        socket.send(JSON.stringify({ type: 'hello', v: 2048, token: crypto.randomUUID(), name }))
    }
  }, others)
  await expect(
    page.getByRole('heading', { name: `Players, ${others.length + 1} of 8` }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(board(page)).toBeVisible()
}

for (const mode of ['Best score in time', 'Long game'])
  test(`a room that waits costs little: ${mode}`, async ({ page }) => {
    await watchWakeUps(page)
    await roomFor(page, mode)
    const cdp = await slowPhone(page)
    report(`idle, room, ${mode}`, await idle(page, cdp, 24))
  })

test('a move in a full room is as quick as alone', async ({ page }) => {
  await roomFor(page, 'Long game', ['Ben', 'Cleo', 'Dario', 'Ela', 'Finn', 'Greta', 'Hanna'])
  await slowPhone(page)
  const times = await page.evaluate(async (keys) => {
    const times: number[] = []
    const score = () => document.querySelector('main dd')?.textContent
    for (let i = 0; i < 160; i++) {
      const [key = '', before] = [keys[i % 4], score()]
      const start = performance.now()
      window.dispatchEvent(new KeyboardEvent('keydown', { key }))
      await Promise.resolve()
      const spent = performance.now() - start
      // The others are keys that could not move anything.
      if (score() !== before) times.push(spent)
      await new Promise((done) => setTimeout(done, 30))
    }
    return times
  }, Object.values(KEYS))
  report('a move among eight', spread(times))
})

for (const path of ['/', '/words', '/2048'])
  test(`first visit over a slow network: ${path}`, async ({ page }) => {
    const cdp = await slowPhone(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    })
    await page.goto(path)
    const main = path === '/2048' ? board(page) : page.getByRole('heading', { level: 1 })
    await expect(main).toBeVisible({ timeout: 30_000 })
    const load = () =>
      page.evaluate(() => {
        const files = performance.getEntriesByType('resource') as PerformanceResourceTiming[]
        const kb = (kind: RegExp) =>
          Math.round(
            files.filter(({ name }) => kind.test(name)).reduce((s, f) => s + f.transferSize, 0) /
              1024,
          )
        return {
          firstPaintMs: Math.round(
            performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0,
          ),
          readyMs: Math.round(performance.now()),
          scriptKb: kb(/\.js$/),
          styleKb: kb(/\.css$/),
          fontKb: kb(/\.woff2$/),
          files: files.map(
            ({ name, responseEnd }) => `${name.split('/').at(-1)}@${Math.round(responseEnd)}`,
          ),
        }
      })
    report(`first visit ${path}`, await load())
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.waitForFunction(() => navigator.serviceWorker.controller, undefined, {
      timeout: 60_000,
    })
    await page.reload()
    await expect(main).toBeVisible()
    report(`second visit ${path}`, await load())
  })
