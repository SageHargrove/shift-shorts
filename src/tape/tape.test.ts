import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { moments } from '../core/cut.ts'
import { clockAt, isBare, readGame, sinceStart, type Game, type MatchRecord } from '../core/game.ts'
import { CLOCK, FACES, NUMBER, readClock, readNumber } from './clock.ts'
import { around, shrink, type Plane, type Spot } from './corner.ts'
import { type Look, byClock, findGames, group, startOf, startOfRounds, startSoFar } from './find.ts'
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

describe('cutting a corner out of a picture', () => {
  /** A picture that gets brighter to the right and down, padded the way video memory is. */
  const picture = (width: number, height: number, piece: Spot): Plane => {
    const stride = piece.width + 6
    const data = new Uint8Array(10 + stride * piece.height)
    for (let y = 0; y < piece.height; y++) for (let x = 0; x < piece.width; x++) data[10 + y * stride + x] = Math.round((200 * (piece.x + x + 0.5)) / width + (50 * (piece.y + y + 0.5)) / height)
    return { data, offset: 10, stride, ...piece }
  }

  test.each([1, 2 / 3, 4 / 3, 2])('gives the same spot at %f times the size', (k) => {
    const [width, height] = [1920 * k, 1080 * k]
    const scale = { x: k, y: k }
    for (const spot of [CLOCK, NUMBER]) {
      const piece = around(spot, scale, width, height)
      expect([piece.x, piece.y, piece.width, piece.height].every((n) => n % 2 === 0)).toBe(true)
      const out = shrink(picture(width, height, piece), spot, scale)
      expect(out).toHaveLength(spot.width * spot.height)
      const want = (x: number, y: number) => (200 * (spot.x + x + 0.5)) / 1920 + (50 * (spot.y + y + 0.5)) / 1080
      for (const [x, y] of [[0, 0], [20, 11], [spot.width - 1, spot.height - 1]] as const) expect(Math.abs(out[y * spot.width + x]! - want(x, y))).toBeLessThan(1)
    }
  })

  test('stays inside the picture', () => {
    const piece = around({ x: 1900, y: 1060, width: 20, height: 20 }, { x: 1, y: 1 }, 1920, 1080)
    expect(piece.x + piece.width).toBeLessThanOrEqual(1920)
    expect(piece.y + piece.height).toBeLessThanOrEqual(1080)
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
      if (at >= start && at <= end) clock = Math.floor(clockAt(g, at - start))
      else if (at > end + 40 && at < end + 52) clock = 700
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

  describe('from a few seconds of watching', () => {
    /** Four looks a second from `from` on, of a game that starts at 500 in the video. */
    const watch = (from: number, seconds: number, clock = (at: number) => Math.floor(clockAt(game, at - 500))) =>
      Array.from({ length: seconds * 4 }, (_, i) => ({ at: from + i / 4, clock: clock(from + i / 4) }))

    test('says where it starts, pauses before that included', () => {
      expect(startSoFar(game, watch(700, 3))).toBeCloseTo(500, 0)
      expect(startSoFar(game, watch(1100, 3))).toBeCloseTo(500, 0)
    })

    test('the same however the looks fall between two seconds of the clock', () => {
      for (let i = 0; i < 20; i++) expect(Math.abs(startSoFar(game, watch(700 + i / 20, 2.25))! - 500)).toBeLessThan(0.21)
    })

    test('a few wrong readings and the picture from before the jump do no harm', () => {
      const wrong = [{ at: 700, clock: 34 }, { at: 700.25, clock: 34 }, { at: 700.5, clock: 599 }]
      expect(startSoFar(game, [...wrong, ...watch(701, 3)])).toBeCloseTo(500, 0)
    })

    test('waits until there is enough, and the clock has moved', () => {
      expect(startSoFar(game, watch(700, 1))).toBeNull()
      expect(startSoFar(game, watch(700, 6, () => 60))).toBeNull()
      expect(startSoFar(game, [])).toBeNull()
    })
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
    expect(unread[0]!.guess).toBe(game.id)
    expect(startOf(game, unread[0]!.looks, 1800)).toBeCloseTo(500, 0)
  })

  test('a game that just ended is asked for properly once, after the guesses came up empty', async () => {
    const asked: number[] = []
    const { found } = await findGames(looks(game, 500), async (match, guess) => {
      if (guess) throw new Error('Not yet.')
      asked.push(match)
      return service(match)
    })
    expect(found.map((f) => f.match)).toEqual([game.id])
    expect(asked).toEqual([game.id])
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
  for (const rate of [23.976, 30, 59.94, 60.0001]) expect(Number.isInteger(bitrateOf({ width: 1920, height: 1080 }, rate, 60e6))).toBe(true)
  // A clip from Twitch comes with about 6.5 Mbps, and a recording can have far more than it needs.
  expect(bitrateOf({ width: 1920, height: 1080 }, 60, 6.5e6)).toBe(13e6)
  expect(bitrateOf({ width: 1920, height: 1080 }, 60, 60e6)).toBeLessThan(17e6)
})

describe('a game nobody has a record of', () => {
  /** Looks at a clock that starts at second 500.3 of the video and stands still for 90 seconds at 5:00. */
  const looks = Array.from({ length: 300 }, (_, i) => {
    const at = 520 + i * 4.1
    const run = at - 500.3
    return { at, clock: Math.floor(run < 300 ? run : run < 390 ? 300 : run - 90), number: new Float32Array() }
  })
  const { game, start } = byClock(7, looks)
  test('starts where its clock did', () => expect(Math.abs(start - 500.3)).toBeLessThan(1))
  test('stood still when its clock did', () => {
    expect(game.pauses).toHaveLength(1)
    expect(Math.abs(game.pauses[0]!.t - 300)).toBeLessThan(5)
    expect(Math.abs(game.pauses[0]!.d - 90)).toBeLessThan(5)
    for (const l of looks) expect(Math.abs(start + sinceStart(game, l.clock) - l.at)).toBeLessThan(l.clock === 300 ? 95 : 5)
  })
  test('has nothing to list but its end', () => {
    expect(isBare(game)).toBe(true)
    expect(moments(game).map((p) => p.to)).toEqual([game.length])
  })
})

describe("the clock on a player's own screen", () => {
  // Cut out at 912, 12 of a 1920 by 1080 picture, 96 by 32 pixels.
  const own = json<{ says: number; pixels: string }[]>('./fixtures/own-screen.json')
  const { spot, size } = FACES[1]!
  test.each(own)('says $says', ({ says, pixels: p }) => {
    const plane: Plane = { data: Uint8Array.from(p, (c) => (c.charCodeAt(0) - 65) * 16 + 8), offset: 0, stride: 96, x: 912, y: 12, width: 96, height: 32 }
    expect(readClock(shrink(plane, spot, { x: size, y: size }))).toBe(says)
  })
})

describe('games outside of a show', () => {
  const none = new Float32Array()
  /** The clock every four seconds, from the second it said 0:00 to `for_` seconds later. */
  const steady = (at: number, for_: number) => Array.from({ length: Math.floor(for_ / 4) }, (_, i) => ({ at: at + 0.5 + i * 4, clock: i * 4, number: none }))
  /** The shopping before a round, when it counts down. */
  const shop = (at: number) => Array.from({ length: 9 }, (_, i) => ({ at: at + i * 4, clock: 40 - i * 4, number: none }))
  // Match 147205362, timed on a real recording: its first round began at 118 and the game itself at 82.
  const rounds = [123, 71, 195, 77, 246]
  const zeros = [118, 286, 408, 661, 790]
  const looks = zeros.flatMap((z, i) => [...shop(z - 40), ...steady(z, rounds[i]! - 6)])

  test('Street Brawl is lined up by its rounds', () => {
    for (const near of [500, 900]) expect(startOfRounds({ length: 954, rounds }, looks, near)).toBeCloseTo(82, 0)
  })
  test('also when the recording began in the middle', () => expect(startOfRounds({ length: 954, rounds }, looks.filter((l) => l.at > 620), 900)).toBeCloseTo(82, 0))
  test('but not without its last round, or in another game', () => {
    expect(startOfRounds({ length: 954, rounds }, looks.filter((l) => l.at < 600), 500)).toBeNull()
    expect(startOfRounds({ length: 900, rounds: [90, 160, 60, 140] }, looks, 500)).toBeNull()
  })
  test('its rounds are never taken for the whole game', () => expect(startOf({ rounds, length: 250, pauses: [] } as unknown as Game, steady(0, 246), 300)).toBeNull())

  test('the clock of a public game runs on after the end, the one of a show stops', () => {
    const over = steady(20, 1012)
    const game = { length: 1000, pauses: [] } as unknown as Game
    expect(startOf(game, over, 1040)).toBeCloseTo(20, 0)
    expect(startOf({ ...game, lobby: true }, over, 1040)).toBeNull()
  })
})
