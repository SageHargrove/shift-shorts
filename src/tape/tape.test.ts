import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { readGame, sinceStart, type Game, type MatchRecord } from '../core/game.ts'
import { CLOCK, NUMBER, readClock, readNumber } from './clock.ts'
import { findGames, group, startOf, type Look } from './find.ts'
import { bitrateOf, sizeOf } from './shape.ts'

const json = <T>(path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as T
const corners = json<{ clocks: { says: number | null; pixels: string }[]; numbers: { match: number; pixels: string[] } }>('./fixtures/corners.json')
const pixels = (text: string) => Float32Array.from(Buffer.from(text, 'base64'))
const game = readGame(json<MatchRecord>('../core/fixtures/155670384.json'))

describe('reading the corners of the picture', () => {
  test.each(corners.clocks)('the clock says $says', ({ says, pixels: p }) => expect(readClock(pixels(p))).toBe(says))

  test('noise is not a clock', () => {
    let seed = 7
    const noise = () => (seed = (seed * 16807) % 2147483647) % 256
    for (let i = 0; i < 100; i++) expect(readClock(Float32Array.from({ length: CLOCK.width * CLOCK.height }, noise))).toBeNull()
  })

  test('the match number is among the first guesses', () => {
    expect(readNumber(corners.numbers.pixels.map(pixels)).slice(0, 3)).toContain(corners.numbers.match)
    expect(readNumber([])).toEqual([])
    expect(readNumber([new Float32Array(NUMBER.width * NUMBER.height)])).toEqual([])
  })
})

describe('finding the games', () => {
  const number = pixels(corners.numbers.pixels[0]!)
  const numbers = corners.numbers.pixels.map(pixels)

  /** What a look every four seconds sees of a game that starts at `start`: pauses, a replay on the desk, and nothing around it. */
  function looks(g: Game, start: number, until = Infinity): Look[] {
    const end = start + sinceStart(g, g.length)
    const out: Look[] = []
    for (let at = start - 120.3; at < end + 200 && at < until; at += 4) {
      let clock: number | null = null
      if (at >= start && at <= end) {
        clock = Math.floor(at - start)
        for (const p of g.pauses) if (sinceStart(g, p.t) < at - start) clock = Math.floor(Math.max(p.t, clock - p.d))
      } else if (at > end + 40 && at < end + 52) clock = 700
      out.push({ at, clock, number: numbers[out.length % numbers.length] ?? number })
    }
    return out
  }
  const service = async (match: number): Promise<Game> => {
    if (match !== game.id) throw new Error('No such match.')
    return game
  }

  test('a game with pauses stays in one piece, and a replay on the desk is left out', () => {
    const g = group(looks(game, 500))
    expect(g).toHaveLength(1)
    expect(Math.max(...g[0]!.map((l) => l.clock))).toBeLessThanOrEqual(game.length)
  })

  test('knows which match it is and when it starts', async () => {
    const { found, unread } = await findGames(looks(game, 500), service)
    expect(unread).toEqual([])
    expect(found).toHaveLength(1)
    expect(found[0]!.match).toBe(game.id)
    expect(Math.abs(found[0]!.start - 500)).toBeLessThan(1)
  })

  test('a recording that stops halfway through still counts', async () => {
    const { found } = await findGames(looks(game, 500, 1100), service)
    expect(found.map((f) => f.match)).toEqual([game.id])
  })

  test('a match nobody has a record of is left for you to type in', async () => {
    const { found, unread } = await findGames(looks(game, 500), () => Promise.reject(new Error('No.')))
    expect(found).toEqual([])
    expect(startOf(game, unread[0]!.looks as Parameters<typeof startOf>[1], 1800)).toBeCloseTo(500, 0)
  })

  test('the wrong match does not fit', () => {
    const [seen] = group(looks(game, 500))
    expect(startOf({ ...game, length: 600 }, seen!, 1800)).toBeNull()
    expect(startOf({ ...game, pauses: [{ t: 300, d: 90 }] }, seen!, 1800)).toBeNull()
  })
})

test('clips have sizes a video can have', () => {
  expect(sizeOf('wide', 1919, 1079)).toEqual({ width: 1918, height: 1078 })
  expect(sizeOf('tall', 1280, 720)).toEqual({ width: 1080, height: 1920 })
})

test('the bitrate is a whole number, whatever the frame rate', () => {
  for (const rate of [23.976, 30, 59.94, 60.0001]) expect(Number.isInteger(bitrateOf({ width: 1920, height: 1080 }, rate))).toBe(true)
})
