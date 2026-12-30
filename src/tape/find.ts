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

type Read = Look & { clock: number }

/** Looks up a match record, and fails when there is none. A `guess` only gets a quick look. */
export type GetGame = (match: number, guess?: boolean) => Promise<Game>

export interface Found {
  match: number
  /** The second in the recording where the game clock reads 0:00. */
  start: number
}

/** A game that couldn't be matched to a record: its number is too blurry, or the record isn't out yet. */
export interface Unread {
  looks: Read[]
  /** What the number looks like most. */
  guess?: number
  /** It's being cut by hand until the record is there. */
  byHand?: true
}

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

/**
 * Where a game starts, from a few seconds of watching it. Null until enough looks agree. The clock has to have moved in
 * them, because right after a jump the old picture can still be up.
 */
export function startSoFar(game: Pick<Game, 'pauses'>, looks: readonly Pick<Read, 'at' | 'clock'>[]): number | null {
  if (looks.length < 6) return null
  const starts = looks.map((l) => l.at - sinceStart(game, l.clock))
  const middle = median(starts)
  const near = (_: unknown, i: number) => Math.abs(starts[i]! - middle) <= 1
  const agree = looks.filter(near)
  if (agree.length < Math.max(6, looks.length / 2) || new Set(agree.map((l) => l.clock)).size < 3) return null
  // The clock shows whole seconds, so looks are from 0 to 1 second late. Halfway between the least and the most late is half
  // a second, however few there are. The middle one of a few can be anywhere.
  const late = starts.filter(near)
  return Math.round(((Math.min(...late) + Math.max(...late)) / 2 - 0.5) * 10) / 10
}

/** What the clock alone says about a game: where it starts, how long it ran, and when it stood still. */
export function byClock(match: number, looks: Read[]): { game: Game; start: number } {
  let lag = median(looks.slice(0, 5).map((l) => l.at - l.clock))
  const start = lag - 0.5
  const pauses: Game['pauses'] = []
  for (const l of looks) {
    const more = l.at - l.clock - lag
    if (more < 2.5) continue
    const last = pauses.at(-1)
    // During a pause every look finds the clock where it was.
    if (last && l.clock <= last.t + 1) last.d += more
    else pauses.push({ t: l.clock, d: more })
    lag += more
  }
  return { start, game: { id: match, played: 0, length: Math.max(...looks.map((l) => l.clock)), winner: 0, players: [], deaths: [], falls: [], bosses: [], pauses } }
}

/** Every game in the recording. */
export async function findGames(looks: Look[], getGame: GetGame): Promise<{ found: Found[]; unread: Unread[] }> {
  const found: Found[] = []
  const unread: Unread[] = []
  const end = looks.at(-1)?.at ?? 0
  for (const game of group(looks)) {
    const step = Math.max(1, game.length / 80)
    const some = Array.from({ length: Math.min(80, game.length) }, (_, i) => game[Math.floor(i * step)]!.number)
    const guesses = readNumber(some)
    let maybe: Found | null = null
    for (const match of guesses) {
      const record = await getGame(match, true).catch(() => null)
      const start = record && startOf(record, game, end)
      if (!record || start === null) continue
      // The record ends when the clock on screen does, so this is the one.
      if (record.length - Math.max(...game.map((l) => l.clock)) <= 20) {
        maybe = { match, start }
        break
      }
      // A recording that stops in the middle of a game: only the likeliest reading is trusted.
      if (match === guesses[0]) maybe = { match, start }
    }
    if (!maybe && guesses[0]) {
      // Nobody has looked this one up yet, which is normal right after a game. Ask properly for the likeliest number.
      const record = await getGame(guesses[0]).catch(() => null)
      const start = record && startOf(record, game, end)
      if (record && start !== null) maybe = { match: guesses[0], start }
    }
    if (maybe) found.push(maybe)
    else unread.push({ looks: game, guess: guesses[0] })
  }
  return { found, unread }
}
