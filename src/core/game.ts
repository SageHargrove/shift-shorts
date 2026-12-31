/**
 * One finished game, boiled down to what the cut needs.
 *
 * The full public match record is about a megabyte. This is a few kilobytes: who was in it, who fell and when,
 * which buildings went down, the mid bosses and the pauses.
 */
import { whoSaw, type Paths, type Spot } from './eyes.ts'
import { HEROES } from './heroes.ts'

/** 0 is the Hidden King's side (amber, left on the broadcast). 1 is the Archmother's (sapphire, right). */
export type Side = 0 | 1

export type Building = 'guardian' | 'walker' | 'base guardian' | 'shrine' | 'patron phase' | 'patron'

export interface Player {
  slot: number
  side: Side
  hero: string
  /** Left out for shows and tournaments. */
  account?: number
}

export interface Death {
  /** Seconds on the game clock. */
  t: number
  who: number
  /** The killer's slot, or 0 when no player gets the kill. */
  by: number
  /** The players who could see it. Left out for shows and tournaments. */
  near?: number[]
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
  near?: number[]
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
  /** Played in a private lobby, the way shows and tournaments do it. */
  lobby?: true
  /** Street Brawl: how long each round was. The clock on screen starts again with every round. */
  rounds?: number[]
  /** Only what the player in this slot saw. */
  eyes?: number
  /** The first death of the whole game, seen or not. */
  opener?: Death
}

/** What the match service answers. Only the parts read here. */
export interface MatchRecord {
  match_info: {
    match_id: number
    start_time: number
    duration_s: number
    match_mode?: number
    winning_team: number
    players: {
      account_id?: number
      player_slot: number
      team: number
      hero_id: number
      death_details?: { game_time_s: number; killer_player_slot?: number | null; death_pos?: Spot | null }[] | null
    }[]
    objectives?: { team: number; team_objective_id: number | string; destroyed_time_s?: number | null }[] | null
    mid_boss?: { team_killed: number; team_claimed: number; destroyed_time_s: number }[] | null
    match_pauses?: { game_time_s: number; pause_duration_s: number }[] | null
    match_paths?: Paths | null
    street_brawl_rounds?: { round_duration_s: number }[] | null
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
/** How the match service writes down a private lobby. */
const PRIVATE = 2
/** Mid boss is in the middle of the map. */
const PIT: Spot = { x: 0, y: 0 }

export function readGame(record: MatchRecord): Game {
  const m = record.match_info
  if (!m || !Array.isArray(m.players) || m.players.length === 0 || !(m.duration_s > 0)) {
    throw new Error('That match record has no players or no length.')
  }
  const lobby = m.match_mode === PRIVATE
  const near = (t: number, spot: Spot | null | undefined) => (!lobby && spot && m.match_paths ? { near: whoSaw(m.match_paths, t, spot) } : {})
  const players = m.players
    .map((p) => ({ slot: p.player_slot, side: side(p.team), hero: HEROES[p.hero_id] ?? 'Unknown hero', ...(!lobby && p.account_id && { account: p.account_id }) }))
    .sort((a, b) => a.slot - b.slot)

  const deaths = m.players
    .flatMap((p) => (p.death_details ?? []).map((d): Death => ({ t: d.game_time_s, who: p.player_slot, by: d.killer_player_slot ?? 0, ...near(d.game_time_s, d.death_pos) })))
    .sort((a, b) => a.t - b.t || a.who - b.who)

  const falls: Fall[] = []
  for (const o of m.objectives ?? []) {
    const what = building(o.team_objective_id)
    if (what && o.destroyed_time_s) falls.push({ t: o.destroyed_time_s, side: side(o.team), what })
  }
  falls.sort((a, b) => a.t - b.t)

  return {
    id: m.match_id,
    played: m.start_time,
    length: m.duration_s,
    winner: side(m.winning_team),
    players,
    deaths,
    falls,
    bosses: (m.mid_boss ?? [])
      .map((b) => ({ t: b.destroyed_time_s, killed: side(b.team_killed), claimed: side(b.team_claimed), ...near(b.destroyed_time_s, PIT) }))
      .sort((a, b) => a.t - b.t),
    pauses: (m.match_pauses ?? [])
      .filter((p) => p.pause_duration_s > 0)
      // The record drops the fraction. In 42 pauses timed on the broadcast that was half a second on average.
      .map((p) => ({ t: p.game_time_s, d: p.pause_duration_s + 0.5 }))
      .sort((a, b) => a.t - b.t),
    ...(lobby && { lobby: true as const }),
    ...(m.street_brawl_rounds?.length && { rounds: m.street_brawl_rounds.map((r) => r.round_duration_s) }),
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
