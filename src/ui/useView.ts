/** The part of a clip's timeline you see. Zoomed in, it turns the page when the playhead leaves it. */
import { useEffect, useEffectEvent, useRef, useState } from 'react'

type Range = readonly [from: number, to: number]

/** It never shows less than this many seconds. */
const CLOSEST = 3
const STEP = 1.6

export function useView([first, last]: Range, t: number) {
  const track = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1)
  const [middle, setMiddle] = useState(0)
  /** It stands still while something is dragged, or the edge would run away from the finger. */
  const [held, setHeld] = useState<Range | null>(null)

  const wide = (last - first) / zoom
  const from = Math.max(first, Math.min(last - wide, middle - wide / 2))
  const view: Range = held ?? (zoom === 1 ? [first, last] : [from, from + wide])
  const most = Math.max(1, (last - first) / CLOSEST)

  /** Zooms in or out. The second it's about stays where it is on the screen. */
  function by(steps: number, at = t >= view[0] && t <= view[1] ? t : (view[0] + view[1]) / 2) {
    const next = Math.max(1, Math.min(most, zoom * STEP ** steps))
    const share = (at - view[0]) / (view[1] - view[0])
    const will = (last - first) / next
    setZoom(next)
    setMiddle(at + (0.5 - share) * will)
  }

  const [a, b] = view
  useEffect(() => {
    if (zoom === 1 || held || t < first || t > last || (t >= a && t <= b)) return
    setMiddle(t + (t > b ? 0.4 : -0.4) * (b - a))
  }, [t, zoom, held, a, b, first, last])

  const wheel = useEffectEvent((e: WheelEvent) => {
    const box = track.current!.getBoundingClientRect()
    const sideways = e.deltaX || (e.shiftKey ? e.deltaY : 0)
    if (e.ctrlKey || e.metaKey) by(-Math.sign(e.deltaY), a + ((e.clientX - box.left) / box.width) * (b - a))
    else if (sideways && zoom > 1) setMiddle((a + b) / 2 + (sideways / box.width) * (b - a))
    else return
    e.preventDefault()
  })
  useEffect(() => {
    const el = track.current!
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  return { track, view, hold: () => setHeld(view), letGo: () => setHeld(null), in: () => by(1), out: () => by(-1), fit: () => setZoom(1), closest: zoom >= most, all: zoom === 1 }
}
