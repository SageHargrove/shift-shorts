/** Everything you can do to the clip under the video, with a button or a key, and what the picture does meanwhile. */
import { useRef } from 'react'
import { remove, trim, untrim, type Clip, type Edits } from '../core/clips.ts'
import { cutAway, entitle, mergeClip, moveSplit, setSlice, splitClip, splitsOf } from '../core/editing.ts'
import type { Game } from '../core/game.ts'
import { sliceAt } from '../core/slices.ts'
import type { CutPlayer } from './useCut.ts'
import type { Editing } from './useEdits.ts'

/** How much of a clip you see again after moving its end or a split. */
const LAST_BIT = 2

export type ClipTools = ReturnType<typeof useClip>

export function useClip(game: Game, edits: Edits, clip: Clip, onEdit: Editing['change'], cut: CutPlayer) {
  const midway = useRef(false)
  const here = () => cut.clock.get()
  /** One step of a drag. The whole drag is undone at once. */
  const drag = (next: Edits, settled: boolean) => {
    onEdit(() => next, midway.current)
    midway.current = !settled
  }
  const show = (t: number, settled = true, again = t) => cut.peek(clip.id, t, settled, Math.max(clip.from, again))

  return {
    moveEdge(edge: 'from' | 'to', t: number, settled = true) {
      const next = trim(game, edits, clip, edge, t)
      drag(next, settled)
      const [from, to] = (clip.own ? next.own : next.trims)[clip.id]!
      if (edge === 'from') cut.peek(clip.id, from, settled)
      else cut.peek(clip.id, to - 0.05, settled, Math.max(from, to - LAST_BIT))
    },
    moveSplit(i: number, t: number, settled = true) {
      const next = moveSplit(edits, clip, i, t)
      drag(next, settled)
      const at = next.cuts[clip.id]!.at[i]!
      show(at, settled, at - LAST_BIT)
    },
    split: () => onEdit((e) => splitClip(e, clip, here())),
    merge: () => onEdit((e) => mergeClip(e, clip, here())),
    /** Leaves out the slice you're in, or puts it back. */
    leaveOut() {
      const slice = sliceAt(clip.slices, here())
      if (!slice) return
      onEdit((e) => setSlice(e, clip, here(), { off: !slice.off }))
      if (!slice.off && cut.playing && slice.to < clip.to) show(slice.to)
    },
    cutAway(side: 'before' | 'after') {
      onEdit((e) => cutAway(game, e, clip, here(), side))
    },
    louder(loud: number) {
      const slice = sliceAt(clip.slices, here())
      if (slice) onEdit((e) => setSlice(e, clip, here(), { loud }), `loud ${clip.id} ${slice.from}`)
    },
    /** To the split, or the end of the clip, before or after where you are. */
    hop(by: 1 | -1) {
      const spots = [clip.from, ...splitsOf(edits, clip).map((s) => s.t), clip.to - 0.05]
      const to = by === 1 ? spots.find((t) => t > here() + 0.05) : spots.findLast((t) => t < here() - 0.05)
      if (to !== undefined) show(to)
    },
    entitle: (title: string) => onEdit((e) => entitle(e, clip.id, title), `title ${clip.id}`),
    /** While you type a title, only this clip plays, so the title doesn't go to the next one. */
    stay: () => cut.stay(clip.id),
    /** Puts it back the way it was found, or removes one made by hand. */
    reset: () => onEdit((e) => (clip.own ? remove(e, clip.id) : untrim(e, clip.id))),
    play: () => cut.open(clip, true),
  }
}
