/** The shapes a clip can be saved in, and how one picture of the show is drawn in each. */

export type Shape = 'wide' | 'tall' | 'zoom'

/** The part of the broadcast the scoreboard takes up, as shares of the picture. */
const BOARD = { left: 0.139, width: 0.722, height: 0.197 }
/** The small canvas behind the blur. A blur costs by the pixel, and nobody can tell. */
const BLUR = { width: 135, height: 240 }

export interface Size {
  width: number
  height: number
}

export function sizeOf(shape: Shape, width: number, height: number): Size {
  // Video needs even numbers.
  return shape === 'wide' ? { width: width & ~1, height: height & ~1 } : { width: 1080, height: 1920 }
}

/**
 * Bits a second. About 16 Mbps for 1080p at 60 frames a second, since clips get squeezed again wherever they are posted.
 * Twice what the picture came with is always enough, and a clip from Twitch comes with far less than that.
 */
export const bitrateOf = ({ width, height }: Size, rate: number, came: number) => Math.round(Math.max(6e6, Math.min(50e6, width * height * rate * 0.13, came * 2)))

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export const blurring = (): OffscreenCanvasRenderingContext2D => new OffscreenCanvas(BLUR.width, BLUR.height).getContext('2d')!
let shared: OffscreenCanvasRenderingContext2D | undefined

/**
 * Draws one picture. `wide` is the broadcast as it is. `tall` is how the show makes its own shorts: the middle of the
 * picture as wide as the scoreboard, on a blurred copy of itself. `zoom` puts the scoreboard on top and fills the rest
 * with the middle of the fight. `small` is where the blur is made. A picture from another site needs one of its own,
 * because a browser won't let a file be made from anything such a picture has touched.
 */
export function draw(ctx: Ctx, picture: CanvasImageSource, width: number, height: number, shape: Shape, title = '', small = (shared ??= blurring())): void {
  const { width: W, height: H } = ctx.canvas
  if (shape === 'wide') {
    ctx.drawImage(picture, 0, 0, W, H)
    return
  }
  const board = { x: BOARD.left * width, width: BOARD.width * width, height: BOARD.height * height }
  if (shape === 'zoom') {
    const strip = Math.round((board.height * W) / board.width)
    const [rest, below] = [H - strip, height - board.height]
    const cropped = (below * W) / rest
    ctx.drawImage(picture, (width - cropped) / 2, board.height, cropped, below, 0, strip, W, rest)
    ctx.drawImage(picture, board.x, 0, board.width, board.height, 0, 0, W, strip)
    if (title) write(ctx, title, H * 0.72)
    return
  }
  const cropped = (height * BLUR.width) / BLUR.height
  small.filter = 'blur(5px)'
  small.drawImage(picture, (width - cropped) / 2, 0, cropped, height, -6, -6, BLUR.width + 12, BLUR.height + 12)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(small.canvas, 0, 0, W, H)
  ctx.fillStyle = 'rgb(0 0 0 / 0.35)'
  ctx.fillRect(0, 0, W, H)
  const tall = Math.round((height * W) / board.width)
  const top = Math.round(H * 0.23)
  ctx.drawImage(picture, board.x, 0, board.width, height, 0, top, W, tall)
  if (title) write(ctx, title, top - (90 * W) / 1080)
}

/** A line of big print with a dark edge, small enough to fit. */
function write(ctx: Ctx, text: string, middle: number): void {
  const unit = ctx.canvas.width / 1080
  const room = 980 * unit
  let size = 110 * unit
  do ctx.font = `700 ${size}px 'Barlow Condensed', sans-serif`
  while (ctx.measureText(text).width > room && (size -= 4 * unit) > 40 * unit)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = size / 6
  ctx.strokeStyle = '#000'
  ctx.strokeText(text, ctx.canvas.width / 2, middle, room)
  ctx.fillStyle = '#fff'
  ctx.fillText(text, ctx.canvas.width / 2, middle, room)
}
