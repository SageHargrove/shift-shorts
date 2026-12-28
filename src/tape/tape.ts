/** The recording that is open, if any. It is read right here in the browser and never uploaded. */
import { useSyncExternalStore } from 'react'
import { findGames, startOf, type Found, type GetGame, type Unread } from './find.ts'

export interface Tape {
  file: File
  /** An address the page can play the file from. */
  url: string
  /** In seconds. */
  length: number
  games: Found[]
  unread: Unread[]
}

export type TapeState =
  | { state: 'none' }
  | { state: 'reading'; name: string; done: number }
  | { state: 'ready'; tape: Tape }
  | { state: 'failed'; name: string; why: string }

/** Browsers stop reading a file as soon as it changes, and all they say about it is "network error". */
export const CHANGED = "That file changed after you opened it. If it's still being recorded, stop or split the recording, then open it again."
export const whyNot = async (file: File, e: unknown): Promise<string> =>
  file.slice(0, 1).arrayBuffer().then(
    () => (e as Error).message,
    () => CHANGED,
  )

let now: TapeState = { state: 'none' }
let latest = 0
const listeners = new Set<() => void>()
function set(next: TapeState) {
  if (now.state === 'ready' && !(next.state === 'ready' && next.tape.url === now.tape.url)) URL.revokeObjectURL(now.tape.url)
  now = next
  listeners.forEach((f) => f())
}

export const useTape = () =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    () => now,
  )

/** Opens a recording and finds every game in it. Opening another one, or closing, drops this one. */
export async function openTape(file: File, getGame: GetGame): Promise<void> {
  const turn = ++latest
  set({ state: 'reading', name: file.name, done: 0 })
  try {
    // The video code is big, so it only loads when someone has a video to open.
    const { lookThrough } = await import('./look.ts')
    const { looks, length } = await lookThrough(file, (done) => {
      if (turn !== latest) throw new Error('Another file was opened.')
      if (now.state === 'reading' && done - now.done > 0.005) set({ state: 'reading', name: file.name, done })
    })
    const { found, unread } = await findGames(looks, getGame)
    if (turn !== latest) return
    set({ state: 'ready', tape: { file, url: URL.createObjectURL(file), length, games: found, unread } })
    setTimeout(() => void lookAgain(turn, getGame), LOOK_AGAIN)
  } catch (e) {
    const why = await whyNot(file, e)
    if (turn === latest) set({ state: 'failed', name: file.name, why })
  }
}

const LOOK_AGAIN = 60_000

/** A record can come out some minutes after the game, so this asks for the missing ones once a minute. */
async function lookAgain(turn: number, getGame: GetGame): Promise<void> {
  if (turn !== latest || now.state !== 'ready') return
  for (const u of now.tape.unread) {
    const record = u.guess ? await getGame(u.guess, true).catch(() => null) : null
    const start = record && startOf(record, u.looks, u.looks.at(-1)!.at)
    if (turn !== latest) return
    if (record && start !== null) placeGame({ match: record.id, start }, u)
  }
  if (now.tape.unread.some((u) => u.guess)) setTimeout(() => void lookAgain(turn, getGame), LOOK_AGAIN)
}

export function closeTape(): void {
  latest++
  set({ state: 'none' })
}

/** Says by hand where a game starts in the open recording. */
export function placeGame(game: Found, instead?: Unread): void {
  if (now.state !== 'ready') return
  const games = [...now.tape.games.filter((g) => g.match !== game.match), game].sort((a, b) => a.start - b.start)
  set({ state: 'ready', tape: { ...now.tape, games, unread: now.tape.unread.filter((u) => u !== instead) } })
}

/** Puts a game nobody has a record of among the others, so it can be cut by hand. The record is still looked for. */
export function placeByHand(game: Found, unread: Unread): void {
  placeGame(game)
  if (now.state === 'ready') set({ state: 'ready', tape: { ...now.tape, unread: now.tape.unread.map((u) => (u === unread ? { ...u, byHand: true } : u)) } })
}
