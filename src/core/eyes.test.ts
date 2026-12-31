import { describe, expect, test } from 'vitest'
import { moments } from './cut.ts'
import { hasEyes, inAll, seenBy, whoSaw, type Paths } from './eyes.ts'
import { readGame, type MatchRecord } from './game.ts'
import { ownDuring } from './found.ts'
import { neutral } from './story.ts'

/** Player 1 stands in the middle, 2 in a corner, and 3 walks from the corner to the middle between second 100 and 110. */
const seconds = Array.from({ length: 600 }, (_, t) => t)
const path = (player_slot: number, x: (t: number) => number) => ({ player_slot, x_min: -10000, y_min: -10000, x_max: 10000, y_max: 10000, x_pos: seconds.map((t) => Math.round(((x(t) + 10000) / 20000) * 1000)), y_pos: seconds.map((t) => Math.round(((x(t) + 10000) / 20000) * 1000)) })
const walk = (t: number) => (t < 100 ? 9000 : t > 110 ? 0 : 9000 - (t - 100) * 900)
const paths: Paths = { interval_s: 1, x_resolution: 1000, y_resolution: 1000, paths: [path(1, () => 0), path(2, () => 9000), path(3, walk)] }

const death = (t: number, by: number, at: number) => ({ game_time_s: t, killer_player_slot: by, death_pos: { x: at, y: at } })
const record = (more: Partial<MatchRecord['match_info']> = {}): MatchRecord => ({
  match_info: {
    match_id: 1,
    start_time: 0,
    duration_s: 580,
    match_mode: 1,
    winning_team: 0,
    match_paths: paths,
    players: [
      { account_id: 11, player_slot: 1, team: 0, hero_id: 1, death_details: [death(300, 2, 0)] },
      { account_id: 22, player_slot: 2, team: 1, hero_id: 2, death_details: [death(50, 3, 9000), death(200, 3, 9000)] },
      { account_id: 33, player_slot: 3, team: 0, hero_id: 3, death_details: [] },
    ],
    mid_boss: [{ team_killed: 0, team_claimed: 0, destroyed_time_s: 400 }],
    ...more,
  },
})

describe('a game through one player\'s eyes', () => {
  const game = readGame(record())
  test('who saw what', () => {
    expect(whoSaw(paths, 50, { x: 9000, y: 9000 })).toEqual([2, 3])
    expect(whoSaw(paths, 200, { x: 100, y: 0 })).toEqual([1, 3])
    // He left the corner a few seconds ago.
    expect(whoSaw(paths, 104, { x: 9000, y: 9000 })).toContain(3)
    expect(whoSaw(null, 50, { x: 0, y: 0 })).toEqual([])
  })
  test('only the fights he was at, and his own kills from anywhere', () => {
    expect(seenBy(game, 1).deaths.map((d) => d.t)).toEqual([300])
    expect(seenBy(game, 2).deaths.map((d) => d.t)).toEqual([50, 200, 300])
    expect(seenBy(game, 3).deaths.map((d) => d.t)).toEqual([50, 200, 300])
    expect(seenBy(game, 2).bosses).toHaveLength(0)
    expect(seenBy(game, 1).bosses).toHaveLength(1)
  })
  test('the first fight he saw is not the first of the game', () => {
    const [first] = moments(seenBy(game, 1))
    expect(neutral(seenBy(game, 1), first!)).toBe('1 kill')
    expect(neutral(game, moments(game)[0]!)).toBe('First blood')
  })
  test('shows have a camera of their own', () => {
    const show = readGame(record({ match_mode: 2 }))
    expect(hasEyes(game)).toBe(true)
    expect(hasEyes(seenBy(game, 1))).toBe(true)
    expect(hasEyes(show)).toBe(false)
    expect(show.players[0]).toEqual({ slot: 1, side: 0, hero: show.players[0]!.hero })
  })
})

describe('whose recordings they are', () => {
  const with_ = (...accounts: number[]) => ({ players: accounts.map((account, i) => ({ slot: i + 1, side: 0 as const, hero: '', account })) })
  test('the one who is in all of them', () => expect(inAll([with_(1, 2), with_(1, 3), with_(1, 2, 4)])).toBe(1))
  test('one of them can be of somebody else', () => expect(inAll([with_(1, 2), with_(1, 3), with_(5, 6)])).toBe(1))
  test('two who always play together could both be it', () => expect(inAll([with_(1, 2), with_(1, 2)])).toBeNull())
  test('a single game says nothing', () => expect(inAll([with_(1)])).toBeNull())
})

test("Street Brawl can't be lined up with a broadcast", () => {
  const line = { hero_id: 1, start_time: 100, match_duration_s: 900, player_team: 0, match_result: 0 }
  expect(ownDuring([{ ...line, match_id: 1, game_mode: 1 }, { ...line, match_id: 2, game_mode: 4 }], 0, 5000).map((g) => g.match)).toEqual([1])
})
