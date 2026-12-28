/**
 * One finished game, boiled down to what the cut needs.
 *
 * The full public match record is about a megabyte. This is a few kilobytes: who was in it, who fell and when,
 * which buildings went down, the mid bosses, the pauses and the soul lead over time.
 */
import { HEROES } from './heroes.ts'

/** 0 is the Hidden King's side (amber, left on the broadcast). 1 is the Archmother's (sapphire, right). */
export type Side = 0 | 1

export type Building = 'guardian' | 'walker' | 'base guardian' | 'shrine' | 'patron phase' | 'patron'

export interface Player {
  slot: number
  side: Side
  hero: string
}

export interface Death {
  /** Seconds on the game clock. */
  t: number
  who: number
  /** The killer's slot, or 0 when no player gets the kill. */
  by: number
}

export interface Fall {
  t: number
  /** The side that lost the building. */
  side: Side
  what: Building
}

export interface MidBoss {
  t: number
  killed: Side
  /** The side that took the Rejuvenator, which is not always the side that killed it. */
  claimed: Side
}

export interface Game {
  id: number
  /** When it was played, in seconds since 1970. */
  played: number
  length: number
  winner: Side
  players: Player[]
  deaths: Death[]
  falls: Fall[]
  bosses: MidBoss[]
  /** Time the game clock stood still: at game second `t`, for `d` seconds. */
  pauses: { t: number; d: number }[]
  /** Souls the Hidden King's side is ahead by (negative when behind), at each point the record keeps. */
  lead: { t: number; by: number }[]
}

/** What the match service answers. Only the parts read here. */
export interface MatchRecord {
  match_info: {
    match_id: number
    start_time: number
    duration_s: number
    winning_team: number
    players: {
      account_id?: number
      player_slot: number
      team: number
      hero_id: number
      death_details?: { game_time_s: number; killer_player_slot?: number | null }[] | null
      stats?: { time_stamp_s: number; net_worth: number }[] | null
    }[]
    objectives?: { team: number; team_objective_id: number | string; destroyed_time_s?: number | null }[] | null
    mid_boss?: { team_killed: number; team_claimed: number; destroyed_time_s: number }[] | null
    match_pauses?: { game_time_s: number; pause_duration_s: number }[] | null
  }
}

function building(id: number | string): Building | null {
  const n = Number(id)
  if (n === 0) return 'patron'
  if (n >= 1 && n <= 4) return 'guardian'
  if (n >= 5 && n <= 8) return 'walker'
  if (n === 9) return 'patron phase'
  if (n === 10 || n === 11) return 'shrine'
  if (n >= 12 && n <= 15) return 'base guardian'
  return null
}

const side = (n: number): Side => (n === 1 ? 1 : 0)

export function readGame(record: MatchRecord): Game {
  const m = record.match_info
  if (!m || !Array.isArray(m.players) || m.players.length === 0 || !(m.duration_s > 0)) {
    throw new Error('That match record has no players or no length.')
  }
  const players = m.players
    .map((p) => ({ slot: p.player_slot, side: side(p.team), hero: HEROES[p.hero_id] ?? 'Unknown hero' }))
    .sort((a, b) => a.slot - b.slot)

  const deaths = m.players
    .flatMap((p) => (p.death_details ?? []).map((d) => ({ t: d.game_time_s, who: p.player_slot, by: d.killer_player_slot ?? 0 })))
    .sort((a, b) => a.t - b.t || a.who - b.who)

  const falls: Fall[] = []
  for (const o of m.objectives ?? []) {
    const what = building(o.team_objective_id)
    if (what && o.destroyed_time_s) falls.push({ t: o.destroyed_time_s, side: side(o.team), what })
  }
  falls.sort((a, b) => a.t - b.t)

  const souls = new Map<number, [number, number]>()
  for (const p of m.players) {
    for (const s of p.stats ?? []) {
      const at = souls.get(s.time_stamp_s) ?? [0, 0]
      at[side(p.team)] += s.net_worth
      souls.set(s.time_stamp_s, at)
    }
  }

  return {
    id: m.match_id,
    played: m.start_time,
    length: m.duration_s,
    winner: side(m.winning_team),
    players,
    deaths,
    falls,
    bosses: (m.mid_boss ?? [])
      .map((b) => ({ t: b.destroyed_time_s, killed: side(b.team_killed), claimed: side(b.team_claimed) }))
      .sort((a, b) => a.t - b.t),
    pauses: (m.match_pauses ?? [])
      .filter((p) => p.pause_duration_s > 0)
      .map((p) => ({ t: p.game_time_s, d: p.pause_duration_s }))
      .sort((a, b) => a.t - b.t),
    lead: [...souls].map(([t, [a, b]]) => ({ t, by: a - b })).sort((a, b) => a.t - b.t),
  }
}

/** Nobody has a record of this game yet. All that's known is its clock. */
export const isBare = (game: Pick<Game, 'players'>) => game.players.length === 0

/** Seconds of video that have passed since the game clock read 0:00, counting the pauses. */
export function sinceStart(game: Pick<Game, 'pauses'>, t: number): number {
  return t + game.pauses.reduce((sum, p) => (t > p.t ? sum + p.d : sum), 0)
}

/** The other way round: what the game clock reads after that much video. It stands still during a pause. */
export function clockAt(game: Pick<Game, 'pauses'>, video: number): number {
  let paused = 0
  for (const p of game.pauses) {
    if (video <= p.t + paused) break
    if (video < p.t + paused + p.d) return p.t
    paused += p.d
  }
  return video - paused
}
