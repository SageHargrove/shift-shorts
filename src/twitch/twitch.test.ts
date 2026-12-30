import { describe, expect, test } from 'vitest'
import { HEROES } from '../core/heroes.ts'
import { inMatches, named, ownDuring, type HistoryLine, type Played } from '../core/found.ts'
import { showName } from '../ui/NewShows.tsx'
import { readAnswer } from './account.ts'
import { readLength } from './broadcasts.ts'
import { beginsAt } from '../tape/begins.ts'
import { ordersFor } from './clip.ts'

describe('clips to ask Twitch for', () => {
  const all = [
    { from: 1000, to: 1018 },
    { from: 1000.4, to: 1001.4 },
    { from: 17857.1, to: 17982.1 },
    { from: 3, to: 21 },
    { from: 0, to: 1 },
    { from: 500, to: 1100 },
  ]
  const loud = 1
  test.each(all)('$from to $to', ({ from, to }) => {
    const orders = ordersFor([{ from, to, loud }])
    for (const o of orders) {
      // What Twitch takes: a whole second to end on, 5 to 60 seconds long, and not from before the broadcast.
      expect(Number.isInteger(o.end)).toBe(true)
      expect(o.length).toBeGreaterThanOrEqual(5)
      expect(o.length).toBeLessThanOrEqual(60)
      expect(o.end).toBeGreaterThanOrEqual(o.length)
      expect(o.wanted).toHaveLength(1)
      expect(o.wanted[0]!.from).toBeGreaterThanOrEqual(0)
      expect(o.wanted[0]!.to).toBeLessThanOrEqual(o.length + 1e-9)
    }
    // Laid end to end they are exactly the stretch.
    const at = orders.map((o) => [o.end - o.length + o.wanted[0]!.from, o.end - o.length + o.wanted[0]!.to] as const)
    expect(at[0]![0]).toBeCloseTo(from)
    expect(at.at(-1)![1]).toBeCloseTo(to)
    at.slice(1).forEach(([start], i) => expect(start).toBeCloseTo(at[i]![1]))
  })
  test('leave room for a clip that starts too early', () => {
    for (const o of ordersFor([{ from: 1000, to: 1100, loud }])) expect(o.length - o.wanted.at(-1)!.to).toBeGreaterThanOrEqual(4.9)
  })
  test('never ask for more than there is', () => {
    const [o] = ordersFor([{ from: 980, to: 999, loud }], 1000.7)
    expect(o!.end).toBe(1000)
    expect(o!.wanted[0]!.to).toBeCloseTo(o!.length - 1)
  })
  test('take slices that are close together from one clip', () => {
    const orders = ordersFor([{ from: 1000, to: 1010, loud }, { from: 1015, to: 1030, loud: 2 }, { from: 1032, to: 1052, loud }, { from: 1055, to: 1060, loud }])
    expect(orders.map((o) => o.wanted.length)).toEqual([3, 1])
    const [o] = orders
    expect(o!.length).toBeLessThanOrEqual(60)
    expect(o!.wanted.map((w) => [Math.round(o!.end - o!.length + w.from), Math.round(o!.end - o!.length + w.to), w.loud])).toEqual([[1000, 1010, 1], [1015, 1030, 2], [1032, 1052, 1]])
  })
})

describe('where a clip from Twitch really starts', () => {
  // Looks at a clip that starts at 61.07 on the game clock, in a video where that clock reads 0:00 at 17.6.
  const look = (from: number, count = 30) => Array.from({ length: count }, (_, i) => ({ at: 0.1 + i * 0.29, clock: Math.floor(from + 0.1 + i * 0.29) }))
  const secondOf = (clock: number) => 17.6 + clock
  test('is read off the game clock, to a fraction of a second', () => {
    for (const from of [61.07, 61.5, 61.93]) expect(Math.abs(beginsAt(look(from), secondOf)! - (17.6 + from))).toBeLessThan(0.2)
  })
  test('some wrong readings change nothing', () => {
    const ticks = look(61.07).map((t, i) => (i % 5 === 2 ? { ...t, clock: t.clock + 40 } : t))
    expect(Math.abs(beginsAt(ticks, secondOf)! - 78.67)).toBeLessThan(0.2)
  })
  test('is unknown without a clock, with too few looks or with a clock that stands still', () => {
    expect(beginsAt([], secondOf)).toBeNull()
    expect(beginsAt(look(61, 7), secondOf)).toBeNull()
    expect(beginsAt(look(61).map((t) => ({ ...t, clock: 61 })), secondOf)).toBeNull()
  })
})

describe('coming back from Twitch', () => {
  const asked = JSON.stringify({ state: 'abc', back: '#/shift/69/na-finals' })
  const at = (address: string) => new URL(address, 'https://example.com/shift-shorts/')
  test('takes the pass when it answers our own question', () =>
    expect(readAnswer(at('#access_token=xyz&scope=a&state=abc&token_type=bearer'), asked)).toEqual({ back: '#/shift/69/na-finals', pass: 'xyz' }))
  test('does not take a pass that answers something else', () => {
    expect(readAnswer(at('#access_token=xyz&state=other'), asked)).toEqual({ back: '#/shift/69/na-finals' })
    expect(readAnswer(at('#access_token=xyz&state=abc'), null)).toEqual({ back: '' })
    expect(readAnswer(at('#access_token=xyz'), JSON.stringify({ back: '#/any' }))).toEqual({ back: '#/any' })
  })
  test('knows when you said no', () => expect(readAnswer(at('?error=access_denied&state=abc'), asked)).toEqual({ back: '#/shift/69/na-finals' }))
  test('leaves every other address alone', () => {
    for (const address of ['', '#/', '#/twitch', '?x=1#/any?hand']) expect(readAnswer(at(address), asked)).toBeNull()
  })
})

test.each([
  ['6h20m50s', 22850],
  ['39m49s', 2389],
  ['59s', 59],
  ['2h', 7200],
])('a broadcast of %s', (text, seconds) => expect(readLength(text)).toBe(seconds))

describe('games found by who played', () => {
  const teams = { 1: 'YFP', 2: 'YFP', 3: 'Cloud9', 4: 'Cloud9', 5: 'OT' }
  const players = (...sides: [number, 0 | 1][]) => sides.map(([account_id, side]) => ({ account_id, team: `Team${side}` }))
  const listed = (who: ReturnType<typeof players>) => named({ match_id: 7, start_time: '2026-12-16 21:23:04', duration_s: 2087, players: who }, teams)

  test('are named after the teams', () => {
    expect(listed(players([1, 0], [2, 0], [3, 1], [4, 1], [99, 1]))).toEqual({ match: 7, played: Date.UTC(2026, 11, 16, 21, 23, 4) / 1000, length: 2087, names: ['YFP', 'Cloud9'] })
  })
  test('one player on loan does not name a team', () => expect(listed(players([5, 0], [98, 0], [3, 1], [4, 1])).names).toEqual(['Hidden King', 'Cloud9']))

  test('in a row between the same teams they are one match', () => {
    const game = (match: number, a: string, b: string): Played => ({ match, played: match, length: 1, names: [a, b] })
    const games = [game(1, 'A', 'B'), game(2, 'B', 'A'), game(3, 'C', 'A'), game(4, 'A', 'B'), game(5, 'Hidden King', 'B'), game(6, 'Hidden King', 'B')]
    expect(inMatches(games).map((m) => m.map((g) => g.match))).toEqual([[1, 2], [3], [4], [5], [6]])
  })
})

describe("the games on someone's own channel", () => {
  const line = (over: Partial<HistoryLine>): HistoryLine => ({
    match_id: 1, hero_id: 13, start_time: 1000, match_duration_s: 1800, player_team: 0, match_result: 0, ...over,
  })
  test('only the ones played while it was on, oldest first', () => {
    const lines = [line({ match_id: 4, start_time: 9000 }), line({ match_id: 3, start_time: 7000 }), line({ match_id: 2, start_time: 4980 }), line({ match_id: 1, start_time: 3000 })]
    expect(ownDuring(lines, 5000, 9000).map((g) => g.match)).toEqual([2, 3])
  })
  test('a game that ends right after going live does not count', () => {
    expect(ownDuring([line({ start_time: 3260 })], 5000, 9000)).toEqual([])
    expect(ownDuring([line({ start_time: 3330 })], 5000, 9000)).toHaveLength(1)
  })
  test('says who he played and whether his side won', () => {
    const [won, lost] = ownDuring([line({ player_team: 1, match_result: 1 }), line({ start_time: 1001, player_team: 1, match_result: 0, hero_id: 99999 })], 0, 9999)
    expect(won).toEqual({ match: 1, played: 1000, length: 1800, hero: HEROES[13], won: true })
    expect(lost).toMatchObject({ hero: 'Unknown hero', won: false })
  })
})

test('a new show is named without saying who is in it', () => {
  expect(showName('Deadlock Night Shift #70 | EU Finals - A vs B (BO3)')).toBe('Night Shift #70')
  expect(showName('')).toBe('Night Shift')
})
