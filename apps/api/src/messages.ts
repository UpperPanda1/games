import {
  type ClientMessage,
  type ClientMessage2048,
  cleanName,
  cleanUsername,
  LOT_2048,
  MOST_MINUTES,
  MOVE_LIMITS,
  RACE_TILES,
  ROOM_ROUNDS,
  ROOM_SECONDS,
  ROOM_WORDS,
  ROUNDS_2048,
  type RoomConfig,
  type RoomConfig2048,
  usernameProblem,
} from '@games/core'
import { z } from 'zod'

export const roomConfig = z.object({
  words: z.enum(ROOM_WORDS),
  rounds: z.literal([...ROOM_ROUNDS]),
  seconds: z.literal([...ROOM_SECONDS]),
  hard: z.boolean(),
}) satisfies z.ZodType<RoomConfig>

const rounds2048 = z.literal([...ROUNDS_2048])

export const roomConfig2048 = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('race'), tile: z.literal([...RACE_TILES]), rounds: rounds2048 }),
  z.object({
    mode: z.literal('time'),
    minutes: z.int().min(1).max(MOST_MINUTES),
    rounds: rounds2048,
  }),
  z.object({ mode: z.literal('moves'), moves: z.literal([...MOVE_LIMITS]), rounds: rounds2048 }),
  z.object({ mode: z.literal('long'), end: z.enum(['first', 'all']) }),
]) satisfies z.ZodType<RoomConfig2048>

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

/** What the check for robots gave the browser. */
const human = z.string().max(2048).optional()

export const report = z.object({
  page: z.string().max(200),
  text: z.string().trim().min(1).max(1000),
  human,
})

const username = z
  .string()
  .max(200)
  .refine((text) => usernameProblem(text) === null)
  .transform((text) => ({ typed: text.trim(), stored: cleanUsername(text) }))

/** 32 bytes that the browser made from the password, which itself never gets here. */
const key = z.string().regex(/^[\w-]{43}$/)

/** Whom to add. Judged as a username, so that anything else is simply nobody. */
export const friendRequest = z.object({
  username: username.transform(({ stored }) => stored),
})

export const roomsSwitch = z.object({ showRooms: z.boolean() })

export const signUp = z.object({ username, key, human })
export const signIn = z.object({ username, key })
export const passwordChange = z.object({ current: key, next: key })

const playerName = z.string().max(200).transform(cleanName).pipe(z.string().min(1))

export const nameChange = z.object({ name: playerName })

const hello = z.object({
  type: z.literal('hello'),
  v: z.number(),
  token: z.string().min(16).max(64),
  name: playerName,
})

/** What everyone can say in a room, whatever is played there. */
const anyRoom = [
  hello,
  z.object({ type: z.literal('start') }),
  z.object({ type: z.literal('next') }),
  z.object({ type: z.literal('remove'), who: z.int().min(0) }),
  z.object({ type: z.literal('lock'), locked: z.boolean() }),
  z.object({ type: z.literal('leave') }),
] as const

const clientMessage = z.discriminatedUnion('type', [
  ...anyRoom,
  z.object({
    type: z.literal('guess'),
    round: z.int().min(0),
    index: z.int().min(0),
    word: z.string().max(5),
  }),
]) satisfies z.ZodType<ClientMessage>

const clientMessage2048 = z.discriminatedUnion('type', [
  ...anyRoom,
  z.object({
    type: z.literal('moves'),
    round: z.int().min(0),
    from: z.int().min(0),
    score: z.int().min(0),
    moves: z
      .string()
      .max(LOT_2048)
      .regex(/^[urdl]+$/),
  }),
  z.object({ type: z.literal('watch'), on: z.boolean() }),
  z.object({ type: z.literal('end') }),
]) satisfies z.ZodType<ClientMessage2048>

const LONGEST_MESSAGE = 1000

/** The message in a frame, or null for anything a real tab would not send. */
const reader =
  <T>(schema: z.ZodType<T>) =>
  (frame: string | ArrayBuffer): T | null => {
    if (typeof frame !== 'string' || frame.length > LONGEST_MESSAGE) return null
    try {
      return schema.safeParse(JSON.parse(frame)).data ?? null
    } catch {
      return null
    }
  }

export const readMessage = reader<ClientMessage>(clientMessage)
export const readMessage2048 = reader<ClientMessage2048>(clientMessage2048)
