/** Where a game is on Twitch, and where someone said its clock starts after looking at the screen. */
import { isTwitch, type Entry, type Place } from '../core/link.ts'
import { kept } from './kept.ts'

export const lineUpName = (e: Entry) => `start:${e.video}:${e.match}`

/** Null when it isn't there, or when nobody has checked the clock yet. */
export function onTwitch(e: Entry): Place | null {
  if (!isTwitch(e.video)) return e.twitch ?? null
  const said = kept(lineUpName(e))
  if (said) return { video: e.video, start: Number(said) }
  return e.about ? null : { video: e.video, start: e.start }
}
