import { describe, expect, test } from 'vitest'
import { inMatches, named, type Played } from '../core/found.ts'
import { readAnswer } from './account.ts'
import { readLength } from './broadcasts.ts'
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
  test.each(all)('$from to $to', ({ from, to }) => {
    const orders = ordersFor({ from, to })
    for (const o of orders) {
      // What Twitch takes: a whole second to end on, 5 to 60 seconds long, and not from before the broadcast.
      expect(Number.isInteger(o.end)).toBe(true)
      expect(o.length).toBeGreaterThanOrEqual(5)
      expect(o.length).toBeLessThanOrEqual(60)
      expect(o.end).toBeGreaterThanOrEqual(o.length)
      expect(o.from).toBeGreaterThanOrEqual(0)
      expect(o.to).toBeLessThanOrEqual(o.length + 1e-9)
    }
    // Laid end to end they are exactly the stretch.
    const at = orders.map((o) => [o.end - o.length + o.from, o.end - o.length + o.to] as const)
    expect(at[0]![0]).toBeCloseTo(from)
    expect(at.at(-1)![1]).toBeCloseTo(to)
    at.slice(1).forEach(([start], i) => expect(start).toBeCloseTo(at[i]![1]))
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
