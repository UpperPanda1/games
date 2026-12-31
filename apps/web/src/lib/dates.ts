const LONG = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

/** "16 May 2024". Puzzle days are calendar dates, so no time zone may move them. */
export function longDate(day: string): string {
  return LONG.format(new Date(day))
}

/** Today's date where the player is, as YYYY-MM-DD. */
export function today(): string {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

/** The running number of the calendar day that a time falls on, where the player is. */
export function localDayNumber(time: number): number {
  return Math.floor((time - new Date(time).getTimezoneOffset() * 60_000) / 86_400_000)
}
