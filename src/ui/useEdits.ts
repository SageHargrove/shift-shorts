/** Your picks and trims for each match. They stay in this browser, so closing the page doesn't lose them. */
import { useCallback, useMemo, useRef } from 'react'
import { fromRanges, pickBest, readEdits, type Edits } from '../core/clips.ts'
import type { Game } from '../core/game.ts'
import type { Entry } from '../core/link.ts'
import { keep, kept, useKept } from './kept.ts'

/** The cut you start with, in minutes. */
export const USUAL = 10

/** Picks that came in a link are kept apart from your own for the same match. */
const nameOf = (e: Entry) => `clips:${e.match}${e.clips ? `:${e.clips.flat().join(',')}` : ''}`

const first = (game: Game, e: Entry): Edits => (e.clips ? fromRanges(game, e.clips) : pickBest(game, USUAL))

/** The picks for a game that isn't on screen. */
export const savedEdits = (entry: Entry, game: Game): Edits => readEdits(kept(nameOf(entry))) ?? first(game, entry)

export interface Editing {
  edits: Edits | null
  /** `same` when it goes on with the last change, like the next step of a drag, so undo takes both back at once. */
  change: (f: (e: Edits) => Edits, same?: boolean) => void
  undo: () => void
}

export function useEdits(entry: Entry, game: Game | null): Editing {
  const name = nameOf(entry)
  const [saved] = useKept(name, '')
  const edits = useMemo(() => game && (readEdits(saved || null) ?? first(game, entry)), [saved, game, entry])
  const past = useRef<{ name: string; edits: Edits }[]>([])
  const change = useCallback(
    (f: (e: Edits) => Edits, same = false) => {
      if (!edits) return
      if (!same) past.current.push({ name, edits })
      keep(name, JSON.stringify(f(edits)))
    },
    [edits, name],
  )
  const undo = useCallback(() => {
    const last = past.current.pop()
    if (last) keep(last.name, JSON.stringify(last.edits))
  }, [])
  return { edits, change, undo }
}
