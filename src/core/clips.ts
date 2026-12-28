/**
 * The clips of one game: which ones are picked, how they were trimmed, and any made by hand.
 *
 * Every moment in the game starts out as a clip. What you change is kept apart from the game as `Edits`, a small plain
 * object, so it can be saved, put in a link, or thrown away.
 */
import { choose, moments, part, type Part } from './cut.ts'
import { sinceStart, type Game } from './game.ts'

export interface Clip {
  id: string
  /** Seconds on the game clock. */
  from: number
  to: number
  on: boolean
  /** What the record has between `from` and `to`. */
  part: Part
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
}

/** A clip can't be shorter than this. */
export const SHORTEST = 1
/** How far past the game clock a clip can reach, for the crowd before and the desk after. */
const BEFORE = 15
const AFTER = 60

export const reach = (game: Pick<Game, 'length'>): Range => [-BEFORE, game.length + AFTER]

/** To a tenth of a second, which is as fine as links and labels go. */
const tenth = (t: number) => Math.round(t * 10) / 10
const nameOf = (p: Part) => `m${Math.round(p.from)}`

/** A fresh set of picks: the best `minutes` minutes. */
export function pickBest(game: Game, minutes: number, edits?: Edits): Edits {
  const own = edits ? edits.on.filter((id) => id in edits.own) : []
  return { trims: edits?.trims ?? {}, own: edits?.own ?? {}, on: [...choose(game, minutes).map(nameOf), ...own] }
}

export function clipsOf(game: Game, edits: Edits): Clip[] {
  const on = new Set(edits.on)
  const found = moments(game).map((p): Clip => {
    const id = nameOf(p)
    const [from, to] = edits.trims[id] ?? [p.from, p.to]
    const moved = { from: from !== p.from, to: to !== p.to }
    return { id, from, to, on: on.has(id), moved, own: false, part: moved.from || moved.to ? part(game, from, to, p.points) : p }
  })
  const made = Object.entries(edits.own).map(
    ([id, [from, to]]): Clip => ({ id, from, to, on: on.has(id), moved: { from: true, to: true }, own: true, part: part(game, from, to) }),
  )
  return [...found, ...made].sort((a, b) => a.from - b.from || a.to - b.to)
}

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

/** Puts a clip back the way it was found. */
export function untrim(edits: Edits, id: string): Edits {
  const { [id]: _, ...trims } = edits.trims
  return { ...edits, trims }
}

/** A new clip around a second of the game, picked. Gives back its id too. */
export function add(game: Game, edits: Edits, at: number, length = 20): { edits: Edits; id: string } {
  const [first, last] = reach(game)
  const from = tenth(Math.max(first, Math.min(at - length / 2, last - length)))
  let n = 1
  while (`c${n}` in edits.own) n++
  const id = `c${n}`
  return { id, edits: pick({ ...edits, own: { ...edits.own, [id]: [from, tenth(from + length)] } }, id, true) }
}

export function remove(edits: Edits, id: string): Edits {
  const { [id]: _, ...own } = edits.own
  return pick({ ...edits, own }, id, false)
}

/** The picks as plain stretches of game time, for a link. */
export const toRanges = (clips: Clip[]): Range[] => clips.filter((c) => c.on).map((c) => [tenth(c.from), tenth(c.to)])

/** The other way round. A stretch that covers most of a moment is that moment, trimmed. Anything else is a clip of its own. */
export function fromRanges(game: Game, ranges: readonly Range[]): Edits {
  const free = moments(game)
  const edits: Edits = { on: [], trims: {}, own: {} }
  const [first, last] = reach(game)
  for (const [a, b] of ranges) {
    const [from, to] = [Math.max(first, a), Math.min(last, b)]
    if (!(to - from >= SHORTEST)) continue
    const shared = (p: Part) => Math.min(to, p.to) - Math.max(from, p.from)
    const best = free.reduce<Part | null>((x, p) => (shared(p) > (x ? shared(x) : 0) ? p : x), null)
    if (best && shared(best) >= Math.min(to - from, best.to - best.from) / 2) {
      free.splice(free.indexOf(best), 1)
      const id = nameOf(best)
      edits.on.push(id)
      if (from !== tenth(best.from) || to !== tenth(best.to)) edits.trims[id] = [from, to]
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
    return { on: e.on, trims: e.trims, own: e.own }
  } catch {
    return null
  }
}
