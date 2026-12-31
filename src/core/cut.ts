/**
 * Decides which parts of a game are worth watching.
 *
 * Every fight, every mid boss and the ending get points, and the ones with the most are the best. A building that falls
 * without a fight isn't a part of its own.
 *
 * The numbers below were set against the show's own finals highlights, 32 games from shows 62 to 69.
 */
import { sinceStart, type Death, type Fall, type Game, type MidBoss } from './game.ts'

/** Deaths this close together (seconds) are one fight. */
const FIGHT_GAP = 18
/** Start before the first death, so you see the fight begin, and stay for the reaction. */
const LEAD_IN = 12
const LINGER = 6
/** Two parts this close are played as one instead of jumping. */
export const JOIN = 12
/** The end of the game. */
const ENDING = 45
/** Anything with fewer points is a lone kill or an even trade, and never one of the best. */
const WORTH = 4

export interface Part {
  /** Seconds on the game clock. */
  from: number
  to: number
  points: number
  deaths: Death[]
  falls: Fall[]
  bosses: MidBoss[]
  /** The last part of the game. */
  end: boolean
}

export interface Fight {
  deaths: Death[]
  /** Deaths on each side. */
  down: [number, number]
}

export function fights(game: Game): Fight[] {
  const sideOf = new Map(game.players.map((p) => [p.slot, p.side]))
  const out: Fight[] = []
  for (const d of game.deaths) {
    let f = out[out.length - 1]
    const last = f?.deaths[f.deaths.length - 1]
    if (!f || !last || d.t - last.t > FIGHT_GAP) {
      f = { deaths: [], down: [0, 0] }
      out.push(f)
    }
    f.deaths.push(d)
    f.down[sideOf.get(d.who) ?? 0]++
  }
  return out
}

/** The most kills one player got within 20 seconds, and who it was. */
export function spree(deaths: Death[]): { by: number; kills: number } {
  let best = { by: 0, kills: 0 }
  for (const d of deaths) {
    if (!d.by) continue
    const kills = deaths.filter((x) => x.by === d.by && x.t >= d.t && x.t <= d.t + 20).length
    if (kills > best.kills) best = { by: d.by, kills }
  }
  return best
}

/** Bigger is better, and so are a lopsided result, one player running it, and a full wipe. In your own game, so are your kills. */
function fightPoints(f: Fight, eyes?: number): number {
  const [a, b] = f.down
  const wipe = Math.max(a, b) >= 6 && Math.min(a, b) === 0 ? 3 : 0
  const yours = eyes ? f.deaths.filter((d) => d.by === eyes).length : 0
  return f.deaths.length + Math.abs(a - b) + 2 * Math.max(0, spree(f.deaths).kills - 1) + wipe + 2 * yours
}

const inside = <T extends { t: number }>(list: T[], from: number, to: number) => list.filter((x) => x.t >= from && x.t <= to)

/** Everything worth a clip, in order: each fight, each mid boss, and the end of the game. */
export function moments(game: Game): Part[] {
  const found = fights(game).map((f, i) => ({
    from: f.deaths[0]!.t - LEAD_IN,
    to: f.deaths[f.deaths.length - 1]!.t + LINGER,
    points: fightPoints(f, game.eyes) + (i === 0 && !game.eyes ? 1 : 0),
  }))
  for (const b of game.bosses) found.push({ from: b.t - 10, to: b.t + 6, points: b.killed === b.claimed ? 4 : 9 })
  found.push({ from: game.length - ENDING, to: game.length, points: 5 })
  return join(
    game,
    found.map((x) => part(game, Math.max(0, x.from), Math.min(game.length, x.to), x.points)),
  )
}

/** Whatever the record has between two seconds of the game clock. */
export function part(game: Game, from: number, to: number, points = 0): Part {
  return {
    from,
    to,
    points,
    deaths: inside(game.deaths, from, to),
    falls: inside(game.falls, from, to),
    bosses: inside(game.bosses, from, to),
    end: to >= game.length,
  }
}

/** Runs parts together when they overlap. */
function join(game: Game, parts: Part[]): Part[] {
  const out: Part[] = []
  for (const p of [...parts].sort((a, b) => a.from - b.from)) {
    const last = out[out.length - 1]
    if (last && p.from <= last.to) {
      out[out.length - 1] = part(game, last.from, Math.max(last.to, p.to), last.points + p.points)
    } else out.push(p)
  }
  return out
}

export const seconds = (parts: Pick<Part, 'from' | 'to'>[]) => parts.reduce((s, p) => s + p.to - p.from, 0)

/** Biggest first, and the earlier one first when they're the same. */
export const bySize = (a: Pick<Part, 'points' | 'from'>, b: Pick<Part, 'points' | 'from'>) => b.points - a.points || a.from - b.from

/** The `count` biggest moments, in the order they happened. A quiet game can have fewer that are worth it. */
export function best(game: Game, count: number): Part[] {
  const top = moments(game).filter((p) => p.points >= WORTH)
  return top.sort(bySize).slice(0, count).sort((a, b) => a.from - b.from)
}

export interface Span {
  /** Seconds into the video. */
  from: number
  to: number
}

/** Where a part sits in the video. A pause in the middle is skipped, so it can be more than one stretch. */
export function spans(game: Pick<Game, 'pauses'>, p: Pick<Part, 'from' | 'to'>, start: number): Span[] {
  const out: Span[] = []
  let from = p.from
  for (const pause of game.pauses) {
    if (pause.t <= p.from || pause.t >= p.to || pause.d < 5) continue
    out.push({ from: start + sinceStart(game, from), to: start + sinceStart(game, pause.t) + 1 })
    from = pause.t
  }
  const resumed = from === p.from ? sinceStart(game, from) : sinceStart(game, from + 0.001)
  out.push({ from: start + resumed, to: start + sinceStart(game, p.to) })
  return out
}
