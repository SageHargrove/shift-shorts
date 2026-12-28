/** Takes one small spot out of a picture, as brightness, at the size the stored digits were made for. */

export interface Spot {
  x: number
  y: number
  width: number
  height: number
}

/** Rows of brightness, one byte a pixel. `x` and `y` say where in the picture its first pixel sits. */
export interface Plane {
  data: Uint8Array
  offset: number
  stride: number
  x: number
  y: number
  width: number
  height: number
}

interface Mix {
  first: number
  weights: number[]
}

/** Which pixels go into each step along one side, and how much of each. Smaller pictures are smoothed, bigger ones averaged. */
function mixes(from: number, scale: number, steps: number, start: number, size: number): Mix[] {
  const reach = Math.max(1, scale)
  return Array.from({ length: steps }, (_, i) => {
    const middle = (from + i + 0.5) * scale
    const first = Math.max(start, Math.floor(middle - reach))
    const last = Math.min(start + size - 1, Math.ceil(middle + reach))
    const weights = Array.from({ length: last - first + 1 }, (_, k) => Math.max(0, 1 - Math.abs(first + k + 0.5 - middle) / reach))
    const sum = weights.reduce((a, b) => a + b, 0) || 1
    return { first: first - start, weights: weights.map((w) => w / sum) }
  })
}

/** The piece of the picture needed for a spot, on even pixels, which is all a video frame can be cut on. */
export function around(spot: Spot, scale: { x: number; y: number }, width: number, height: number): Spot {
  const [padX, padY] = [Math.max(1, scale.x) + 1, Math.max(1, scale.y) + 1]
  const x = Math.max(0, Math.floor((spot.x * scale.x - padX) / 2) * 2)
  const y = Math.max(0, Math.floor((spot.y * scale.y - padY) / 2) * 2)
  const right = Math.min(width & ~1, Math.ceil(((spot.x + spot.width) * scale.x + padX) / 2) * 2)
  const bottom = Math.min(height & ~1, Math.ceil(((spot.y + spot.height) * scale.y + padY) / 2) * 2)
  return { x, y, width: right - x, height: bottom - y }
}

export function shrink(plane: Plane, spot: Spot, scale: { x: number; y: number }): Float32Array {
  const across = mixes(spot.x, scale.x, spot.width, plane.x, plane.width)
  const down = mixes(spot.y, scale.y, spot.height, plane.y, plane.height)
  const out = new Float32Array(spot.width * spot.height)
  down.forEach((d, y) =>
    across.forEach((a, x) => {
      let sum = 0
      d.weights.forEach((wy, j) => {
        const row = plane.offset + (d.first + j) * plane.stride + a.first
        a.weights.forEach((wx, i) => (sum += wy * wx * plane.data[row + i]!))
      })
      out[y * spot.width + x] = sum
    }),
  )
  return out
}
