/** Finds out exactly where games start in a video, by playing a few seconds of each and reading the clock on screen. */
import { useEffect, useRef, useState, type RefObject } from 'react'
import { sinceStart, type Game } from '../core/game.ts'
import type { Entry } from '../core/link.ts'
import { startSoFar } from '../tape/find.ts'
import { watchTab, type Watching } from '../tape/screen.ts'
import { fetchGame } from './data.ts'
import { keep, kept } from './kept.ts'
import { lineUpName } from './places.ts'
import type { Player } from './player.ts'

const EVERY = 250
/** Looks at one spot before trying the next. */
const LOOKS = 30
/** After a jump a player can say it's up to 1.7 seconds further while the picture hasn't moved yet. */
const STILL = 2
/** How long the video gets to start moving. The first time an ad can come before it. */
const AD = 45_000
const JUMP = 8_000

export interface Search {
  game: Game
  /** The seconds of the video to look at, one after the other until the clock can be read. */
  at: number[]
  found: (start: number) => void
}

async function look({ game, at }: Search, player: RefObject<Player>, tab: Watching, screen: Element, wait: number, gone: () => boolean): Promise<number | null> {
  for (const from of at) {
    const looks: { at: number; clock: number }[] = []
    player.current.play(from)
    const late = Date.now() + wait
    let looked = 0
    while (looked < LOOKS && Date.now() < late) {
      await new Promise((r) => setTimeout(r, EVERY))
      if (gone()) return null
      const now = player.current.time()
      if (now < from + STILL || now > from + 60) continue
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

export function useReading(player: Player, screen: RefObject<HTMLElement | null>) {
  const [reading, setReading] = useState(false)
  const [failed, setFailed] = useState(false)
  const live = useRef(player)
  live.current = player
  const stopped = useRef(false)
  useEffect(() => {
    stopped.current = false
    return () => void (stopped.current = true)
  }, [])

  /** Has to be called right from a click. Says whether it found everything. */
  async function read(searches: () => Promise<Search[]>): Promise<boolean> {
    setFailed(false)
    // Being told no is fine. Anything else means this browser can't, and typing it in is what's left.
    const tab = await watchTab().catch((e: Error) => void setFailed(e.name !== 'NotAllowedError'))
    if (!tab || !screen.current) return false
    stopped.current = false
    setReading(true)
    live.current.sharp?.(true)
    const gone = () => stopped.current || tab.over
    let all = true
    let wait = AD
    for (const search of await searches().catch(() => ((all = false), []))) {
      const start = gone() ? null : await look(search, live, tab, screen.current, wait, gone)
      if (start === null) all = false
      else search.found(start)
      wait = JUMP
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

/** What the clock should say where it looks. The desk or a replay can be up at one of them. */
const SPOTS = [75, 150, 240, 45, 360]
/** The same as seconds of the video, for a game that was already going when it began. */
const ALREADY_ON = [10, 40, 90, 150]

/** The games of a match whose place is only a guess so far. What it finds is remembered. */
export const guessed = (games: Entry[]): Promise<Search[]> =>
  Promise.all(
    games
      .filter((e) => e.about && !kept(lineUpName(e)))
      .map(async (e) => {
        const game = await fetchGame(e.match)
        const spots = SPOTS.filter((t) => t < game.length).map((t) => e.start + sinceStart(game, t))
        const at = spots[0]! > 0 ? spots.filter((t) => t > 0) : ALREADY_ON
        return { game, at, found: (start) => keep(lineUpName(e), String(start)) }
      }),
  )
