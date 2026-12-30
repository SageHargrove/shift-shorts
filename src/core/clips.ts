/**
 * The clips of one game: which ones are picked, how they were trimmed, and any made by hand.
 *
 * Every moment in the game starts out as a clip. What you change is kept apart from the game as `Edits`, a small plain
 * object, so it can be saved, put in a link, or thrown away.
 */
import { best, moments, part, type Part } from './cut.ts'
import { sinceStart, type Game } from './game.ts'
import { areCuts, keptOf, slicesOf, type Cuts, type Slice } from './slices.ts'

export interface Clip {
  id: string
  /** Seconds on the game clock. */
  from: number
  to: number
  on: boolean
  /** What the record has in the slices that stay. */
  part: Part
  slices: Slice[]
  /** Your own words for it, or nothing. */
  title: string
  /** Edges put somewhere by hand. */
  moved: { from: boolean; to: boolean }
  /** Made by hand, so it can be removed again. */
  own: boolean
  /** The recording that is open doesn't have it, because it started late or stopped early. */
  missing?: boolean
}

export type Range = readonly [from: number, to: number]

export interface Edits {
  /** The clips that are picked. */
  on: string[]
  /** Clips whose edges were moved. */
  trims: Record<string, Range>
  /** Clips made by hand. */
  own: Record<string, Range>
  /** Clips that were split. */
  cuts: Record<string, Cuts>
  titles: Record<string, string>
}
const NONE: Edits = { on: [], trims: {}, own: {}, cuts: {}, titles: {} }

/** A clip can't be shorter than this. */
export const SHORTEST = 1
/** How far past the game clock a clip can reach, for the crowd before and the desk after. */
const BEFORE = 15
const AFTER = 60

export const reach = (game: Pick<Game, 'length'>): Range => [-BEFORE, game.length + AFTER]

/** To a tenth of a second, which is as fine as links and labels go. */
const tenth = (t: number) => Math.round(t * 10) / 10
const nameOf = (p: Part) => `m${Math.round(p.from)}`

/** A fresh set of picks: the `count` biggest moments. */
export function pickBest(game: Game, count: number, edits?: Edits): Edits {
  const own = edits ? edits.on.filter((id) => id in edits.own) : []
  return { ...(edits ?? NONE), on: [...best(game, count).map(nameOf), ...own] }
}

export function clipsOf(game: Game, edits: Edits): Clip[] {
  const on = new Set(edits.on)
  const make = (id: string, [from, to]: Range, p?: Part): Clip => {
    const moved = { from: from !== p?.from, to: to !== p?.to }
    const slices = slicesOf(from, to, edits.cuts[id])
    const whole = p && !moved.from && !moved.to ? p : part(game, from, to, p?.points)
    return { id, from, to, on: on.has(id), moved, own: !p, slices, title: edits.titles[id] ?? '', part: slices.some((s) => s.off) ? only(whole, slices) : whole }
  }
  const found = moments(game).map((p) => make(nameOf(p), edits.trims[nameOf(p)] ?? [p.from, p.to], p))
  const made = Object.entries(edits.own).map(([id, range]) => make(id, range))
  return [...found, ...made].sort((a, b) => a.from - b.from || a.to - b.to)
}

/** A part without what happened in the slices that were left out. */
function only(p: Part, slices: Slice[]): Part {
  const kept = keptOf(slices)
  const stays = ({ t }: { t: number }) => kept.some(([from, to]) => t >= from && t <= to)
  return { ...p, deaths: p.deaths.filter(stays), falls: p.falls.filter(stays), bosses: p.bosses.filter(stays), end: p.end && kept.at(-1)![1] === p.to }
}

/** How long it is without the slices that were left out. */
export const secondsOf = (c: Pick<Clip, 'slices'>): number => keptOf(c.slices).reduce((sum, [from, to]) => sum + to - from, 0)

/** Sets aside the clips that aren't in a recording of `length` seconds in which the game starts at `start`. */
export const within = (game: Game, clips: Clip[], start: number, length: number): Clip[] =>
  clips.map((c) => (start + sinceStart(game, c.from) >= 0 && start + sinceStart(game, c.to) <= length + 1 ? c : { ...c, on: false, missing: true }))

export function pick(edits: Edits, id: string, on: boolean): Edits {
  const rest = edits.on.filter((x) => x !== id)
  return { ...edits, on: on ? [...rest, id] : rest }
}

export const pickAll = (game: Game, edits: Edits): Edits => ({ ...edits, on: clipsOf(game, edits).map((c) => c.id) })
export const pickNone = (edits: Edits): Edits => ({ ...edits, on: [] })

/** Moves the edges of a clip, and picks it: nobody trims a clip they don't want. */
export function trim(game: Game, edits: Edits, clip: Pick<Clip, 'id' | 'from' | 'to'>, edge: 'from' | 'to', at: number): Edits {
  const [first, last] = reach(game)
  const range: Range =
    edge === 'from'
      ? [tenth(Math.max(first, Math.min(at, clip.to - SHORTEST))), clip.to]
      : [clip.from, tenth(Math.min(last, Math.max(at, clip.from + SHORTEST)))]
  const where = clip.id in edits.own ? 'own' : 'trims'
  return pick({ ...edits, [where]: { ...edits[where], [clip.id]: range } }, clip.id, true)
}

const without = <T>(from: Record<string, T>, id: string): Record<string, T> => {
  const { [id]: _, ...rest } = from
  return rest
}

/** Puts a clip back the way it was found. It keeps its title. */
export const untrim = (edits: Edits, id: string): Edits => ({ ...edits, trims: without(edits.trims, id), cuts: without(edits.cuts, id) })

/** A new clip around a second of the game, picked. Gives back its id too. */
export function add(game: Game, edits: Edits, at: number, length = 20): { edits: Edits; id: string } {
  const [first, last] = reach(game)
  const from = tenth(Math.max(first, Math.min(at - length / 2, last - length)))
  let n = 1
  while (`c${n}` in edits.own) n++
  const id = `c${n}`
  return { id, edits: pick({ ...edits, own: { ...edits.own, [id]: [from, tenth(from + length)] } }, id, true) }
}

export const remove = (edits: Edits, id: string): Edits =>
  pick({ ...edits, own: without(edits.own, id), cuts: without(edits.cuts, id), titles: without(edits.titles, id) }, id, false)

/** The picks as plain stretches of game time, for a link. */
export const toRanges = (clips: Clip[]): Range[] => clips.filter((c) => c.on).flatMap((c) => keptOf(c.slices).map(([from, to]) => [tenth(from), tenth(to)] as const))

/** The other way round. A stretch that covers most of a moment is that moment, trimmed. Anything else is a clip of its own. */
export function fromRanges(game: Game, ranges: readonly Range[]): Edits {
  const free = moments(game)
  const edits: Edits = { ...NONE, on: [], trims: {}, own: {} }
  const [first, last] = reach(game)
  for (const [a, b] of ranges) {
    const [from, to] = [Math.max(first, a), Math.min(last, b)]
    if (!(to - from >= SHORTEST)) continue
    const shared = (p: Part) => Math.min(to, p.to) - Math.max(from, p.from)
    const same = free.reduce<Part | null>((x, p) => (shared(p) > (x ? shared(x) : 0) ? p : x), null)
    if (same && shared(same) >= Math.min(to - from, same.to - same.from) / 2) {
      free.splice(free.indexOf(same), 1)
      const id = nameOf(same)
      edits.on.push(id)
      if (from !== tenth(same.from) || to !== tenth(same.to)) edits.trims[id] = [from, to]
    } else {
      const id = `c${Object.keys(edits.own).length + 1}`
      edits.own[id] = [from, to]
      edits.on.push(id)
    }
  }
  return edits
}

/** Reads back what was saved. Anything that isn't a set of edits comes back as null. */
export function readEdits(text: string | null): Edits | null {
  try {
    const e = JSON.parse(text ?? 'null') as Partial<Edits> | null
    const ranges = (r: unknown): r is Record<string, Range> =>
      typeof r === 'object' && r !== null && Object.values(r).every((x) => Array.isArray(x) && x.length === 2 && x.every(Number.isFinite))
    if (!e || !Array.isArray(e.on) || !e.on.every((x) => typeof x === 'string') || !ranges(e.trims) || !ranges(e.own)) return null
    // Saved before there were any of these.
    const { cuts = {}, titles = {} } = e
    if (!Object.values(cuts).every(areCuts) || !Object.values(titles).every((x) => typeof x === 'string')) return null
    return { on: e.on, trims: e.trims, own: e.own, cuts, titles }
  } catch {
    return null
  }
}
