/** The current clip up close, with an edge to drag at each end. */
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { reach, type Clip } from '../core/clips.ts'
import type { Game } from '../core/game.ts'
import { exact, long, wonBy } from '../core/story.ts'
import { Icon } from './Icon.tsx'
import { letGo } from './letGo.ts'
import { Ruler } from './Ruler.tsx'
import { useTick, type Ticker } from './ticker.ts'

interface Props {
  game: Game
  clip: Clip
  ticker: Ticker
  onMove: (edge: 'from' | 'to', t: number, settled: boolean) => void
  onScrub: (t: number, settled: boolean) => void
  onPlay: () => void
  /** Puts the edges back, or removes a clip made by hand. */
  onReset: () => void
  onSave: () => void
  /** Who got each kill is no secret anymore. */
  known: boolean
}

/** Seconds shown on each side of the clip, so there is somewhere to drag to. */
const ROOM = 20

export function Trim({ game, clip, ticker, onMove, onScrub, onPlay, onReset, onSave, known }: Props) {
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
      // The edges sit inside the strip, so letting go of one passes by here twice.
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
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
      {by < 0 ? '−1' : '+1'}
      <span>&nbsp;s</span>
    </button>
  )
  /** Everything about one end of the clip. */
  const end = (which: 'from' | 'to', name: string, key: string) => (
    <div role="group" aria-label={name} className={`end ${which}`}>
      <div className="stepper">
        {nudge(which, -1)}
        <b>{exact(clip[which])}</b>
        {nudge(which, 1)}
      </div>
      <button onClick={() => onMove(which, t, true)} title={key}>
        {name} here
      </button>
    </div>
  )
  const changed = clip.own || clip.moved.from || clip.moved.to
  return (
    <section className="trim" aria-label="This clip">
      <div className="edges" onClick={letGo}>
        {end('from', 'Start', 'I')}
        <div className="middle">
          {changed && (
            <button className="reset" onClick={onReset} title={clip.own ? undefined : 'Undo the trim'}>
              <Icon name={clip.own ? 'remove' : 'undo'} size={18} />
              <span>{clip.own ? 'Remove' : 'Reset'}</span>
            </button>
          )}
          <button onClick={onPlay}>
            <Icon name="play" size={18} />
            Play clip
          </button>
          <button onClick={onSave}>
            <Icon name="save" size={18} />
            Save clip
          </button>
        </div>
        {end('to', 'End', 'O')}
      </div>
      <div className="close" ref={track} {...drag(onScrub)}>
        <Ruler from={a} to={b} most={12} />
        <div className="track">
          <div className="kept" style={{ left: place(clip.from), right: `calc(100% - ${place(clip.to)})` }}>
            <span>{long(clip.to - clip.from)}</span>
          </div>
          {game.deaths
            .filter((d) => d.t > a && d.t < b)
            .map((d) => (
              <i key={`${d.t}-${d.who}`} className={known ? (wonBy(game, d) ? 'right' : 'left') : undefined} style={{ left: place(d.t) }} />
            ))}
          {edge('from', 'Start of the clip')}
          {edge('to', 'End of the clip')}
        </div>
        {t >= a && t <= b && <b className="head" style={{ left: place(t) }} />}
      </div>
    </section>
  )
}
