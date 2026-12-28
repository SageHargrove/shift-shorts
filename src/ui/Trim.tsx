/** The current clip up close, with an edge to drag at each end. */
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { reach, type Clip } from '../core/clips.ts'
import type { Game } from '../core/game.ts'
import { clock } from '../core/story.ts'
import { letGo } from './letGo.ts'
import { useTick, type Ticker } from './ticker.ts'

interface Props {
  game: Game
  clip: Clip
  ticker: Ticker
  label: string
  onMove: (edge: 'from' | 'to', t: number, settled: boolean) => void
  onScrub: (t: number, settled: boolean) => void
  onPlay: () => void
  /** Puts the edges back, or removes a clip made by hand. */
  onUndo: () => void
  onSave: () => void
}

/** Seconds shown on each side of the clip, so there is somewhere to drag to. */
const ROOM = 20

const exact = (t: number) => `${clock(t)}.${Math.floor((Math.abs(t) % 1) * 10 + 1e-6)}`
export const long = (s: number) => (s < 59.95 ? `${Math.round(s * 10) / 10} s` : clock(s))

export function Trim({ game, clip, ticker, label, onMove, onScrub, onPlay, onUndo, onSave }: Props) {
  const t = useTick(ticker)
  const track = useRef<HTMLDivElement>(null)
  // The view stands still while something is dragged, or the edge would run away from the finger.
  const [held, setHeld] = useState<readonly [number, number] | null>(null)
  const [first, last] = reach(game)
  const view = held ?? ([Math.max(first, clip.from - ROOM), Math.min(last, clip.to + ROOM)] as const)
  const [a, b] = view
  const place = (x: number) => `${((Math.min(b, Math.max(a, x)) - a) / (b - a)) * 100}%`
  const read = (e: PointerEvent) => {
    const r = track.current!.getBoundingClientRect()
    return Math.round(Math.min(b, Math.max(a, a + ((e.clientX - r.left) / r.width) * (b - a))) * 10) / 10
  }

  /** What dragging on something does. */
  const drag = (act: (x: number, settled: boolean) => void) => ({
    onPointerDown(e: PointerEvent) {
      if (e.button) return
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      setHeld(view)
      act(read(e), false)
    },
    onPointerMove(e: PointerEvent) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) act(read(e), false)
    },
    onPointerUp(e: PointerEvent) {
      if (!held) return
      act(read(e), true)
      setHeld(null)
    },
    onPointerCancel: () => setHeld(null),
  })
  const keys = (edge: 'from' | 'to') => (e: KeyboardEvent) => {
    const by = { ArrowLeft: -0.1, ArrowRight: 0.1, ArrowDown: -0.1, ArrowUp: 0.1 }[e.key]
    if (!by) return
    e.preventDefault()
    e.stopPropagation()
    onMove(edge, clip[edge] + by * (e.shiftKey ? 10 : 1), true)
  }

  const edge = (which: 'from' | 'to', name: string) => (
    <div
      className={`edge ${which}`}
      style={{ left: place(clip[which]) }}
      role="slider"
      tabIndex={0}
      aria-label={name}
      aria-valuemin={Math.round(which === 'from' ? first : clip.from)}
      aria-valuemax={Math.round(which === 'from' ? clip.to : last)}
      aria-valuenow={Math.round(clip[which])}
      aria-valuetext={exact(clip[which])}
      title="Drag, or use the arrow keys"
      onKeyDown={keys(which)}
      {...drag((x, settled) => onMove(which, x, settled))}
    />
  )
  const nudge = (which: 'from' | 'to', by: number) => (
    <button
      onClick={() => onMove(which, clip[which] + by, true)}
      aria-label={`${which === 'from' ? 'Start' : 'End'} a second ${by < 0 ? 'earlier' : 'later'}`}
    >
      {by < 0 ? '−1 s' : '+1 s'}
    </button>
  )
  const undo = clip.own ? 'Remove' : 'Undo'

  return (
    <section className="trim" aria-label="This clip" onClick={letGo}>
      <header>
        <h2>{label}</h2>
        <p>
          {exact(clip.from)} to {exact(clip.to)}, <b>{long(clip.to - clip.from)}</b>
        </p>
      </header>
      <div className="close" ref={track} {...drag(onScrub)}>
        <div className="kept" style={{ left: place(clip.from), right: `calc(100% - ${place(clip.to)})` }} />
        {game.deaths
          .filter((d) => d.t > a && d.t < b)
          .map((d) => (
            <i key={`${d.t}-${d.who}`} style={{ left: place(d.t) }} />
          ))}
        {t >= a && t <= b && <b className="head" style={{ left: place(t) }} />}
        {edge('from', 'Start of the clip')}
        {edge('to', 'End of the clip')}
      </div>
      <div className="edges">
        <div role="group" aria-label="Start">
          <span>Start</span>
          {nudge('from', -1)}
          {nudge('from', 1)}
          <button onClick={() => onMove('from', t, true)} title="I">
            Start here
          </button>
        </div>
        <div className="middle">
          <button onClick={onPlay}>Play clip</button>
          {(clip.own || clip.moved.from || clip.moved.to) && <button onClick={onUndo}>{undo}</button>}
          <button onClick={onSave}>Save clip</button>
        </div>
        <div role="group" aria-label="End">
          <span>End</span>
          {nudge('to', -1)}
          {nudge('to', 1)}
          <button onClick={() => onMove('to', t, true)} title="O">
            End here
          </button>
        </div>
      </div>
    </section>
  )
}
