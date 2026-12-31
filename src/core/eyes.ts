/**
 * A game through one player's eyes. The show's camera goes where the fights are, but a recording of somebody's own screen
 * only has the ones he was at. The match record says where everybody stood each second.
 */
import type { Game } from './game.ts'

/** How far away a fight can be and still be on screen, in the game's own units. In 25 real frames it was over at about this. */
const SIGHT = 2000
/** You can be blown away or jump off right before it happens, so these many seconds before it count too. */
const JUST_NOW = 3

export interface Spot {
  x: number
  y: number
}

/** Where everybody was, second by second, the way the match service writes it: as steps between the two ends of the map. */
export interface Paths {
  interval_s: number
  x_resolution: number
  y_resolution: number
  paths: { player_slot: number; x_min: number; y_min: number; x_max: number; y_max: number; x_pos: number[]; y_pos: number[] }[]
}

/** The players who could see that spot at that second of the game. */
export function whoSaw(where: Paths | null | undefined, t: number, spot: Spot): number[] {
  if (!where?.paths.length) return []
  return where.paths
    .filter((p) => {
      const stepX = (p.x_max - p.x_min) / where.x_resolution
      const stepY = (p.y_max - p.y_min) / where.y_resolution
      const now = Math.floor(t / where.interval_s)
      for (let i = Math.max(0, now - JUST_NOW); i <= now && i < p.x_pos.length; i++) {
        if (Math.hypot(p.x_min + p.x_pos[i]! * stepX - spot.x, p.y_min + p.y_pos[i]! * stepY - spot.y) <= SIGHT) return true
      }
      return false
    })
    .map((p) => p.player_slot)
}

/** Whether the record knows who was where. Shows and tournaments have a camera of their own, so it's left out for them. */
export const hasEyes = (game: Pick<Game, 'deaths' | 'opener'>): boolean => !!(game.opener ?? game.deaths[0])?.near

/** Only what this player was there for. The rest of the game is as it was. */
export function seenBy(game: Game, slot: number): Game {
  return {
    ...game,
    eyes: slot,
    opener: game.opener ?? game.deaths[0],
    deaths: game.deaths.filter((d) => d.who === slot || d.by === slot || d.near?.includes(slot)),
    bosses: game.bosses.filter((b) => b.near?.includes(slot)),
    // Nobody knows who saw a building fall.
    falls: [],
  }
}

/** Whoever recorded these games is in all of them. Null when that could be more than one person. */
export function inAll(games: readonly Pick<Game, 'players'>[]): number | null {
  if (games.length < 2) return null
  const times = new Map<number, number>()
  for (const g of games) for (const { account } of g.players) if (account) times.set(account, (times.get(account) ?? 0) + 1)
  const [first, second] = [...times].sort((a, b) => b[1] - a[1])
  // One game can be somebody else's, like a friend's recording.
  return first && first[1] >= Math.max(2, games.length - 1) && first[1] > (second?.[1] ?? 0) ? first[0] : null
}
