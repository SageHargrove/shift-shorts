/** Finds out exactly where the games of a match start, by playing a few seconds of each and reading the clock on screen. */
import { useEffect, useRef, useState, type RefObject } from 'react'
import { sinceStart, type Game } from '../core/game.ts'
import type { Entry } from '../core/link.ts'
import { startSoFar } from '../tape/find.ts'
import { watchTab, type Watching } from '../tape/screen.ts'
import { fetchGame } from './data.ts'
import { keep, kept } from './kept.ts'
import { lineUpName } from './places.ts'
import type { Player } from './player.ts'

/** What the clock should say where it looks. The desk or a replay can be up at one of them. */
const SPOTS = [75, 150, 240, 45, 360]
const EVERY = 250
/** Looks at one spot before trying the next. */
const LOOKS = 30
/** How long the video gets to start moving. The first time an ad can come before it. */
const AD = 45_000
const JUMP = 8_000

/** `about` is where the game starts, give or take. */
async function findStart(game: Game, about: number, player: RefObject<Player>, tab: Watching, screen: Element, wait: number, gone: () => boolean): Promise<number | null> {
  for (const spot of SPOTS) {
    if (spot > game.length) break
    const from = about + sinceStart(game, spot)
    const looks: { at: number; clock: number }[] = []
    player.current.play(from)
    const late = Date.now() + wait
    let looked = 0
    while (looked < LOOKS && Date.now() < late) {
      await new Promise((r) => setTimeout(r, EVERY))
      if (gone()) return null
      const now = player.current.time()
      if (now < from + 1 || now > from + 60) continue
      looked++
      const clock = tab.clock(screen)
      if (clock !== null) looks.push({ at: now, clock })
      const start = startSoFar(game, looks)
      if (start !== null) return start
    }
    // It never got there, so the other spots won't help.
    if (!looked) return null
  }
  return null
}

export function useReading(games: Entry[], player: Player, screen: RefObject<HTMLElement | null>) {
  const [reading, setReading] = useState(false)
  const [failed, setFailed] = useState(false)
  const live = useRef(player)
  live.current = player
  const stopped = useRef(false)
  useEffect(() => {
    stopped.current = false
    return () => void (stopped.current = true)
  }, [])

  /** Has to be called right from a click. Says whether every game has its place now. */
  async function read(): Promise<boolean> {
    const tab = await watchTab().catch(() => null)
    if (!tab || !screen.current) return false
    stopped.current = false
    setFailed(false)
    setReading(true)
    live.current.sharp?.(true)
    const gone = () => stopped.current || tab.over
    let all = true
    let wait = AD
    for (const e of games) {
      if (!e.about || kept(lineUpName(e))) continue
      const start = await fetchGame(e.match).then(
        (game) => findStart(game, e.start, live, tab, screen.current!, wait, gone),
        () => null,
      )
      if (start === null) all = false
      else keep(lineUpName(e), String(start))
      wait = JUMP
      if (gone()) break
    }
    tab.stop()
    live.current.sharp?.(false)
    live.current.pause()
    setReading(false)
    setFailed(!all && !gone())
    return all
  }
  return { reading, failed, read, stop: () => void (stopped.current = true) }
}
