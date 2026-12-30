/** Turns the picked clips into stretches of the video, and says when to jump. Nothing here touches the player itself. */
import type { Clip } from './clips.ts'
import { JOIN, spans, type Span } from './cut.ts'
import type { Game } from './game.ts'
import { keptOf, sliceAt } from './slices.ts'

type Pauses = Pick<Game, 'pauses'>

/** A stretch of game time as seconds in the video. */
const inVideo = (game: Pauses, part: Span, start: number): Span[] =>
  spans(game, part, start)
    .map((s) => ({ from: Math.max(0, s.from), to: s.to }))
    .filter((s) => s.to > s.from)

/**
 * The picks in order, in game time. Clips that touch run together, and so do clips a few seconds apart, because a jump
 * that short only looks like a glitch. An edge you moved or cut by hand stays where you put it.
 */
function runs(clips: Clip[]): Span[] {
  const bits = clips
    .filter((c) => c.on)
    .flatMap((c) => keptOf(c.slices).map(([from, to]) => ({ from, to, loose: { from: from === c.from && !c.moved.from, to: to === c.to && !c.moved.to } })))
    .sort((a, b) => a.from - b.from)
  const out: typeof bits = []
  for (const b of bits) {
    const run = out.at(-1)
    if (run && b.from <= run.to + (run.loose.to && b.loose.from ? JOIN : 0)) {
      if (b.to > run.to) out[out.length - 1] = { from: run.from, to: b.to, loose: { from: run.loose.from, to: b.loose.to } }
    } else out.push(b)
  }
  return out
}

const alone = (c: Pick<Clip, 'slices'>): Span[] => keptOf(c.slices).map(([from, to]) => ({ from, to }))

/** The stretches to play, one after the other. */
export const stops = (game: Pauses, clips: Clip[], start: number): Span[] => runs(clips).flatMap((r) => inVideo(game, r, start))
/** The same for one clip on its own. */
export const stretches = (game: Pauses, c: Pick<Clip, 'slices'>, start: number): Span[] => alone(c).flatMap((r) => inVideo(game, r, start))

export interface Voiced extends Span {
  loud: number
}

/** Cuts stretches up wherever the sound gets louder or quieter. */
function voiced(clips: Pick<Clip, 'slices'>[], parts: Span[]): Voiced[] {
  const slices = clips.flatMap((c) => c.slices).filter((s) => !s.off)
  return parts.flatMap(({ from, to }) => {
    const ends = [...new Set([from, ...slices.flatMap((s) => [s.from, s.to]).filter((t) => t > from && t < to), to])].sort((a, b) => a - b)
    const out: Voiced[] = []
    ends.slice(1).forEach((end, i) => {
      const loud = sliceAt(slices, ends[i]!)?.loud ?? 1
      const last = out.at(-1)
      if (last?.loud === loud) last.to = end
      else out.push({ from: ends[i]!, to: end, loud })
    })
    return out
  })
}
const sound = (game: Pauses, parts: Voiced[], start: number): Voiced[] => parts.flatMap((p) => inVideo(game, p, start).map((s) => ({ ...s, loud: p.loud })))

/** What goes into a file: the same stretches, and how loud each of them is. */
export const stopsToSave = (game: Pauses, clips: Clip[], start: number): Voiced[] => {
  const on = clips.filter((c) => c.on)
  return sound(game, voiced(on, runs(on)), start)
}
export const stretchesToSave = (game: Pauses, c: Pick<Clip, 'slices'>, start: number): Voiced[] => sound(game, voiced([c], alone(c)), start)

/** Whether a clip has no sound for a while. `silent` is what Twitch took the sound out of, as seconds in the video. */
export const isMuted = (game: Pauses, c: Pick<Clip, 'slices'>, start: number, silent: Span[] = []): boolean =>
  silent.length > 0 && stretches(game, c, start).some((s) => silent.some((m) => Math.min(s.to, m.to) - Math.max(s.from, m.from) > 0.5))

/** `at` is the stretch we are in, or -1 when the video is somewhere outside the picks. */
export type Move = { at: number } | { at: number; seek: number } | { at: number; done: true }

/**
 * Called many times a second with the video's position. At the end of a stretch it says where to jump. If someone
 * dragged the video somewhere else it lets them watch, and picks the cut up again when the video runs into a pick.
 */
export function follow(list: Span[], at: number, now: number): Move {
  const here = list[at]
  if (here && now >= here.from - 1 && now < here.to) return { at }
  if (here && now >= here.to && now < here.to + 3) {
    const next = list[at + 1]
    return next ? { at: at + 1, seek: next.from } : { at, done: true }
  }
  return { at: list.findIndex((s) => now >= s.from && now < s.to) }
}

/** The clip to go to for "next" and "back". Back restarts the clip you're in unless it has only just begun. */
export function step(clips: Clip[], now: number, by: 1 | -1): Clip | null {
  const on = clips.filter((c) => c.on)
  if (by === 1) return on.find((c) => c.from > now + 0.5) ?? null
  const begun = on.filter((c) => c.from <= now)
  const here = begun[begun.length - 1]
  if (!here) return on[0] ?? null
  return now - here.from > 4 ? here : (begun[begun.length - 2] ?? here)
}

/** The clip at a second of the game. A picked one wins over one that isn't, and then the one that began last. */
export function clipAt(clips: Clip[], t: number): Clip | null {
  const here = clips.filter((c) => t >= c.from && t < c.to)
  return here.filter((c) => c.on).at(-1) ?? here.at(-1) ?? null
}

export const lengthOf = (list: Span[]) => list.reduce((sum, s) => sum + s.to - s.from, 0)
