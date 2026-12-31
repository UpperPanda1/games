export interface RoomWord {
  answer: string
  /** The past puzzle number, or null for a dictionary word. */
  no: number | null
}

/**
 * Picks words at random without repeats. Words already used in the room come up again only
 * when nothing else is left. `random(max)` returns a whole number from 0 to max - 1.
 */
export function pickWords(
  pool: readonly RoomWord[],
  count: number,
  used: readonly string[],
  random: (max: number) => number,
): RoomWord[] {
  const unique = new Map(pool.map((word) => [word.answer, word]))
  const old: RoomWord[] = []
  for (const answer of used) {
    const word = unique.get(answer)
    if (word && unique.delete(answer)) old.push(word)
  }
  const fresh = [...unique.values()]
  const picked = draw(fresh, count, random)
  return picked.concat(draw(old, count - picked.length, random))
}

/** Takes `count` random items out of `items`. */
function draw<T>(items: T[], count: number, random: (max: number) => number): T[] {
  const picked: T[] = []
  while (picked.length < count && items.length > 0) {
    const at = random(items.length)
    const [item] = items.splice(at, 1, ...items.slice(-1))
    items.pop()
    if (item !== undefined) picked.push(item)
  }
  return picked
}
