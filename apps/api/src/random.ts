/** A fair random whole number from 0 to max - 1, from a source that cannot be predicted. */
export function randomBelow(max: number): number {
  const limit = 2 ** 32 - (2 ** 32 % max)
  const [value = 0] = crypto.getRandomValues(new Uint32Array(1))
  // Numbers above the last full multiple of max would make small results more likely.
  return value < limit ? value % max : randomBelow(max)
}
