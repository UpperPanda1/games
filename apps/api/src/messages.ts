import {
  type ClientMessage,
  LONGEST_NAME,
  ROOM_ROUNDS,
  ROOM_SECONDS,
  ROOM_WORDS,
  type RoomConfig,
} from '@games/core'
import { z } from 'zod'

export const roomConfig = z.object({
  words: z.enum(ROOM_WORDS),
  rounds: z.literal([...ROOM_ROUNDS]),
  seconds: z.literal([...ROOM_SECONDS]),
  hard: z.boolean(),
}) satisfies z.ZodType<RoomConfig>

export const syncRequest = z.object({
  /** Whose games these are. The cookie alone could belong to someone who signed in since. */
  player: z.string(),
  since: z.int().min(0),
  games: z.string(),
})

const answer = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z]{5}$/)

export const puzzleEntry = z.object({
  no: z.int().min(0),
  answer,
  again: answer,
  confirm: z.boolean().default(false),
})

export const packSwitch = z.object({ enabled: z.boolean() })

const email = z.string().trim().toLowerCase().max(200).pipe(z.email())
/** What the check for robots gave the browser. */
const human = z.string().max(2048).optional()

export const report = z.object({
  page: z.string().max(200),
  text: z.string().trim().min(1).max(1000),
  human,
})

export const codeRequest = z.object({ email, human })
export const codeSignIn = z.object({
  email,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/),
})

const playerName = z
  .string()
  .max(200)
  // Control and invisible characters could reorder or hide the names next to them.
  .transform((name) => name.replace(/\p{C}/gu, '').replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(1).max(LONGEST_NAME))

export const nameChange = z.object({ name: playerName })

const clientMessage = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('hello'),
    v: z.number(),
    token: z.string().min(16).max(64),
    name: playerName,
  }),
  z.object({ type: z.literal('start') }),
  z.object({
    type: z.literal('guess'),
    round: z.int().min(0),
    index: z.int().min(0),
    word: z.string().max(5),
  }),
  z.object({ type: z.literal('next') }),
  z.object({ type: z.literal('leave') }),
]) satisfies z.ZodType<ClientMessage>

const LONGEST_MESSAGE = 1000

/** The message in a frame, or null for anything a real tab would not send. */
export function readMessage(frame: string | ArrayBuffer): ClientMessage | null {
  if (typeof frame !== 'string' || frame.length > LONGEST_MESSAGE) return null
  try {
    return clientMessage.safeParse(JSON.parse(frame)).data ?? null
  } catch {
    return null
  }
}
