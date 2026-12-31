import type { Settings } from '../lib/settings.ts'

interface Tone {
  name: string
  square: string
}

/** What the colors in theme.css are called, and how a copied result shows them. */
export const PALETTES: Record<Settings['palette'], { right: Tone; near: Tone }> = {
  green: { right: { name: 'a green', square: '🟩' }, near: { name: 'a yellow', square: '🟨' } },
  blue: { right: { name: 'a blue', square: '🟦' }, near: { name: 'an orange', square: '🟧' } },
}
