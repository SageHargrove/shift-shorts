/** Where a game is on Twitch, and where someone said its clock starts after looking at the screen. */
import { isTwitch, type Entry, type Place } from '../core/link.ts'
import type { Show } from './data.ts'
import { kept } from './kept.ts'

export const lineUpName = (e: Entry) => `start:${e.video}:${e.match}`

/** Where our own list of shows has this game in this broadcast, to the second. */
export function placeOf(shows: Show[], video: string, match: number): Place | null {
  const games = shows.flatMap((s) => s.rounds.flatMap((r) => r.games))
  return games.find((g) => g.match === match && g.twitch?.video === video)?.twitch ?? null
}

/** Null when it isn't there, or when nobody has checked the clock yet. */
export function onTwitch(e: Entry): Place | null {
  if (!isTwitch(e.video)) return e.twitch ?? null
  if (!e.about) return { video: e.video, start: e.start }
  const said = kept(lineUpName(e))
  return said ? { video: e.video, start: Number(said) } : null
}
