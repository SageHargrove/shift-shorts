/**
 * Twitch doesn't start a clip on the second it's asked for. It was half a second early once and almost four another time.
 * The game clock in the picture tells where it really starts.
 */

/** The game clock, seen somewhere in a clip. Both in seconds. */
export interface Tick {
  at: number
  clock: number
}

/** The least that have to agree. */
const LEAST = 8

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!

/** The second of the video a clip begins on. `secondOf` says where the video is when the clock changes to a second. */
export function beginsAt(ticks: readonly Tick[], secondOf: (clock: number) => number): number | null {
  // The clock shows whole seconds, so the clip begins no earlier than this and less than a second later.
  const each = ticks.map((t) => secondOf(t.clock) - t.at)
  const middle = median(each)
  const agree = each.filter((s) => Math.abs(s - middle) < 1)
  if (agree.length < Math.max(LEAST, each.length * 0.6)) return null
  // It has to be running. While the game is paused the clock says nothing about the video.
  if (new Set(ticks.map((t) => t.clock)).size < 3) return null
  const [from, to] = [Math.max(...agree), Math.min(...agree) + 1]
  return from <= to ? (from + to) / 2 : middle + 0.5
}
