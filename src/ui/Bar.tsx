/** The bar you drag. It is the whole game: every fight stands on it, taller for bigger ones, gold for the picked ones. */
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { reach, type Clip } from '../core/clips.ts'
import type { Game } from '../core/game.ts'
import { clipAt } from '../core/playback.ts'
import { clock } from '../core/story.ts'
import { Ruler } from './Ruler.tsx'
import { useTick, type Ticker } from './ticker.ts'

interface Props {
  game: Game
  clips: Clip[]
  current: string | null
  ticker: Ticker
  /** What to call a clip, minding spoilers. */
  label: (c: Clip) => string
  onScrub: (t: number, settled: boolean) => void
}

/** Bigger than this looks the same. */
const BIG = 10
const KEYS: Record<string, number> = { ArrowLeft: -5, ArrowRight: 5, ArrowDown: -5, ArrowUp: 5, PageDown: -30, PageUp: 30 }

export function Bar({ game, clips, current, ticker, label, onScrub }: Props) {
  const t = useTick(ticker)
  const [first, last] = reach(game)
  const track = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const [over, setOver] = useState<number | null>(null)
  const keep = (x: number) => Math.min(last, Math.max(first, x))
  const place = (x: number) => `${((keep(x) - first) / (last - first)) * 100}%`
  const read = (e: PointerEvent) => {
    const r = track.current!.getBoundingClientRect()
    return keep(first + ((e.clientX - r.left) / r.width) * (last - first))
  }

  const down = (e: PointerEvent) => {
    if (e.button) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragging.current = true
    setOver(read(e))
    onScrub(read(e), false)
  }
  const move = (e: PointerEvent) => {
    setOver(read(e))
    if (dragging.current) onScrub(read(e), false)
  }
  const up = (e: PointerEvent) => {
    if (!dragging.current) return
    dragging.current = false
    if (e.pointerType !== 'mouse') setOver(null)
    onScrub(read(e), true)
  }
  const key = (e: KeyboardEvent) => {
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? game.length : KEYS[e.key] ? t + KEYS[e.key]! : null
    if (to === null) return
    e.preventDefault()
    e.stopPropagation()
    onScrub(keep(to), true)
  }

  const pointed = over === null ? null : clipAt(clips, over)
  const here = clipAt(clips, t)
  return (
    <div
      className="bar"
      ref={track}
      role="slider"
      tabIndex={0}
      aria-label="Time in the game"
      aria-valuemin={0}
      aria-valuemax={game.length}
      aria-valuenow={Math.round(keep(t))}
      aria-valuetext={`${clock(t)}${here ? `, ${label(here)}` : ''}`}
      onKeyDown={key}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerLeave={() => !dragging.current && setOver(null)}
    >
      <Ruler from={first} to={last} most={10} />
      <div className="lane">
        <div className="strip" style={{ left: place(0), right: `calc(100% - ${place(game.length)})` }} />
        {clips.map((c) => (
          <i
            key={c.id}
            className={`${c.on ? 'on' : ''}${c.id === current ? ' now' : ''}`}
            style={{ left: place(c.from), width: `calc(${place(c.to)} - ${place(c.from)})`, height: `${24 + (Math.min(BIG, c.part.deaths.length) / BIG) * 66}%` }}
          />
        ))}
      </div>
      <b className="head" style={{ left: place(t) }} />
      {over !== null && (
        <span className="tip" style={{ left: `clamp(70px, ${place(over)}, calc(100% - 70px))` }}>
          {clock(over)}
          {pointed && ` ${label(pointed)}`}
        </span>
      )}
    </div>
  )
}
