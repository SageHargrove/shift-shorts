/** Your picks and trims for each match. They stay in this browser, so closing the page doesn't lose them. */
import { useCallback, useMemo } from 'react'
import { fromRanges, pickBest, readEdits, type Edits } from '../core/clips.ts'
import type { Game } from '../core/game.ts'
import type { Entry } from '../core/link.ts'
import { keep, useKept } from './kept.ts'

/** The cut you start with, in minutes. */
export const USUAL = 10

/** Picks that came in a link are kept apart from your own for the same match. */
const nameOf = (e: Entry) => `clips:${e.match}${e.clips ? `:${e.clips.flat().join(',')}` : ''}`

const first = (game: Game, e: Entry): Edits => (e.clips ? fromRanges(game, e.clips) : pickBest(game, USUAL))

export function useEdits(entry: Entry, game: Game | null): [Edits | null, (change: (e: Edits) => Edits) => void] {
  const name = nameOf(entry)
  const [saved] = useKept(name, '')
  const edits = useMemo(() => game && (readEdits(saved || null) ?? first(game, entry)), [saved, game, entry])
  const change = useCallback((f: (e: Edits) => Edits) => edits && keep(name, JSON.stringify(f(edits))), [edits, name])
  return [edits, change]
}
