/** What the owner's page shows. Every change answers with a fresh copy. */
export interface AdminOverview {
  /** Whether players can get the past puzzles. */
  enabled: boolean
  /** Puzzles stored, open or not. */
  count: number
  next: { no: number; day: string }
  /** Days that players could already play, but that nobody has added. */
  due: number
  reports: Report[]
}

export interface Report {
  id: number
  sentAt: number
  page: string
  text: string
}
