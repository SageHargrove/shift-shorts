/**
 * Reads the game clock off the screen, for a player this page can't look into. The browser asks first. Only the spot with
 * the clock is looked at, nothing is kept, and it ends as soon as the clock is read.
 */
import { clearest, FACES, SCREEN, seeClock } from './clock.ts'
import { around, shrink, type Plane, type Spot } from './corner.ts'

export interface Watching {
  /** Seconds on the clock in the picture inside this player, or null when it isn't up. */
  clock(player: Element): number | null
  /** Set when someone stops it from the browser's own button. */
  over: boolean
  stop(): void
}

/** Browsers that can share the tab they're in. The others only offer whole windows. */
export const canWatch = 'CropTarget' in globalThis

/** How far off the clock can be, in pixels of the show's picture. A small player only says where it is to a pixel or two. */
const NEARBY = [0, -3, 3]
const ROOM = 8
/** On a small screen the digits are only a few pixels high. A wrong reading gives itself away: the next ones don't agree. */
const GOOD_ENOUGH = 0.55

/** Has to be called right from a click. Fails when the browser is told no. */
export async function watchTab(): Promise<Watching> {
  // The two extra words put this tab first in what the browser offers.
  const asked: DisplayMediaStreamOptions & Record<string, unknown> = { video: true, audio: false, preferCurrentTab: true, selfBrowserSurface: 'include' }
  const stream = await navigator.mediaDevices.getDisplayMedia(asked)
  const video = Object.assign(document.createElement('video'), { muted: true, srcObject: stream })
  await video.play()
  const ctx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!
  const watching: Watching = {
    over: false,
    clock(player) {
      // The show's picture is as big as fits in the player, and in the middle of it.
      const size = video.videoWidth / innerWidth
      const box = player.getBoundingClientRect()
      const fits = Math.min(box.width / SCREEN.width, box.height / SCREEN.height) * size
      const left = (box.left + box.width / 2) * size - (SCREEN.width / 2) * fits
      const top = (box.top + box.height / 2) * size - (SCREEN.height / 2) * fits
      const seen = FACES.map((face) => {
        const k = fits * face.size
        return look({ ...face.spot, x: face.spot.x + left / k, y: face.spot.y + top / k }, { x: k, y: k })
      })
      return clearest(seen)?.seconds ?? null
    },
    stop: () => stream.getTracks().forEach((t) => t.stop()),
  }
  /** The best reading in and around one spot. */
  function look(spot: Spot, scale: { x: number; y: number }) {
    const piece = around({ x: spot.x - ROOM, y: spot.y - ROOM, width: spot.width + 2 * ROOM, height: spot.height + 2 * ROOM }, scale, video.videoWidth, video.videoHeight)
    if (piece.width < 2 || piece.height < 2) return null

    Object.assign(ctx.canvas, { width: piece.width, height: piece.height })
    ctx.drawImage(video, piece.x, piece.y, piece.width, piece.height, 0, 0, piece.width, piece.height)
    const { data } = ctx.getImageData(0, 0, piece.width, piece.height)
    const bright = Uint8Array.from({ length: piece.width * piece.height }, (_, i) => 0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!)
    const plane: Plane = { data: bright, offset: 0, stride: piece.width, ...piece }
    return clearest(NEARBY.flatMap((x) => NEARBY.map((y) => seeClock(shrink(plane, { ...spot, x: spot.x + x, y: spot.y + y }, scale), GOOD_ENOUGH))))
  }
  stream.getVideoTracks()[0]!.onended = () => (watching.over = true)
  return watching
}
