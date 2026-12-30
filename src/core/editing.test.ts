import { describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { add, clipsOf, pickBest, readEdits, remove, secondsOf, toRanges, trim, untrim, type Edits } from './clips.ts'
import { canLeaveOut, canSplit, cutAway, entitle, mergeClip, moveSplit, setSlice, splitClip, splitsOf } from './editing.ts'
import { readGame, type MatchRecord } from './game.ts'
import { stops, stopsToSave, stretches, stretchesToSave } from './playback.ts'
import { keptOf } from './slices.ts'

const game = { ...readGame(JSON.parse(readFileSync(new URL('./fixtures/155670384.json', import.meta.url), 'utf8')) as MatchRecord), pauses: [] }
const made = add(game, pickBest(game, 10), 300)
/** A clip from 290 to 310 that does whatever a few steps in a row do. */
const mine = (edits: Edits) => clipsOf(game, edits).find((c) => c.id === made.id)!
const after = (...steps: ((e: Edits, c: ReturnType<typeof mine>) => Edits)[]) => steps.reduce((e, step) => step(e, mine(e)), made.edits)
const splitAt = (t: number) => (e: Edits, c: ReturnType<typeof mine>) => splitClip(e, c, t)
const out = (t: number) => (e: Edits, c: ReturnType<typeof mine>) => setSlice(e, c, t, { off: true })
const kept = (e: Edits) => keptOf(mine(e).slices)

describe('splitting a clip', () => {
  test('changes nothing until a slice is left out', () => {
    const e = after(splitAt(296), splitAt(300))
    expect(mine(e).slices.map((s) => [s.from, s.to])).toEqual([[290, 296], [296, 300], [300, 310]])
    expect(kept(e)).toEqual([[290, 310]])
    expect(kept(after(splitAt(296), splitAt(300), out(298)))).toEqual([[290, 296], [300, 310]])
    expect(secondsOf(mine(after(splitAt(296), splitAt(300), out(298))))).toBe(16)
  })

  test('only works inside it, and not right next to another split', () => {
    const c = mine(after(splitAt(296)))
    expect([289, 290.1, 295.9, 296.2, 309.9, 311].map((t) => canSplit(c, t))).toEqual(Array(6).fill(false))
    expect(canSplit(c, 300)).toBe(true)
    expect(after(splitAt(400))).toBe(made.edits)
  })

  test('never leaves an empty clip', () => {
    const e = after(splitAt(300), out(295))
    expect(canLeaveOut(mine(e), 305)).toBe(false)
    expect(kept(setSlice(e, mine(e), 305, { off: true }))).toEqual([[300, 310]])
    // Cut short until only the slice that was left out remains.
    expect(kept(trim(game, e, mine(e), 'to', 299))).toEqual([[290, 299]])
  })

  test('a slice can come back, and a split can go again', () => {
    const e = after(splitAt(296), splitAt(300), out(298))
    expect(kept(setSlice(e, mine(e), 298, { off: false }))).toEqual([[290, 310]])
    expect(splitsOf(mergeClip(e, mine(e), 297), mine(e)).map((s) => s.t)).toEqual([300])
  })

  test('a split can be moved, but not past the next one or out of the clip', () => {
    const e = after(splitAt(296), splitAt(300))
    const moved = (i: number, t: number) => splitsOf(moveSplit(e, mine(e), i, t), mine(e)).map((s) => s.t)
    expect(moved(0, 294)).toEqual([294, 300])
    expect(moved(0, 305)[0]).toBeCloseTo(299.7)
    expect(moved(1, 999)[1]).toBeCloseTo(309.7)
  })

  test('splits stay where they are when the ends move, and come back', () => {
    const e = after(splitAt(296), splitAt(300), out(292))
    const short = trim(game, e, mine(e), 'from', 298)
    expect(kept(short)).toEqual([[298, 310]])
    expect(kept(trim(game, short, mine(short), 'from', 288))).toEqual([[296, 310]])
  })

  test('cutting away before or after a spot trims the clip, or the slice when it was split', () => {
    const cut = (t: number, side: 'before' | 'after', e = made.edits) => cutAway(game, e, mine(e), t, side)
    expect(mine(cut(293, 'before'))).toMatchObject({ from: 293, to: 310 })
    expect(mine(cut(293, 'after'))).toMatchObject({ from: 290, to: 293 })
    const e = after(splitAt(300))
    expect(kept(cut(304, 'before', e))).toEqual([[290, 300], [304, 310]])
    expect(kept(cut(297, 'after', e))).toEqual([[290, 297], [300, 310]])
    expect(cut(400, 'before')).toBe(made.edits)
  })

  test('a kill in a slice that was left out is not counted', () => {
    const c = clipsOf(game, made.edits).find((x) => !x.own && x.part.deaths.length >= 3)!
    const now = (e: Edits) => clipsOf(game, e).find((x) => x.id === c.id)!
    const e = splitClip(made.edits, c, c.part.deaths[0]!.t + 0.5)
    const less = setSlice(e, now(e), c.from, { off: true })
    expect(now(less).part.deaths).toHaveLength(c.part.deaths.length - 1)
    expect(now(untrim(less, c.id)).part).toEqual(c.part)
  })
})

describe('titles', () => {
  test('stay with the clip through a trim and a reset, and an empty one is none', () => {
    const c = clipsOf(game, made.edits)[2]!
    const now = (e: Edits) => clipsOf(game, e).find((x) => x.id === c.id)!
    const e = entitle(made.edits, c.id, 'Ace')
    expect(now(e)).toMatchObject({ title: 'Ace', on: true })
    expect(now(untrim(trim(game, e, c, 'from', c.from - 2), c.id)).title).toBe('Ace')
    expect(entitle(e, c.id, '').titles).toEqual({})
  })
  test('go with a clip that is removed, so the next one starts clean', () => {
    const e = remove(entitle(after(splitAt(300)), made.id, 'Mine'), made.id)
    const again = add(game, e, 500)
    expect(again.id).toBe(made.id)
    expect(mine(again.edits)).toMatchObject({ title: '', slices: [{ from: 490, to: 510, off: false, loud: 1 }] })
  })
})

describe('what was saved', () => {
  test('comes back the same', () => {
    const e = entitle(after(splitAt(300), out(295)), made.id, 'Mine')
    expect(readEdits(JSON.stringify(e))).toEqual(e)
  })
  test('from before there were splits and titles still opens', () => {
    expect(readEdits('{"on":["m5"],"trims":{},"own":{}}')).toEqual({ on: ['m5'], trims: {}, own: {}, cuts: {}, titles: {} })
    for (const bad of ['{"a":1}', '{"a":{"at":[1],"set":[]}}', '{"a":null}']) expect(readEdits(`{"on":[],"trims":{},"own":{},"cuts":${bad}}`)).toBeNull()
  })
})

describe('playing and saving a clip that was split', () => {
  const only = (e: Edits) => clipsOf(game, e).map((c) => ({ ...c, on: c.id === made.id }))
  const e = after(splitAt(296), splitAt(300), out(298))

  test('jumps over what was left out', () => {
    expect(stops(game, only(e), 1000)).toEqual([{ from: 1290, to: 1296 }, { from: 1300, to: 1310 }])
    expect(stretches(game, mine(e), 1000)).toEqual(stops(game, only(e), 1000))
    expect(toRanges(only(e))).toEqual([[290, 296], [300, 310]])
  })

  test('a louder slice is a piece of its own in the file, and nothing to jump for', () => {
    const loud = after(splitAt(296), splitAt(300), (x, c) => setSlice(x, c, 298, { loud: 2 }))
    expect(stops(game, only(loud), 1000)).toEqual([{ from: 1290, to: 1310 }])
    const parts = [{ from: 1290, to: 1296, loud: 1 }, { from: 1296, to: 1300, loud: 2 }, { from: 1300, to: 1310, loud: 1 }]
    expect(stretchesToSave(game, mine(loud), 1000)).toEqual(parts)
    expect(stopsToSave(game, only(loud), 1000)).toEqual(parts)
    expect(stretchesToSave(game, mine(after(splitAt(300))), 1000)).toEqual([{ from: 1290, to: 1310, loud: 1 }])
  })
})
