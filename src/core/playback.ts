/** Turns the cut into stops in the video, and says when to jump. Nothing here touches the player itself. */
import { spans, type Part } from './cut.ts'
import type { Game } from './game.ts'

export interface Stop {
  /** Index of the part this stretch belongs to. */
  part: number
  from: number
  to: number
}

export function stops(game: Game, parts: Part[], start: number): Stop[] {
  return parts.flatMap((p, part) =>
    spans(game, p, start)
      .map((s) => ({ part, from: Math.max(0, s.from), to: s.to }))
      .filter((s) => s.to > s.from),
  )
}

export type Move = { at: number } | { at: number; seek: number } | { at: number; done: true }

/**
 * Called several times a second with the video's position. `at` is the stop we believe we are in.
 * The video can only be somewhere else if someone moved it, so a stray position is followed, not fought.
 */
export function follow(list: Stop[], at: number, now: number): Move {
  const here = list[at]
  if (!here) return { at, done: true }
  if (now >= here.from - 1 && now < here.to) return { at }
  if (now >= here.to && now < here.to + 3) {
    const next = list[at + 1]
    return next ? { at: at + 1, seek: next.from } : { at, done: true }
  }
  const landed = list.findIndex((s) => now >= s.from - 1 && now < s.to)
  if (landed >= 0) return { at: landed }
  const next = list.findIndex((s) => s.from > now)
  return next >= 0 ? { at: next, seek: list[next]!.from } : { at: list.length - 1, done: true }
}

/** The stop to go to for "next fight" and "back". Back restarts the part unless it has only just begun. */
export function skip(list: Stop[], at: number, now: number, by: 1 | -1): number | null {
  const here = list[at]
  if (!here) return null
  const first = list.findIndex((s) => s.part === here.part)
  if (by === 1) {
    const next = list.findIndex((s) => s.part > here.part)
    return next >= 0 ? next : null
  }
  if (now - list[first]!.from > 4 || here.part === list[0]!.part) return first
  return list.findIndex((s) => s.part === list[first - 1]!.part)
}

export const lengthOf = (list: Stop[]) => list.reduce((sum, s) => sum + s.to - s.from, 0)
