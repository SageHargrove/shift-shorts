import { describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { cut, fights, seconds, spans, spree } from './cut.ts'
import { cutList, timecode } from './editor.ts'
import { clockAt, readGame, sinceStart, type Death, type Game, type MatchRecord } from './game.ts'
import { fromLink, parseClock, startFrom, toLink, videoId, type Entry } from './link.ts'
import { follow, lengthOf, skip, stops, type Stop } from './playback.ts'
import { between, leadAt, outcome, type Names } from './story.ts'

const real = (id: number) =>
  readGame(JSON.parse(readFileSync(new URL(`./fixtures/${id}.json`, import.meta.url), 'utf8')) as MatchRecord)

/** A small made-up game. Slots 1 to 6 are the Hidden King's side, 7 to 12 the Archmother's. */
function game(over: Partial<Game> = {}): Game {
  return {
    id: 1,
    length: 1800,
    winner: 1,
    players: Array.from({ length: 12 }, (_, i) => ({ slot: i + 1, side: i < 6 ? 0 : 1, hero: `Hero ${i + 1}` })),
    deaths: [],
    falls: [],
    bosses: [],
    pauses: [],
    lead: [],
    ...over,
  }
}
const died = (t: number, who: number, by: number): Death => ({ t, who, by })
const names: Names = ['Cloud9', 'YFP']

describe('reading a match record', () => {
  test('keeps twelve players, their deaths and the winner', () => {
    const g = real(155670384)
    expect(g.players).toHaveLength(12)
    expect(g.players.filter((p) => p.side === 0)).toHaveLength(6)
    expect(g.length).toBe(1021)
    expect(g.winner).toBe(1)
    expect(g.deaths.length).toBeGreaterThan(20)
    expect([...g.deaths].sort((a, b) => a.t - b.t)).toEqual(g.deaths)
    expect(g.players.every((p) => p.hero !== 'Unknown hero')).toBe(true)
  })

  test('refuses a record with nothing in it', () => {
    expect(() => readGame({ match_info: { match_id: 1, duration_s: 0, winning_team: 0, players: [] } })).toThrow()
  })
})

describe('the clock', () => {
  test('counts only the pauses already passed', () => {
    const g = game({ pauses: [{ t: 60, d: 63 }, { t: 177, d: 26 }] })
    expect(sinceStart(g, 30)).toBe(30)
    expect(sinceStart(g, 100)).toBe(163)
    expect(sinceStart(g, 435)).toBe(435 + 89)
  })

  test('stands still during a pause', () => {
    const g = game({ pauses: [{ t: 60, d: 63 }] })
    expect(clockAt(g, 59)).toBe(59)
    expect(clockAt(g, 80)).toBe(60)
    expect(clockAt(g, 123)).toBe(60)
    expect(clockAt(g, 130)).toBe(67)
    for (const t of [0, 45, 61, 500]) expect(clockAt(g, sinceStart(g, t))).toBe(t)
  })

  // Read off the show's own video of Night Shift #69: seconds into the video, and the clock on screen.
  test.each([
    [1204, '2:45'],
    [1500, '7:15'],
    [1530, '7:44'],
    [1855, '13:10'],
  ])('puts video second %i at %s in a real game with three pauses', (video, onScreen) => {
    const g = real(155670384)
    expect(Math.abs(startFrom(g, video, parseClock(onScreen)!) - 976)).toBeLessThanOrEqual(1)
  })
})

describe('fights', () => {
  test('are deaths no more than 18 seconds apart', () => {
    const f = fights(game({ deaths: [died(100, 1, 7), died(118, 2, 7), died(137, 8, 3)] }))
    expect(f.map((x) => x.deaths.length)).toEqual([2, 1])
    expect(f[0]!.down).toEqual([2, 0])
  })

  test('name the player with the most kills in 20 seconds', () => {
    expect(spree([died(100, 1, 7), died(104, 2, 7), died(110, 3, 8), died(125, 4, 7)])).toEqual({ by: 7, kills: 2 })
    expect(spree([died(100, 1, 0)]).kills).toBe(0)
  })
})

describe('the cut', () => {
  test('starts before the first death and stays for the reaction', () => {
    const p = cut(game({ deaths: [died(600, 1, 7), died(606, 2, 8)] }))
    expect(p[0]).toMatchObject({ from: 588, to: 612 })
  })

  test('always shows the ending and the biggest fight', () => {
    const big = [1, 2, 3, 4, 5, 6].map((who, i) => died(900 + i * 3, who, 7))
    const small = [300, 400, 500, 1200].flatMap((t) => [died(t, 1, 7), died(t + 5, 8, 2)])
    const p = cut(game({ deaths: [...small, ...big].sort((a, b) => a.t - b.t) }), 1)
    expect(p[p.length - 1]).toMatchObject({ to: 1800, end: true })
    expect(p.some((x) => x.from <= 900 && x.to >= 915)).toBe(true)
  })

  test('would rather show one long even fight than three quick picks', () => {
    const long = [1, 7, 2, 8, 3, 9, 4, 10].map((who, i) => died(400 + i * 9, who, who < 7 ? 7 : 1))
    const picks = [200, 600, 1000].flatMap((t) => [died(t, 1, 7), died(t + 3, 2, 8)])
    const wipe = [1, 2, 3, 4, 5, 6].map((who, i) => died(800 + i * 3, who, 7))
    const deaths = [...long, ...picks, ...wipe].sort((a, b) => a.t - b.t)
    const p = cut(game({ length: 1200, deaths }), 160 / 60)
    expect(p.map((x) => x.deaths.length)).toEqual([8, 6, 0])
  })

  test('fills the time that is left with lone kills', () => {
    const g = game({ deaths: [died(300, 1, 7), died(700, 2, 7), died(1100, 8, 1)] })
    expect(cut(g, 10).map((p) => p.deaths.length)).toEqual([1, 1, 1, 0])
  })

  test('does not skip seven minutes when something happened in them', () => {
    const early = [died(200, 1, 7), died(205, 2, 7)]
    const late = [700, 900, 1100, 1300, 1500].flatMap((t) => [1, 2, 3, 4].map((who, i) => died(t + i * 2, who, 8)))
    const p = cut(game({ deaths: [...early, ...late] }), 2)
    expect(p[0]!.from).toBeLessThan(200)
  })

  test('plays two close parts as one', () => {
    const p = cut(game({ deaths: [died(600, 1, 7), died(604, 2, 7), died(622, 8, 1), died(626, 9, 1)] }))
    expect(p[0]!.deaths).toHaveLength(4)
  })

  test.each([152343093, 38787362, 155670384])('is in order, inside the game, and never overlaps in real game %i', (id) => {
    const g = real(id)
    for (const minutes of [5, 10, Infinity]) {
      const p = cut(g, minutes)
      expect(p[0]!.from).toBeGreaterThanOrEqual(0)
      expect(p[p.length - 1]!.to).toBe(g.length)
      for (let i = 1; i < p.length; i++) expect(p[i]!.from).toBeGreaterThan(p[i - 1]!.to)
    }
    expect(seconds(cut(g, 10))).toBeLessThan(11 * 60)
    expect(seconds(cut(g, 5))).toBeLessThanOrEqual(seconds(cut(g, 10)))
  })

  test('steps over a pause in the middle of a part', () => {
    const g = game({ pauses: [{ t: 610, d: 100 }] })
    const s = spans(g, { from: 600, to: 630 }, 1000)
    expect(s).toHaveLength(2)
    expect(s[0]).toEqual({ from: 1600, to: 1611 })
    expect(s[1]!.from).toBeCloseTo(1710, 1)
    expect(s[1]!.to).toBe(1730)
  })
})

describe('the lines in between', () => {
  const g = game({
    deaths: [died(100, 1, 7), died(300, 8, 1), died(310, 9, 1), died(900, 1, 7), died(905, 2, 7), died(908, 3, 7)],
    falls: [
      { t: 400, side: 1, what: 'walker' },
      { t: 420, side: 1, what: 'guardian' },
      { t: 430, side: 1, what: 'guardian' },
    ],
    bosses: [{ t: 600, killed: 0, claimed: 1 }],
    lead: [{ t: 180, by: 500 }, { t: 720, by: 6200 }],
  })
  const next = { ...cut(g)[0]!, from: 888 }

  test('say what was skipped, most important first, and never more than three things', () => {
    const b = between(g, 200, next, names)
    expect(b.when).toBe('11 minutes later')
    expect(b.facts).toEqual([
      'Cloud9 killed the mid boss, but YFP stole the Rejuvenator.',
      'Cloud9 took a walker and two guardians.',
      'Cloud9 led by about 6k souls.',
    ])
  })

  test('never mention anything from the part about to play', () => {
    const b = between(g, 880, next, names)
    expect(b.when).toBe('Moments later')
    expect(b.facts).toEqual([])
  })

  test('leave the soul count out when it is old', () => {
    expect(leadAt(g, 700)).toBeNull()
    expect(leadAt(g, 730)).toEqual({ side: 0, by: 6200 })
  })

  test('say how a fight ended and who stood out', () => {
    const p = { ...next, to: 920, deaths: g.deaths.slice(3), falls: [], bosses: [], end: false }
    expect(outcome(g, p, names)).toBe('YFP won it 3 for 0. Hero 7 got 3 in 20 seconds.')
  })

  test('name the players when it was one kill', () => {
    const one = game({ deaths: [died(300, 8, 1)] })
    expect(outcome(one, cut(one)[0]!, names)).toBe("First blood. Cloud9's Hero 1 killed Hero 8.")
    expect(outcome(one, cut(one)[0]!, ["POPPERS' PUPILS", 'YFP'])).toContain("PUPILS' Hero 1 killed")
  })

  test('say it once when both sides took the same building', () => {
    const both = game({ falls: [{ t: 600, side: 0, what: 'guardian' }, { t: 605, side: 1, what: 'guardian' }] })
    const p = { from: 580, to: 640, points: 1, deaths: [], falls: both.falls, bosses: [], end: false }
    expect(outcome(both, p, names)).toBe('Each side took a guardian.')
  })

  test('only name the winner after the last part', () => {
    const p = cut(g)
    expect(p.slice(0, -1).every((x) => !outcome(g, x, names).includes('won the game'))).toBe(true)
    expect(outcome(g, p[p.length - 1]!, names)).toContain('YFP won the game.')
  })
})

describe('playing the cut', () => {
  // Two stretches of part 0 (a pause was cut out), then parts 1 and 2.
  const list: Stop[] = [
    { part: 0, from: 100, to: 110 },
    { part: 0, from: 200, to: 210 },
    { part: 1, from: 300, to: 320 },
    { part: 2, from: 400, to: 430 },
  ]

  test('stays inside a stretch and jumps at its end', () => {
    expect(follow(list, 0, 105)).toEqual({ at: 0 })
    expect(follow(list, 0, 110.1)).toEqual({ at: 1, seek: 200 })
    expect(follow(list, 1, 210)).toEqual({ at: 2, seek: 300 })
  })

  test('stops at the end instead of playing on into the desk', () => {
    expect(follow(list, 3, 430.2)).toEqual({ at: 3, done: true })
    expect(follow(list, 3, 900)).toEqual({ at: 3, done: true })
  })

  test('follows the video when someone moved it', () => {
    expect(follow(list, 0, 305)).toEqual({ at: 2 })
    expect(follow(list, 0, 350)).toEqual({ at: 3, seek: 400 })
    expect(follow(list, 3, 0)).toEqual({ at: 0, seek: 100 })
  })

  test('next goes to the next part, not the next stretch', () => {
    expect(skip(list, 0, 105, 1)).toBe(2)
    expect(skip(list, 3, 405, 1)).toBeNull()
  })

  test('back restarts a part, or goes one back when it has only just begun', () => {
    expect(skip(list, 2, 310, -1)).toBe(2)
    expect(skip(list, 2, 301, -1)).toBe(0)
    expect(skip(list, 1, 205, -1)).toBe(0)
    expect(skip(list, 0, 101, -1)).toBe(0)
  })

  test('covers a whole real game in order, without going backwards', () => {
    const g = real(152343093)
    const s = stops(g, cut(g, 10), 4244)
    for (let i = 1; i < s.length; i++) expect(s[i]!.from).toBeGreaterThan(s[i - 1]!.to)
    expect(s[s.length - 1]!.to).toBe(4244 + g.length + 340)
    expect(lengthOf(s) / 60).toBeGreaterThan(8)
  })
})

describe('links', () => {
  test.each([
    ['https://www.youtube.com/watch?v=xtm7R74Z6iU&t=30s', 'xtm7R74Z6iU'],
    ['youtu.be/xtm7R74Z6iU?si=abc', 'xtm7R74Z6iU'],
    ['https://www.youtube.com/live/Rw7dSjhC8lY?si=-A', 'Rw7dSjhC8lY'],
    ['xtm7R74Z6iU', 'xtm7R74Z6iU'],
    ['https://example.com/watch?v=xtm7R74Z6iU', null],
    ['nonsense', null],
  ])('finds the video in %s', (text, id) => expect(videoId(text)).toBe(id))

  test.each([
    ['7:15', 435],
    ['18:58', 1138],
    ['1:02:03', 3723],
    ['75', 75],
    ['7:75', null],
    ['', null],
    ['abc', null],
  ])('reads the clock %s', (text, s) => expect(parseClock(text)).toBe(s))

  test('survive a round trip, odd names included', () => {
    const e: Entry[] = [
      { match: 155670384, video: 'xtm7R74Z6iU', start: 976, names: ['YFP', 'Cloud9'] },
      { match: 155691241, video: 'xtm7R74Z6iU', start: 2894.5, names: ["POPPERS' PUPILS", 'Aimerz+ & Co'] },
    ]
    expect(fromLink('#' + toLink(e))).toEqual(e)
    expect(toLink(e)).not.toContain('%7E')
  })

  test('drop anything that is not a real game', () => {
    expect(fromLink('#/watch?g=abc~1~xtm7R74Z6iU~A~B&g=5~1~bad~A~B')).toEqual([])
    expect(fromLink('#/watch?g=5~10~xtm7R74Z6iU')).toEqual([
      { match: 5, start: 10, video: 'xtm7R74Z6iU', names: ['Hidden King', 'Archmother'] },
    ])
  })
})

describe('the file for editors', () => {
  test('writes video times', () => {
    expect(timecode(3723.44)).toBe('1:02:03.4')
    expect(timecode(59.96)).toBe('0:01:00.0')
  })

  test('has one row per stretch of video', () => {
    const g = real(155670384)
    const parts = cut(g, 10)
    const rows = cutList(g, parts, { match: g.id, video: 'xtm7R74Z6iU', start: 976, names: ['YFP', 'Cloud9'] }).trim().split('\r\n')
    expect(rows).toHaveLength(1 + parts.flatMap((p) => spans(g, p, 976)).length)
    expect(rows[rows.length - 1]).toContain('Cloud9 won the game')
  })
})
