/** What the owner's page shows. Every change answers with a fresh copy. */
export interface AdminOverview {
  /** Whether players can get the past puzzles. */
  enabled: boolean
  /** Puzzles stored. */
  count: number
  next: { no: number; day: string }
  /** Days that have ended everywhere, but that nobody has added. */
  due: number
  reports: Report[]
}

export interface Report {
  id: number
  sentAt: number
  page: string
  text: string
}
