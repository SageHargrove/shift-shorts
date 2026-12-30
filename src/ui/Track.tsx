/** The clip's timeline: its slices, a handle at each end and on every split, and the kills in it. */
import type { KeyboardEvent, PointerEvent } from 'react'
import { reach, secondsOf, type Clip } from '../core/clips.ts'
import type { Game } from '../core/game.ts'
import { clock, exact, long, wonBy } from '../core/story.ts'
import { Ruler } from './Ruler.tsx'
import type { ClipTools } from './useClip.ts'
import type { useView } from './useView.ts'

interface Props {
  game: Game
  clip: Clip
  splits: { i: number; t: number }[]
  /** Where the video is. */
  t: number
  view: ReturnType<typeof useView>
  tools: ClipTools
  onScrub: (t: number, settled: boolean) => void
  /** Who got each kill is no secret anymore. */
  known: boolean
}

export function Track({ game, clip, splits, t, view, tools, onScrub, known }: Props) {
  const [a, b] = view.view
  const [first, last] = reach(game)
  const place = (x: number) => `${((Math.min(b, Math.max(a, x)) - a) / (b - a)) * 100}%`
  const box = (s: { from: number; to: number }) => ({ left: place(s.from), right: `calc(100% - ${place(s.to)})` })
  const seen = (x: number) => x >= a && x <= b
  const read = (e: PointerEvent) => {
    const r = view.track.current!.getBoundingClientRect()
    return Math.round(Math.min(b, Math.max(a, a + ((e.clientX - r.left) / r.width) * (b - a))) * 100) / 100
  }

  /** What dragging on something does. */
  const drag = (act: (x: number, settled: boolean) => void) => ({
    onPointerDown(e: PointerEvent) {
      if (e.button) return
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      view.hold()
      act(read(e), false)
    },
    onPointerMove(e: PointerEvent) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) act(read(e), false)
    },
    onPointerUp(e: PointerEvent) {
      // The handles sit inside the strip, so letting go of one passes by here twice.
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
      act(read(e), true)
      view.letGo()
    },
    onPointerCancel: view.letGo,
  })
  /** Something to drag, or to move with the arrow keys. */
  const handle = (className: string, name: string, at: number, min: number, max: number, move: (x: number, settled?: boolean) => void) => ({
    className,
    style: { left: place(at) },
    role: 'slider',
    tabIndex: 0,
    title: 'Drag, or use the arrow keys',
    'aria-label': name,
    'aria-valuemin': Math.round(min),
    'aria-valuemax': Math.round(max),
    'aria-valuenow': Math.round(at),
    'aria-valuetext': exact(at),
    onKeyDown(e: KeyboardEvent) {
      const by = { ArrowLeft: -0.1, ArrowRight: 0.1, ArrowDown: -0.1, ArrowUp: 0.1 }[e.key]
      if (!by) return
      e.preventDefault()
      e.stopPropagation()
      move(at + by * (e.shiftKey ? 10 : 1))
    },
    ...drag(move),
  })

  return (
    <div className="close" ref={view.track} {...drag(onScrub)}>
      <Ruler from={a} to={b} most={12} />
      <div className="track">
        <div className="kept" style={box(clip)}>
          <span>{long(secondsOf(clip))}</span>
        </div>
        {clip.slices.length > 1 &&
          clip.slices
            .filter((s) => s.to > a && s.from < b)
            .map((s) => (
              <div key={s.from} className={`slice${s.off ? ' off' : ''}${t >= s.from && t < s.to ? ' now' : ''}`} style={box(s)}>
                {s.loud !== 1 && !s.off && <span>{Math.round(s.loud * 100)}%</span>}
              </div>
            ))}
        {game.deaths
          .filter((d) => d.t > a && d.t < b)
          .map((d) => (
            <i key={`${d.t}-${d.who}`} className={known ? (wonBy(game, d) ? 'right' : 'left') : undefined} style={{ left: place(d.t) }} />
          ))}
        {splits.map(({ i, t: at }) => seen(at) && <div key={i} {...handle('split', `Split at ${clock(at)}`, at, clip.from, clip.to, (x, settled) => tools.moveSplit(i, x, settled))} />)}
        {seen(clip.from) && <div {...handle('edge from', 'Start of the clip', clip.from, first, clip.to, (x, settled) => tools.moveEdge('from', x, settled))} />}
        {seen(clip.to) && <div {...handle('edge to', 'End of the clip', clip.to, clip.from, last, (x, settled) => tools.moveEdge('to', x, settled))} />}
      </div>
      {seen(t) && <b className="head" style={{ left: place(t) }} />}
    </div>
  )
}
