/** Plays the cut of one match, game after game, and stamps each part on the card as it goes. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { cut } from '../core/cut.ts'
import { cutList } from '../core/editor.ts'
import { toLink, type Entry } from '../core/link.ts'
import { follow, lengthOf, skip, stops } from '../core/playback.ts'
import { between, type Names } from '../core/story.ts'
import { Card } from './Card.tsx'
import { useGame, type Region } from './data.ts'
import { doneBy, useNow } from './now.ts'
import { usePlayer } from './player.ts'
import { keep, kept, markSeen } from './seen.ts'

/** Phones and tablets have their own volume buttons, and iPhones ignore a page that tries to change the sound. */
const TOUCH = matchMedia('(hover: none) and (pointer: coarse)').matches

const LENGTHS = [
  { minutes: 5, label: '5 min' },
  { minutes: 10, label: '10 min' },
  { minutes: Infinity, label: 'Every fight' },
] as const

export interface Showing {
  title: string
  region?: Region
  bestOf?: 1 | 3
  /** The team that was already through. The other one stays unnamed until you press play. */
  holder?: string
  games: Entry[]
}

export function Watch({ show }: { show: Showing }) {
  const [index, setIndex] = useState(0)
  const [minutes, setMinutes] = useState<number>(10)
  const [won, setWon] = useState<Record<number, string>>({})
  const entry = show.games[index]!
  const loaded = useGame(entry.match)
  const game = loaded.state === 'ready' ? loaded.value : null

  const parts = useMemo(() => (game ? cut(game, minutes) : []), [game, minutes])
  const list = useMemo(() => (game ? stops(game, parts, entry.start) : []), [game, parts, entry.start])

  const [at, setAt] = useState(0)
  const [reached, setReached] = useState(-1)
  const [done, setDone] = useState(false)
  const [loud, setLoud] = useState(() => kept('sound', 80))
  const target = useRef<{ to: number; until: number } | null>(null)

  const frame = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  // One player per match page: later games in another video are loaded into it.
  const [first] = useState(() => show.games[0]!.video)
  const player = usePlayer(box, list[0] || index > 0 ? { video: first, at: index === 0 ? (list[0]?.from ?? 0) : 0 } : null)
  const now = useNow()

  const go = useCallback(
    (to: number) => {
      const stop = list[to]
      if (!stop) return
      target.current = { to: stop.from, until: Date.now() + 8000 }
      setAt(to)
      setReached((r) => Math.max(r, stop.part))
      setDone(false)
      player.play(entry.video, stop.from)
    },
    // The player object is new on every render, but it always drives the same frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, entry.video],
  )

  const playing = player.state === 'playing'
  const started = reached >= 0

  // Pressing play inside the video counts too.
  useEffect(() => {
    if (playing && !started && list.length) setReached(0)
  }, [playing, started, list.length])

  useEffect(() => {
    if (!playing || done || !list.length || !game) return
    const timer = setInterval(() => {
      const t = player.time()
      const aim = target.current
      if (aim) {
        // Wait for the jump to land before judging where we are.
        if (Math.abs(t - aim.to) > 3 && Date.now() < aim.until) return
        target.current = null
      }
      const move = follow(list, at, t)
      if ('done' in move) {
        player.pause()
        setDone(true)
        markSeen(game.id)
        setWon((w) => ({ ...w, [index]: entry.names[game.winner] }))
      } else if ('seek' in move) go(move.at)
      else if (move.at !== at) {
        setAt(move.at)
        setReached((r) => Math.max(r, list[move.at]!.part))
      }
    }, 150)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, done, list, at, go, game, index])

  useEffect(() => {
    if (!TOUCH) player.volume(loud)
  }, [loud, player.ready]) // eslint-disable-line react-hooks/exhaustive-deps

  // Some phones only start a video from a tap on the video itself, so the first press of our button does nothing there.
  const [stuck, setStuck] = useState(false)
  const asleep = started && !done && player.state === 'waiting'
  useEffect(() => {
    if (!asleep) return
    const timer = setTimeout(() => setStuck(true), 2500)
    return () => {
      clearTimeout(timer)
      setStuck(false)
    }
  }, [asleep])

  const change = (m: number) => {
    setMinutes(m)
    if (!started || !game) return
    // Keep going from the same moment, in the new cut.
    const next = stops(game, cut(game, m), entry.start)
    const move = follow(next, 0, player.time())
    setAt(move.at)
    setReached(next[move.at]?.part ?? 0)
    if ('seek' in move && playing) {
      target.current = { to: move.seek, until: Date.now() + 8000 }
      player.play(entry.video, move.seek)
    }
  }

  const step = (by: 1 | -1) => {
    const to = skip(list, at, player.time(), by)
    if (to !== null) go(to)
  }

  const toggle = () => {
    if (done || !started) go(done ? 0 : at)
    else if (playing) player.pause()
    else player.resume()
  }

  const nextGame = () => {
    setIndex(index + 1)
    setAt(0)
    setReached(-1)
    setDone(false)
    target.current = null
    setWaiting(true)
  }
  // Start the next game as soon as its record is in.
  const [waiting, setWaiting] = useState(false)
  useEffect(() => {
    if (waiting && list.length && game?.id === entry.match) {
      setWaiting(false)
      go(0)
    }
  }, [waiting, list, game, entry.match, go])

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const on = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey) return
      // What the Tab key landed on keeps its own keys: space presses a button, arrows move the sound slider and the lengths.
      if (e.key === ' ' && on.matches('button, a, input')) return
      if (e.key.startsWith('Arrow') && on.matches('input')) return
      const act = { ' ': toggle, k: toggle, arrowright: () => step(1), arrowleft: () => step(-1), f: full }[e.key.toLowerCase()]
      if (!act || !list.length) return
      e.preventDefault()
      act()
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })

  // Clicking inside the video hands YouTube the keyboard, which it ignores here. Take it back.
  useEffect(() => {
    let tabbed = 0
    const key = (e: KeyboardEvent) => (tabbed = e.key === 'Tab' ? Date.now() : 0)
    const lost = () =>
      setTimeout(() => {
        const on = document.activeElement
        if (on instanceof HTMLIFrameElement && Date.now() - tabbed > 500) on.blur()
      })
    window.addEventListener('keydown', key, true)
    window.addEventListener('blur', lost)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('blur', lost)
    }
  }, [])

  const [filled, setFilled] = useState(false)
  useEffect(() => {
    const changed = () => setFilled(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [])
  const full = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void frame.current?.requestFullscreen?.()
  }

  const part = list[at]?.part ?? 0
  const line = game && started && parts[part] ? between(game, part ? parts[part - 1]!.to : 0, parts[part]!, entry.names) : null
  const last = index === show.games.length - 1
  const left = lengthOf(list)

  return (
    <main className="watch">
      <div className={playing ? 'stage' : 'stage still'} ref={frame}>
        <div className="screen">
          <div className="video" ref={box} />
          {player.error && (
            <p className="blocked" role="alert">
              {player.error} <a href={`https://www.youtube.com/watch?v=${entry.video}&t=${Math.floor(list[at]?.from ?? 0)}s`}>Open it on YouTube</a>
            </p>
          )}
        </div>

        <div className="bar">
          <p className="line" aria-live="polite">
            {loaded.state === 'failed' ? (
              loaded.why
            ) : done ? (
              <EndLine show={show} won={won} index={index} last={last} winner={game ? entry.names[game.winner] : ''} />
            ) : stuck ? (
              <>
                <b>Tap the video to start it.</b> Your browser wants the first tap there.
              </>
            ) : line ? (
              <>
                <b>{line.when}.</b> {line.facts.join(' ')}
              </>
            ) : game ? (
              <>
                Start now and you're done by <b>{doneBy(now, left)}</b>.
              </>
            ) : (
              'Getting the match record.'
            )}
          </p>

          <div className="controls" onClick={letGo} onPointerUp={letGo}>
            {done && !last ? (
              <button className="main" onClick={nextGame}>
                Next game
              </button>
            ) : (
              <button className="main" onClick={toggle} disabled={!list.length || !player.ready} title="Space bar">
                {done ? 'Watch again' : playing ? 'Pause' : started ? 'Play' : 'Clock in'}
              </button>
            )}
            <button onClick={() => step(-1)} disabled={!started} title="Left arrow">
              Back
            </button>
            <button onClick={() => step(1)} disabled={!started || done || skip(list, at, 0, 1) === null} title="Right arrow">
              Next fight
            </button>
            {!TOUCH && (
              <label className="volume">
                <span>Sound</span>
                <input type="range" min={0} max={100} step={5} value={loud} onChange={(e) => setLoud(keep('sound', Number(e.target.value)))} />
              </label>
            )}
            {document.fullscreenEnabled && (
              <button onClick={full} title="F">
                {filled ? 'Leave full screen' : 'Full screen'}
              </button>
            )}
            <fieldset className="length">
              <legend>Length</legend>
              {LENGTHS.map((l) => (
                <label key={l.label}>
                  <input type="radio" name="length" checked={minutes === l.minutes} onChange={() => change(l.minutes)} />
                  <span>{l.label}</span>
                </label>
              ))}
            </fieldset>
          </div>
        </div>
      </div>

      <aside>
        <Card
          show={show}
          number={index + 1}
          names={started || index > 0 || !show.holder ? entry.names : hide(entry.names, show.holder)}
          game={game}
          parts={parts}
          reached={reached}
          current={done ? -1 : part}
          done={done}
          onPick={(p) => go(list.findIndex((s) => s.part === p))}
        />
        {game && <Tools entry={entry} entries={show.games} list={() => cutList(game, parts, entry)} />}
      </aside>
    </main>
  )
}

/** After a mouse click the control lets go of the keyboard, so the space bar pauses instead of pressing it again. */
function letGo(e: React.MouseEvent) {
  if (e.type === 'pointerup' || e.detail > 0) requestAnimationFrame(() => (document.activeElement as HTMLElement | null)?.blur())
}

const hide = (names: Names, holder: string): Names =>
  names[0] === holder ? [names[0], 'The challenger'] : ['The challenger', names[1]]

function EndLine({ show, won, index, last, winner }: { show: Showing; won: Record<number, string>; index: number; last: boolean; winner: string }) {
  if (!last) return <><b>{winner}</b> won game {index + 1}.</>
  if (show.games.length === 1) return <><b>{winner}</b> won. That's the match.</>
  const names = Object.values(won)
  const tally = [...new Set(names)].map((n) => ({ n, w: names.filter((x) => x === n).length })).sort((a, b) => b.w - a.w)
  // Someone who opened the last game first hasn't seen the others, so don't add them up.
  if (names.length < show.games.length || !tally[0]) return <><b>{winner}</b> won the last game.</>
  return (
    <>
      <b>{tally[0].n}</b> won the match {tally[0].w} to {tally[1]?.w ?? 0}.
    </>
  )
}

function Tools({ entry, entries, list }: { entry: Entry; entries: Entry[]; list: () => string }) {
  const [copied, setCopied] = useState(false)
  const link = `${location.origin}${location.pathname}#${toLink(entries)}`
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
    } catch {
      window.prompt('Copy this link', link)
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  const save = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([list()], { type: 'text/csv' }))
    a.download = `match-${entry.match}-cut.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  return (
    <div className="tools">
      <button onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
      <button onClick={save} title="The times of every part in the video, as a spreadsheet">
        Cut list for editors
      </button>
    </div>
  )
}
