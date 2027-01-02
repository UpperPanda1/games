import { describe, expect, it } from 'vitest'
import css from '../src/app/theme.css?raw'

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const part = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: string, b: string): number {
  const [low = 0, high = 0] = [luminance(a), luminance(b)].toSorted((x, y) => x - y)
  return (high + 0.05) / (low + 0.05)
}

/** The value of a token in light and in dark. */
function token(name: string, block: string): [string, string] {
  const value = new RegExp(`${name}: ([^;]+);`).exec(block)?.[1] ?? ''
  const [light = '', dark = light] = value.match(/#[0-9a-f]{6}/g) ?? []
  return [light, dark]
}

const blocks = css.split('}').filter((block) => block.includes('--tile-1:'))

describe.each([
  ['green', blocks[0] ?? ''],
  ['blue', blocks[1] ?? ''],
])('the tiles of 2048 in %s', (_, block) => {
  it.each(Array.from({ length: 10 }, (_, i) => i + 1))('can be read at level %i', (level) => {
    const [tile, text] = [token(`--tile-${level}`, block), token(`--on-tile-${level}`, block)]
    expect(contrast(tile[0], text[0])).toBeGreaterThanOrEqual(4.5)
    expect(contrast(tile[1], text[1])).toBeGreaterThanOrEqual(4.5)
  })
})
