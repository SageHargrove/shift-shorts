/** Turns the picked clips into stretches of the video, and says when to jump. Nothing here touches the player itself. */
import type { Clip } from './clips.ts'
import { JOIN, spans, type Span } from './cut.ts'
import type { Game } from './game.ts'

/**
 * The stretches to play, in order, as seconds in the video. Clips that touch run together, and so do clips a few
 * seconds apart, because a jump that short only looks like a glitch. An edge you moved by hand stays where you put it.
 */
export function stops(game: Pick<Game, 'pauses'>, clips: Clip[], start: number): Span[] {
  const runs: { from: number; to: number; tail: Clip }[] = []
  for (const c of clips) {
    if (!c.on) continue
    const run = runs[runs.length - 1]
    const near = run && !run.tail.moved.to && !c.moved.from ? JOIN : 0
    if (run && c.from <= run.to + near) {
      if (c.to > run.to) Object.assign(run, { to: c.to, tail: c })
    } else runs.push({ from: c.from, to: c.to, tail: c })
  }
  return runs.flatMap((r) => stretches(game, r, start))
}

/** One clip on its own. */
export const stretches = (game: Pick<Game, 'pauses'>, c: { from: number; to: number }, start: number): Span[] =>
  spans(game, c, start)
    .map((s) => ({ from: Math.max(0, s.from), to: s.to }))
    .filter((s) => s.to > s.from)

/** Whether a clip has no sound for a while. `silent` is what Twitch took the sound out of, as seconds in the video. */
export const isMuted = (game: Pick<Game, 'pauses'>, c: { from: number; to: number }, start: number, silent: Span[] = []): boolean =>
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
