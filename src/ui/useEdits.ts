/** Your picks and trims for each match. They stay in this browser, so closing the page doesn't lose them. */
import { useCallback, useMemo, useRef } from 'react'
import { fromRanges, pickBest, readEdits, type Edits } from '../core/clips.ts'
import { entitle } from '../core/editing.ts'
import type { Game } from '../core/game.ts'
import type { Entry } from '../core/link.ts'
import { keep, kept, useKept } from './kept.ts'

/** How many fights are picked when you open a game. */
const USUAL = 10

/** Picks that came in a link are kept apart from your own for the same match, and so are the ones from somebody's own screen. */
const nameOf = (e: Entry) => `clips:${e.match}${e.eyes ? ` seen by ${e.eyes}` : ''}${e.clips ? `:${e.clips.flat().join(',')}` : ''}`

const first = (game: Game, e: Entry): Edits => (e.clips ? fromRanges(game, e.clips) : pickBest(game, USUAL))

/** The picks for a game that isn't on screen. */
export const savedEdits = (entry: Entry, game: Game): Edits => readEdits(kept(nameOf(entry))) ?? first(game, entry)

/** Gives a clip in a game that isn't on screen a title. */
export const keepTitle = (entry: Entry, game: Game, id: string, title: string): void => keep(nameOf(entry), JSON.stringify(entitle(savedEdits(entry, game), id, title)))

export interface Editing {
  edits: Edits | null
  /**
   * `same` when it goes on with the last change, like the next step of a drag, so undo takes both back at once. With a
   * word instead, it goes on if the last change had the same word.
   */
  change: (f: (e: Edits) => Edits, same?: boolean | string) => void
  undo: () => void
  redo: () => void
}

/** The picks of one match at some point, to go back to. */
interface Step {
  name: string
  edits: Edits
}

/** Goes to the last step in `from`, and leaves how it is now in `to` for the way back. */
function go(from: Step[], to: Step[]): void {
  const step = from.pop()
  const now = step && readEdits(kept(step.name))
  if (!now) return
  to.push({ name: step.name, edits: now })
  keep(step.name, JSON.stringify(step.edits))
}

export function useEdits(entry: Entry, game: Game | null): Editing {
  const name = nameOf(entry)
  const [saved] = useKept(name, '')
  const edits = useMemo(() => game && (readEdits(saved || null) ?? first(game, entry)), [saved, game, entry])
  const past = useRef<Step[]>([])
  const undone = useRef<Step[]>([])
  const word = useRef<string | null>(null)
  const change = useCallback(
    (f: (e: Edits) => Edits, same: boolean | string = false) => {
      const next = edits && f(edits)
      if (!next || next === edits) return
      if (typeof same === 'string' ? same !== word.current : !same) past.current.push({ name, edits })
      word.current = typeof same === 'string' ? same : null
      undone.current = []
      keep(name, JSON.stringify(next))
    },
    [edits, name],
  )
  const undo = useCallback(() => {
    word.current = null
    go(past.current, undone.current)
  }, [])
  const redo = useCallback(() => {
    word.current = null
    go(undone.current, past.current)
  }, [])
  return { edits, change, undo, redo }
}
