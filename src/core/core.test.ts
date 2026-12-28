import { describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { add, clipsOf, fromRanges, pickAll, pickBest, pickNone, readEdits, remove, toRanges, trim, untrim, within, type Clip } from './clips.ts'
import { cut, fights, moments, seconds, spans, spree, type Span } from './cut.ts'
import { clockAt, readGame, sinceStart, type Death, type Game, type MatchRecord } from './game.ts'
import { fromLink, parseClock, startFrom, toLink, videoId, type Entry } from './link.ts'
import { clipAt, follow, lengthOf, step, stops } from './playback.ts'
import { between, clock, inHours, leadAt, neutral, outcome, type Names } from './story.ts'

const real = (id: number) =>
  readGame(JSON.parse(readFileSync(new URL(`./fixtures/${id}.json`, import.meta.url), 'utf8')) as MatchRecord)

/** A small made-up game. Slots 1 to 6 are the Hidden King's side, 7 to 12 the Archmother's. */
function game(over: Partial<Game> = {}): Game {
  return {
    id: 1,
    played: 0,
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
    expect(() => readGame({ match_info: { match_id: 1, start_time: 0, duration_s: 0, winning_team: 0, players: [] } })).toThrow()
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

describe('picking and trimming', () => {
  const g = real(155670384)
  const start = pickBest(g, 10)
  const at = (edits = start) => clipsOf(g, edits)

  test('starts with the best ten minutes picked, out of every moment in the game', () => {
    expect(at()).toHaveLength(moments(g).length)
    expect(seconds(at().filter((c) => c.on))).toBeLessThan(11 * 60)
    expect(at().every((c, i, all) => !i || c.from >= all[i - 1]!.from)).toBe(true)
  })

  test('all and none', () => {
    expect(at(pickAll(g, start)).every((c) => c.on)).toBe(true)
    expect(at(pickNone(start)).some((c) => c.on)).toBe(false)
  })

  test('moving an edge changes what is in the clip, and picks it', () => {
    const c = at()[3]!
    const e = trim(g, pickNone(start), c, 'from', c.part.deaths[0]!.t + 1)
    const after = at(e).find((x) => x.id === c.id)!
    expect(after).toMatchObject({ on: true, to: c.to, moved: { from: true, to: false } })
    expect(after.part.deaths).toHaveLength(c.part.deaths.length - 1)
    expect(at(untrim(e, c.id)).find((x) => x.id === c.id)).toMatchObject({ from: c.from, moved: { from: false } })
  })

  test('an edge stops a second before the other one, and a minute after the game', () => {
    const c = at().at(-1)!
    expect(at(trim(g, start, c, 'from', 9999)).at(-1)!.from).toBe(c.to - 1)
    expect(at(trim(g, start, c, 'to', 9999)).at(-1)!.to).toBe(g.length + 60)
    expect(at(trim(g, start, at()[0]!, 'from', -9999))[0]!.from).toBe(-15)
  })

  test('a clip made by hand is picked, can be trimmed, and can be removed', () => {
    const made = add(g, start, 300)
    const mine = (e = made.edits) => at(e).find((c) => c.id === made.id)
    expect(mine()).toMatchObject({ from: 290, to: 310, on: true, own: true })
    expect(mine(trim(g, made.edits, mine()!, 'to', 305))).toMatchObject({ from: 290, to: 305 })
    expect(add(g, made.edits, 500).id).not.toBe(made.id)
    expect(mine(remove(made.edits, made.id))).toBeUndefined()
    // Asking for the best five minutes keeps it.
    expect(mine(pickBest(g, 5, made.edits))).toMatchObject({ on: true })
  })

  test('a recording that starts late or stops early only has some of them', () => {
    const all = at(pickAll(g, start))
    // The clock reads 0:00 a minute before the recording starts, and it stops at 600 seconds.
    const here = within(g, all, -60, 600)
    expect(here.map((c) => !!c.missing)).toEqual(all.map((c) => sinceStart(g, c.from) < 60 || sinceStart(g, c.to) > 661))
    expect(here.some((c) => c.missing && c.on)).toBe(false)
    expect(within(g, all, 976, Infinity)).toEqual(all)
  })

  test('survive a trip through a link, trims and all', () => {
    const c = at()[2]!
    const e = add(g, trim(g, pickBest(g, 5), c, 'to', c.to + 3.5), 300).edits
    const back = clipsOf(g, fromRanges(g, toRanges(at(e))))
    expect(toRanges(back)).toEqual(toRanges(at(e)))
    expect(back.find((x) => x.id === c.id)).toMatchObject({ to: c.to + 3.5, on: true })
    expect(back.filter((x) => x.own)).toHaveLength(1)
  })

  test('nonsense in a link or in storage is dropped', () => {
    expect(fromRanges(g, [[5, 5], [99999, 99999.5]]).on).toEqual([])
    expect(readEdits(JSON.stringify(start))).toEqual(start)
    for (const bad of [null, '', '{', '[]', '{"on":[1]}', '{"on":[],"trims":{"a":[1]},"own":{}}']) expect(readEdits(bad)).toBeNull()
  })
})

describe('the words', () => {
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

  test('say what was skipped, most important first, and never more than three things', () => {
    const b = between(g, 200, 888, names)
    expect(b.when).toBe('11 min later')
    expect(b.facts).toEqual(['YFP stole mid boss', 'Cloud9 up 6k'])
  })

  test('name a team once when it did the most and is ahead', () => {
    const g = game({ falls: [{ t: 300, side: 1, what: 'walker' }], lead: [{ t: 400, by: 5200 }] })
    expect(between(g, 200, 420, names).facts).toEqual(['Cloud9 took a walker, up 5k'])
    expect(between({ ...g, lead: [{ t: 400, by: -5200 }] }, 200, 420, names).facts).toEqual(['Cloud9 took a walker', 'YFP up 5k'])
    expect(between({ ...g, lead: [{ t: 400, by: 300 }] }, 200, 420, names).facts).toEqual(['Cloud9 took a walker', 'Souls even'])
  })

  test('never mention anything from the clip about to play', () => {
    expect(between(g, 880, 888, names)).toEqual({ when: 'Right after', facts: [] })
  })

  test('leave the soul count out when it is old', () => {
    expect(leadAt(g, 700)).toBeNull()
    expect(leadAt(g, 730)).toEqual({ side: 0, by: 6200 })
  })

  test('say how a fight ended and who stood out, or nothing about it', () => {
    const p = moments(g).find((x) => x.deaths.length === 3)!
    expect(outcome(g, p, names)).toBe('YFP 3 for 0. Hero 7 got 3')
    expect(neutral(g, p)).toBe('3 kills')
  })

  test('put a fight and what it won in one line', () => {
    const won = game({
      deaths: [died(500, 1, 7), died(505, 2, 8)],
      falls: [{ t: 508, side: 0, what: 'walker' }],
      bosses: [{ t: 510, killed: 1, claimed: 1 }],
    })
    expect(outcome(won, moments(won)[0]!, names)).toBe('YFP 2 for 0 plus mid boss and a walker')
    const traded = { ...won, falls: [...won.falls, { t: 509, side: 1 as const, what: 'guardian' as const }] }
    expect(outcome(traded, moments(traded)[0]!, names)).toBe('YFP 2 for 0. YFP took mid boss and a walker')
    const last = game({ deaths: [died(1770, 1, 7), died(1775, 2, 8)] })
    expect(outcome(last, moments(last)[0]!, names)).toBe('YFP won, 2 for 0')
    expect(outcome({ ...last, winner: 0 }, moments(last)[0]!, names)).toBe('Cloud9 won. YFP 2 for 0')
  })

  test('name the players when it was one kill', () => {
    const one = game({ deaths: [died(300, 8, 1)] })
    expect(outcome(one, moments(one)[0]!, names)).toBe('First blood, Hero 1 killed Hero 8')
    expect(neutral(one, moments(one)[0]!)).toBe('First blood')
  })

  test('say it once when both sides took the same building', () => {
    const both = game({ falls: [{ t: 600, side: 0, what: 'guardian' }, { t: 605, side: 1, what: 'guardian' }] })
    expect(between(both, 0, 700, names).facts).toEqual(['Both took a guardian'])
  })

  test('only name the winner at the end', () => {
    const all = moments(g)
    expect(all.slice(0, -1).some((p) => outcome(g, p, names).includes('won'))).toBe(false)
    expect(outcome(g, all.at(-1)!, names)).toBe('YFP won')
    expect(neutral(g, all.at(-1)!)).toBe('The end')
  })

  test('never give a result away while spoilers are off', () => {
    for (const id of [152343093, 38787362, 155670384]) {
      const r = real(id)
      for (const p of moments(r)) expect(neutral(r, p)).not.toMatch(new RegExp(['won', 'took', 'stole', 'killed', ' for ', ...names].join('|')))
    }
  })

  test('write the clock, before the start too', () => expect([clock(75.9), clock(0), clock(-8)]).toEqual(['1:15', '0:00', '-0:08']))
})

describe('playing the picks', () => {
  const clip = (from: number, to: number, over: Partial<Clip> = {}): Clip => ({ id: `m${from}`, from, to, on: true, own: false, moved: { from: false, to: false }, part: moments(game())[0]!, ...over })
  const no = game()
  const list: Span[] = [
    { from: 100, to: 110 },
    { from: 200, to: 210 },
    { from: 300, to: 320 },
  ]

  test('leaves out what is not picked', () => {
    expect(stops(no, [clip(10, 20), clip(50, 60, { on: false }), clip(90, 99)], 1000)).toEqual([{ from: 1010, to: 1020 }, { from: 1090, to: 1099 }])
  })

  test('plays on through a gap too short to jump over, unless you cut there yourself', () => {
    expect(stops(no, [clip(10, 20), clip(30, 40)], 0)).toEqual([{ from: 10, to: 40 }])
    expect(stops(no, [clip(10, 20, { moved: { from: false, to: true } }), clip(30, 40)], 0)).toHaveLength(2)
    expect(stops(no, [clip(10, 35, { moved: { from: false, to: true } }), clip(30, 40)], 0)).toEqual([{ from: 10, to: 40 }])
  })

  test('stays inside a stretch, jumps at its end, and stops after the last', () => {
    expect(follow(list, 0, 105)).toEqual({ at: 0 })
    expect(follow(list, 0, 110.1)).toEqual({ at: 1, seek: 200 })
    expect(follow(list, 2, 320.2)).toEqual({ at: 2, done: true })
  })

  test('lets you watch whatever you drag to, until the next pick', () => {
    expect(follow(list, 0, 150)).toEqual({ at: -1 })
    expect(follow(list, -1, 199)).toEqual({ at: -1 })
    expect(follow(list, -1, 200.1)).toEqual({ at: 1 })
    expect(follow(list, 2, 105)).toEqual({ at: 0 })
  })

  test('next and back go from pick to pick', () => {
    const all = [clip(10, 30), clip(50, 60, { on: false }), clip(90, 120)]
    expect(step(all, 15, 1)?.from).toBe(90)
    expect(step(all, 95, 1)).toBeNull()
    expect(step(all, 100, -1)?.from).toBe(90)
    expect(step(all, 91, -1)?.from).toBe(10)
    expect(step(all, 0, -1)?.from).toBe(10)
  })

  test('finds the clip under the playhead, a picked one first', () => {
    const all = [clip(10, 30), clip(20, 40, { on: false }), clip(35, 50)]
    expect(clipAt(all, 25)?.from).toBe(10)
    expect(clipAt(all, 32)?.from).toBe(20)
    expect(clipAt(all, 36)?.from).toBe(35)
    expect(clipAt(all, 60)).toBeNull()
  })

  test('covers a whole real game in order, without going backwards', () => {
    const g = real(152343093)
    const s = stops(g, clipsOf(g, pickBest(g, 10)), 4244)
    for (let i = 1; i < s.length; i++) expect(s[i]!.from).toBeGreaterThan(s[i - 1]!.to)
    expect(s.at(-1)!.to).toBe(4244 + g.length + 340)
    expect(lengthOf(s) / 60).toBeGreaterThan(8)
    // The same cut the picking rules were measured with.
    expect(lengthOf(s)).toBeCloseTo(cut(g, 10).flatMap((p) => spans(g, p, 4244)).reduce((n, x) => n + x.to - x.from, 0), 5)
  })
})

describe('links', () => {
  test.each([
    ['https://www.youtube.com/watch?v=xtm7R74Z6iU&t=30s', 'xtm7R74Z6iU'],
    ['youtu.be/xtm7R74Z6iU?si=abc', 'xtm7R74Z6iU'],
    ['https://www.youtube.com/live/Rw7dSjhC8lY?si=-A', 'Rw7dSjhC8lY'],
    ['xtm7R74Z6iU', 'xtm7R74Z6iU'],
    ['https://www.twitch.tv/videos/2960648586?t=4h55m38s', 'v2960648586'],
    ['twitch.tv/deadlocknightshift/v/2960648586', 'v2960648586'],
    ['https://www.twitch.tv/deadlocknightshift', null],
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

  test('survive a round trip, odd names and picks included', () => {
    const games: Entry[] = [
      { match: 155670384, video: 'xtm7R74Z6iU', start: 976, names: ['YFP', 'Cloud9'], clips: [[-5, 12.5], [900, 931]] },
      { match: 155691241, video: 'xtm7R74Z6iU', start: 2894.5, names: ["POPPERS' PUPILS", 'Aimerz+ & Co'] },
    ]
    expect(fromLink('#' + toLink(games, 'Night Shift #69, NA finals'))).toEqual({ title: 'Night Shift #69, NA finals', games })
    expect(toLink(games)).not.toContain('%7E')
  })

  test('from before clips could be picked still work', () => {
    expect(fromLink('#/watch?g=155670384~976~xtm7R74Z6iU~YFP~Cloud9')).toEqual({ title: '', games: [{ match: 155670384, start: 976, video: 'xtm7R74Z6iU', names: ['YFP', 'Cloud9'] }] })
  })

  test('drop anything that is not a real game', () => {
    expect(fromLink('#/watch?g=abc~1~xtm7R74Z6iU~A~B&g=5~1~bad~A~B').games).toEqual([])
    expect(fromLink('#/watch?g=5~10~xtm7R74Z6iU~~~nonsense').games).toEqual([{ match: 5, start: 10, video: 'xtm7R74Z6iU', names: ['Hidden King', 'Archmother'] }])
  })
})

test('a place in a broadcast is written in hours', () => {
  expect([59, 3599, 3600, 3661, 17738].map(inHours)).toEqual(['0:59', '59:59', '1:00:00', '1:01:01', '4:55:38'])
})
