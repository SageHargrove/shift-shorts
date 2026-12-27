/**
 * Decides which parts of a game are worth watching.
 *
 * Everything that happened becomes a candidate: fights, mid bosses, buildings falling. Each gets points and a
 * length. The ending and the biggest fight always make it. The rest go in by points per second until the time
 * is used up, and no stretch of the game longer than SILENCE is skipped if there was anything in it to show.
 */
import { sinceStart, type Building, type Death, type Fall, type Game, type MidBoss, type Side } from './game.ts'

/** Deaths this close together (seconds) are one fight. */
const FIGHT_GAP = 15
/** Start before the first death, so you see the fight begin, and stay for the reaction. */
const LEAD_IN = 12
const LINGER = 6
/** Two parts this close are played as one instead of jumping. */
const JOIN = 8
/** The end of the game, always shown. */
const ENDING = 45
/** Show something at least this often (seconds of game time). */
const SILENCE = 420

const FALL_POINTS: Record<Building, number> = {
  guardian: 0.5,
  walker: 1.5,
  'base guardian': 1.5,
  shrine: 3,
  'patron phase': 3,
  patron: 3,
}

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

function fightPoints(game: Game, f: Fight): number {
  const [a, b] = f.down
  const loser: Side = a >= b ? 0 : 1
  const last = f.deaths[f.deaths.length - 1]!.t
  const first = f.deaths[0]!.t
  const won = game.falls.filter((x) => x.side === loser && x.t >= first && x.t <= last + 45)
  const wipe = Math.max(a, b) >= 6 && Math.min(a, b) === 0 ? 3 : 0
  return f.deaths.length + Math.abs(a - b) + 2 * Math.max(0, spree(f.deaths).kills - 1) + 1.5 * won.length + wipe
}

const inside = <T extends { t: number }>(list: T[], from: number, to: number) => list.filter((x) => x.t >= from && x.t <= to)

function candidates(game: Game): Part[] {
  const found: { from: number; to: number; points: number }[] = []
  fights(game).forEach((f, i) => {
    // A lone death is only worth a stop when it is the first of the game.
    if (f.deaths.length < 2 && i > 0) return
    found.push({
      from: f.deaths[0]!.t - LEAD_IN,
      to: f.deaths[f.deaths.length - 1]!.t + LINGER,
      points: fightPoints(game, f) + (i === 0 ? 1 : 0),
    })
  })
  for (const b of game.bosses) found.push({ from: b.t - 10, to: b.t + 6, points: b.killed === b.claimed ? 4 : 9 })
  for (const x of game.falls) {
    if (x.what !== 'patron') found.push({ from: x.t - 7, to: x.t + 4, points: FALL_POINTS[x.what] })
  }
  found.push({ from: game.length - ENDING, to: game.length, points: 5 })
  return join(
    game,
    found.map((x) => part(game, Math.max(0, x.from), Math.min(game.length, x.to), x.points)),
    0,
  )
}

function part(game: Game, from: number, to: number, points: number): Part {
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

/** Runs parts together when the gap between them is `gap` seconds or less. */
function join(game: Game, parts: Part[], gap: number): Part[] {
  const out: Part[] = []
  for (const p of [...parts].sort((a, b) => a.from - b.from)) {
    const last = out[out.length - 1]
    if (last && p.from <= last.to + gap) {
      out[out.length - 1] = part(game, last.from, Math.max(last.to, p.to), last.points + p.points)
    } else out.push(p)
  }
  return out
}

export const seconds = (parts: Pick<Part, 'from' | 'to'>[]) => parts.reduce((s, p) => s + p.to - p.from, 0)

/** The parts to play, in order, in about `minutes` minutes. Leave `minutes` out to get every fight. */
export function cut(game: Game, minutes = Infinity): Part[] {
  const all = candidates(game)
  const budget = minutes * 60
  const worth = (p: Part) => p.points / (p.to - p.from)

  const biggest = all.reduce((a, b) => (b.points > a.points ? b : a))
  const must = new Set(all.filter((p) => p.end || p === biggest))
  const picked = new Set(must)
  let used = seconds([...picked])
  for (const p of [...all].sort((a, b) => worth(b) - worth(a))) {
    const more = p.to - p.from
    if (picked.has(p) || used + more > budget) continue
    picked.add(p)
    used += more
  }

  // Don't leave a long hole in the story when something in it was worth a look.
  for (let guard = 0; guard < 12; guard++) {
    const shown = [...picked].sort((a, b) => a.from - b.from)
    let filled = false
    let before = 0
    for (const p of [...shown, null]) {
      const next = p ? p.from : game.length
      if (next - before > SILENCE) {
        const best = all
          .filter((x) => !picked.has(x) && x.from >= before && x.to <= next)
          .reduce<Part | null>((a, b) => (!a || b.points > a.points ? b : a), null)
        if (best) {
          picked.add(best)
          must.add(best)
          used += best.to - best.from
          for (const x of [...picked].filter((x) => !must.has(x)).sort((a, b) => worth(a) - worth(b))) {
            if (used <= budget) break
            picked.delete(x)
            used -= x.to - x.from
          }
          filled = true
          break
        }
      }
      if (p) before = p.to
    }
    if (!filled) break
  }

  return join(game, [...picked], JOIN)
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
