/** Works out which games are in a recording, from what the clock and the match number said along the way. */
import { sinceStart, type Game } from '../core/game.ts'
import { readNumber } from './clock.ts'

/** One look at the picture. */
export interface Look {
  /** Seconds into the recording. */
  at: number
  /** What the game clock said, in seconds, or null when it wasn't on screen. */
  clock: number | null
  /** The corner with the match number, as brightness. */
  number: Float32Array
}

export interface Found {
  match: number
  /** The second in the recording where the game clock reads 0:00. */
  start: number
}

/** A game whose clock could be read but not its number. */
export interface Unread {
  looks: Look[]
}

type Read = Look & { clock: number }

/**
 * Splits the looks into games. In one game the clock keeps pace with the video or stands still (a pause). A replay on
 * the desk jumps back for a few seconds and is left out.
 */
export function group(looks: Look[]): Read[][] {
  interface Run {
    lag: number
    looks: Read[]
  }
  const runs: Run[] = []
  for (const l of looks) {
    if (l.clock === null) continue
    const look = l as Read
    const lag = look.at - look.clock
    const run = runs[runs.length - 1]
    if (run && Math.abs(lag - run.lag) <= 2.5 && look.clock >= run.looks.at(-1)!.clock - 1) {
      run.looks.push(look)
      run.lag = 0.8 * run.lag + 0.2 * lag
    } else runs.push({ lag, looks: [look] })
  }
  const games: Run[] = []
  for (const r of runs) {
    if (r.looks.length < 3 || r.looks.at(-1)!.at - r.looks[0]!.at < 30) continue
    const game = games[games.length - 1]
    if (game && r.lag > game.lag - 3 && r.looks[0]!.clock >= game.looks.at(-1)!.clock - 2) {
      game.looks.push(...r.looks)
      game.lag = r.lag
    } else games.push({ lag: r.lag, looks: [...r.looks] })
  }
  return games.map((g) => g.looks).filter((g) => g.at(-1)!.clock - g[0]!.clock >= 120)
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!

/** Where in the recording this game starts, if the looks really are of this game. Null when they don't agree. */
export function startOf(game: Game, looks: Read[], end: number): number | null {
  const left = game.length - Math.max(...looks.map((l) => l.clock))
  // Over before the clock got there, or still going long after the clock was gone.
  if (left < -2 || (left > 120 && end - looks.at(-1)!.at > 30)) return null
  const starts = looks.map((l) => l.at - sinceStart(game, l.clock))
  const middle = median(starts)
  if (starts.filter((s) => Math.abs(s - middle) <= 3).length < starts.length * 0.8) return null
  // The clock shows whole seconds, so a look is half a second late on average.
  return Math.round((middle - 0.5) * 100) / 100
}

/** Every game in the recording. `getGame` looks up a match record and fails when there is none. */
export async function findGames(looks: Look[], getGame: (match: number) => Promise<Game>): Promise<{ found: Found[]; unread: Unread[] }> {
  const found: Found[] = []
  const unread: Unread[] = []
  const end = looks.at(-1)?.at ?? 0
  for (const game of group(looks)) {
    const step = Math.max(1, game.length / 80)
    const some = Array.from({ length: Math.min(80, game.length) }, (_, i) => game[Math.floor(i * step)]!.number)
    let maybe: Found | null = null
    for (const [i, match] of readNumber(some).entries()) {
      const record = await getGame(match).catch(() => null)
      const start = record && startOf(record, game, end)
      if (!record || start === null) continue
      // The record ends when the clock on screen does, so this is the one.
      if (record.length - Math.max(...game.map((l) => l.clock)) <= 20) {
        maybe = { match, start }
        break
      }
      // A recording that stops in the middle of a game: only the likeliest reading is trusted.
      if (i === 0) maybe = { match, start }
    }
    if (maybe) found.push(maybe)
    else unread.push({ looks: game })
  }
  return { found, unread }
}
