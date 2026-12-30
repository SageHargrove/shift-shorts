/** What the buttons under a clip do: split it, leave slices out, make them louder, give it a title. */
import { pick, SHORTEST, trim, type Clip, type Edits } from './clips.ts'
import type { Game } from './game.ts'
import { merge, setAt, sliceAt, slide, SMALLEST, split, type Cuts, type Setting } from './slices.ts'

/** Whoever works on a clip wants it, so it's picked too. */
const withCuts = (edits: Edits, id: string, cuts: Cuts): Edits => pick({ ...edits, cuts: { ...edits.cuts, [id]: cuts } }, id, true)
const hundredth = (t: number) => Math.round(t * 100) / 100

export const canSplit = (clip: Clip, t: number): boolean => clip.slices.some((s) => t >= s.from + SMALLEST && t <= s.to - SMALLEST)

export const splitClip = (edits: Edits, clip: Clip, t: number): Edits => (canSplit(clip, t) ? withCuts(edits, clip.id, split(edits.cuts[clip.id], hundredth(t))) : edits)

/** Everything but the last slice can be left out. */
export const canLeaveOut = (clip: Clip, t: number): boolean => sliceAt(clip.slices, t)?.off === false && clip.slices.filter((s) => !s.off).length > 1

export const setSlice = (edits: Edits, clip: Clip, t: number, to: Partial<Setting>): Edits =>
  sliceAt(clip.slices, t) && (!to.off || canLeaveOut(clip, t)) ? withCuts(edits, clip.id, setAt(edits.cuts[clip.id], t, to)) : edits

/** The splits you can see, by their number. Ones outside the clip are out of the way until it gets longer. */
export const splitsOf = (edits: Edits, clip: Clip): { i: number; t: number }[] => (edits.cuts[clip.id]?.at ?? []).map((t, i) => ({ i, t })).filter(({ t }) => t > clip.from && t < clip.to)

/** Takes out the split closest to a second of the game. */
export function mergeClip(edits: Edits, clip: Clip, t: number): Edits {
  const [near] = splitsOf(edits, clip).sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))
  return near ? withCuts(edits, clip.id, merge(edits.cuts[clip.id]!, near.i)) : edits
}

export function moveSplit(edits: Edits, clip: Clip, i: number, t: number): Edits {
  const inside = Math.max(clip.from + SMALLEST, Math.min(clip.to - SMALLEST, t))
  return withCuts(edits, clip.id, slide(edits.cuts[clip.id]!, i, hundredth(inside)))
}

/** Cuts away what's before or after a second of the game, as far as the next split. At the ends of the clip that's a trim. */
export function cutAway(game: Game, edits: Edits, clip: Clip, t: number, side: 'before' | 'after'): Edits {
  const here = sliceAt(clip.slices, t)
  if (!here || here.off) return edits
  if (side === 'before' && here.from === clip.from && clip.to - t >= SHORTEST) return trim(game, edits, clip, 'from', t)
  if (side === 'after' && here.to === clip.to && t - clip.from >= SHORTEST) return trim(game, edits, clip, 'to', t)
  if (!canSplit(clip, t)) return edits
  const at = hundredth(t)
  return withCuts(edits, clip.id, setAt(split(edits.cuts[clip.id], at), side === 'before' ? at - SMALLEST / 2 : at, { off: true }))
}

export function entitle(edits: Edits, id: string, title: string): Edits {
  const { [id]: _, ...rest } = edits.titles
  return pick({ ...edits, titles: title ? { ...rest, [id]: title } : rest }, id, true)
}
