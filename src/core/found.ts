/** Games found by who was playing in them, before anyone has written them down. */
import { HEROES } from './heroes.ts'
import { SIDE_NAMES } from './link.ts'
import type { Names } from './story.ts'

export interface Played {
  match: number
  /** When it began, in seconds since 1970. */
  played: number
  length: number
  names: Names
}

/** A game that was nearly over when the broadcast began isn't worth listing, in seconds. */
const WORTH = 120

/** Whether some of a game was played between two moments. It can have begun before a broadcast did. */
export const ranDuring = (g: { played: number; length: number }, from: number, to: number) => g.played < to && g.played + g.length > from + WORTH

/** The way the match service lists many games at once. */
export interface Listed {
  match_id: number
  /** "2026-12-16 21:23:04", in UTC. */
  start_time: string
  duration_s: number
  players: { account_id: number; team: string }[]
}

/** Puts team names on a game by the team most of its players were on in the last show they played. */
export function named(m: Listed, teamOf: Record<string, string>): Played {
  const name = (side: 0 | 1) => {
    const votes = new Map<string, number>()
    for (const p of m.players) {
      const team = p.team === `Team${side}` && teamOf[p.account_id]
      if (team) votes.set(team, (votes.get(team) ?? 0) + 1)
    }
    const [most] = [...votes].sort((a, b) => b[1] - a[1])
    return most && most[1] > 1 ? most[0] : SIDE_NAMES[side]
  }
  return { match: m.match_id, played: Date.parse(`${m.start_time.replace(' ', 'T')}Z`) / 1000, length: m.duration_s, names: [name(0), name(1)] }
}

/** Games in a row between the same two teams are one match. */
export function inMatches(games: Played[]): Played[][] {
  const out: Played[][] = []
  const teams = (g: Played) => [...g.names].sort().join()
  for (const g of games) {
    const last = out.at(-1)
    if (last && teams(last[0]!) === teams(g) && !SIDE_NAMES.some((n) => g.names.includes(n))) last.push(g)
    else out.push([g])
  }
  return out
}

/** A game somebody played on his own channel. */
export interface Own {
  match: number
  played: number
  length: number
  hero: string
  won: boolean
}

/** One line of a player's match list, the way the match service writes it. */
export interface HistoryLine {
  match_id: number
  hero_id: number
  start_time: number
  match_duration_s: number
  player_team: number
  /** The side that won. */
  match_result: number
  game_mode?: number
}

/** Street Brawl. Its clock starts again every round, so a game can't be lined up with a broadcast. */
const BRAWL = 4

/** The games he played between two moments, oldest first. */
export function ownDuring(lines: readonly HistoryLine[], from: number, to: number): Own[] {
  return lines
    .filter((m) => m.game_mode !== BRAWL)
    .map((m) => ({
      match: m.match_id,
      played: m.start_time,
      length: m.match_duration_s,
      hero: HEROES[m.hero_id] ?? 'Unknown hero',
      won: m.match_result === m.player_team,
    }))
    .filter((g) => ranDuring(g, from, to))
    .sort((a, b) => a.played - b.played)
}

/** How many letters have to change to get from one word to the other. */
function apart(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]!
}

/** Sorted by how close each name is to the one asked for. With as many letters different, the longer same beginning wins. */
export function byName<T>(asked: string, all: readonly T[], nameOf: (x: T) => string): T[] {
  const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  const want = plain(asked)
  return all
    .map((x) => {
      const name = plain(nameOf(x))
      const other = [...want].findIndex((c, i) => c !== name[i])
      return { x, apart: apart(want, name), same: other < 0 ? want.length : other }
    })
    .sort((a, b) => a.apart - b.apart || b.same - a.same)
    .map(({ x }) => x)
}
