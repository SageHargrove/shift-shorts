/**
 * A clip can be split into slices, and each one left out or made louder. The splits are seconds on the game clock, so
 * they stay where they are when the ends of the clip move, and come back when a clip that was cut short gets longer again.
 */

export interface Setting {
  /** It stays in the editor but not in the clip. */
  off: boolean
  /** 1 is as loud as it was. */
  loud: number
}

export interface Cuts {
  at: number[]
  /** One more than there are splits. */
  set: Setting[]
}

export interface Slice extends Setting {
  from: number
  to: number
}

/** A slice can't be shorter than this. */
export const SMALLEST = 0.3
export const LOUDEST = 3

const WHOLE: Cuts = { at: [], set: [{ off: false, loud: 1 }] }

/** What a clip is made of. One that would be left with nothing keeps everything. */
export function slicesOf(from: number, to: number, cuts: Cuts = WHOLE): Slice[] {
  const ends = [-Infinity, ...cuts.at, Infinity]
  const all = cuts.set.map((s, i) => ({ ...s, from: Math.max(from, ends[i]!), to: Math.min(to, ends[i + 1]!) })).filter((s) => s.to > s.from)
  return all.some((s) => !s.off) ? all : all.map((s) => ({ ...s, off: false }))
}

/** The stretches that stay. Slices next to each other are one. */
export function keptOf(slices: readonly Slice[]): [from: number, to: number][] {
  const out: [number, number][] = []
  for (const s of slices) {
    const last = out.at(-1)
    if (s.off) continue
    if (last && last[1] === s.from) last[1] = s.to
    else out.push([s.from, s.to])
  }
  return out
}

export const sliceAt = (slices: readonly Slice[], t: number): Slice | undefined => slices.find((s) => t >= s.from && t < s.to)

const place = (cuts: Cuts, t: number) => cuts.at.filter((x) => x <= t).length

export function split(cuts: Cuts = WHOLE, t: number): Cuts {
  const i = place(cuts, t)
  return { at: cuts.at.toSpliced(i, 0, t), set: cuts.set.toSpliced(i, 0, cuts.set[i]!) }
}

/** Takes a split out again. If one side was left out, the other one decides. */
export function merge(cuts: Cuts, i: number): Cuts {
  const [a, b] = [cuts.set[i]!, cuts.set[i + 1]!]
  return { at: cuts.at.toSpliced(i, 1), set: cuts.set.toSpliced(i, 2, a.off ? b : a) }
}

export const setAt = (cuts: Cuts = WHOLE, t: number, to: Partial<Setting>): Cuts => ({ ...cuts, set: cuts.set.with(place(cuts, t), { ...cuts.set[place(cuts, t)]!, ...to }) })

/** Moves a split, but not past the ones next to it. */
export const slide = (cuts: Cuts, i: number, t: number): Cuts => ({
  ...cuts,
  at: cuts.at.with(i, Math.max((cuts.at[i - 1] ?? -Infinity) + SMALLEST, Math.min((cuts.at[i + 1] ?? Infinity) - SMALLEST, t))),
})

export function areCuts(x: unknown): x is Cuts {
  const c = x as Cuts | null
  return (
    typeof c === 'object' &&
    Array.isArray(c?.at) &&
    Array.isArray(c.set) &&
    c.set.length === c.at.length + 1 &&
    c.at.every(Number.isFinite) &&
    c.set.every((s) => typeof s?.off === 'boolean' && Number.isFinite(s.loud))
  )
}
