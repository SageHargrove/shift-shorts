/** Times along a bar, at round numbers. */
import { clock } from '../core/story.ts'

const STEPS = [5, 10, 15, 30, 60, 120, 300, 600]

export function Ruler({ from, to, most }: { from: number; to: number; most: number }) {
  const step = STEPS.find((s) => (to - from) / s <= most) ?? STEPS.at(-1)!
  const first = Math.max(step, Math.ceil(from / step) * step)
  // One right at the end would be cut off.
  const last = to - (to - from) * 0.04
  const marks = Array.from({ length: Math.max(0, Math.floor((last - first) / step) + 1) }, (_, i) => first + i * step)
  return (
    <div className="ruler" aria-hidden="true">
      {marks.map((t) => (
        <span key={t} style={{ left: `${((t - from) / (to - from)) * 100}%` }}>
          {clock(t)}
        </span>
      ))}
    </div>
  )
}
