/** Whose screen a game of your own is seen from. Said once, or worked out, and then remembered for every other game. */
import { useMemo } from 'react'
import { hasEyes, seenBy } from '../core/eyes.ts'
import type { Game } from '../core/game.ts'
import type { Entry } from '../core/link.ts'
import { keep, kept, useKept } from './kept.ts'

/** Account numbers, the latest one first. */
const ME = 'me'
const EVERYONE = 'all'
const heroIn = (match: number) => `hero:${match}`

const accounts = (): number[] => (kept(ME) ?? '').split(' ').map(Number).filter(Boolean)

export function itsMe(account: number): void {
  if (accounts()[0] !== account) keep(ME, [account, ...accounts().filter((a) => a !== account)].slice(0, 5).join(' '))
}

/** The slot this game is seen from, or null for all of it. */
function slotIn(game: Game): number | null {
  if (!hasEyes(game)) return null
  const said = kept(heroIn(game.id))
  if (said) return said === EVERYONE ? null : Number(said)
  for (const account of accounts()) {
    const player = game.players.find((p) => p.account === account)
    if (player) return player.slot
  }
  return null
}

export function pickHero(game: Game, slot: number | null): void {
  const account = game.players.find((p) => p.slot === slot)?.account
  if (account) itsMe(account)
  keep(heroIn(game.id), slot === null ? EVERYONE : String(slot))
}

/** The game the way it was seen, and its entry with that written on it, so its picks are kept apart. */
export function throughEyes(entry: Entry, game: Game): { entry: Entry; game: Game } {
  const slot = slotIn(game)
  return slot === null ? { entry, game } : { entry: { ...entry, eyes: slot }, game: seenBy(game, slot) }
}

export function useEyes(entry: Entry, game: Game | null): { entry: Entry; game: Game | null } {
  const [me] = useKept(ME, '')
  const [hero] = useKept(heroIn(entry.match), '')
  // Both are read again in there.
  return useMemo(() => (game ? throughEyes(entry, game) : { entry, game }), [entry, game, me, hero]) // eslint-disable-line react-hooks/exhaustive-deps
}
