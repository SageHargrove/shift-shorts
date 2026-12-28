/** Goes through a recording and reads the clock and the match number every few seconds. */
import { BlobSource, EncodedPacketSink, Input, MATROSKA, MP4, MPEG_TS, QTFF, VideoSampleSink, WEBM } from 'mediabunny'
import { CLOCK, NUMBER, SCREEN, readClock, type Spot } from './clock.ts'
import type { Look } from './find.ts'

/** Seconds between two looks. Only whole pictures (keyframes) are used, so it can be a little more. */
const EVERY = 4

export const openFile = (file: File) => new Input({ formats: [MP4, MATROSKA, QTFF, WEBM, MPEG_TS], source: new BlobSource(file) })

export async function lookThrough(file: File, onProgress: (done: number) => void): Promise<{ looks: Look[]; length: number }> {
  const input = openFile(file)
  const track = await input.getPrimaryVideoTrack().catch(() => null)
  if (!track) throw new Error("That isn't a video this browser can open. MP4 and MKV work best.")
  if (!(await track.canDecode())) throw new Error("This browser can't read that video. Try Chrome or Edge.")
  const length = await input.computeDuration()
  const [width, height] = [await track.getDisplayWidth(), await track.getDisplayHeight()]

  const packets = new EncodedPacketSink(track)
  async function* spots() {
    let packet = await packets.getFirstKeyPacket({ metadataOnly: true })
    while (packet) {
      yield packet.timestamp
      const later = await packets.getKeyPacket(packet.timestamp + EVERY, { metadataOnly: true })
      packet = later && later.timestamp > packet.timestamp ? later : await packets.getNextKeyPacket(packet, { metadataOnly: true })
    }
  }

  // Both corners side by side on one small canvas, so each picture is read back once.
  const canvas = new OffscreenCanvas(CLOCK.width + NUMBER.width, CLOCK.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  const scale = { x: width / SCREEN.width, y: height / SCREEN.height }

  const looks: Look[] = []
  for await (const sample of new VideoSampleSink(track).samplesAtTimestamps(spots())) {
    if (!sample) continue
    const copy = (s: Spot, x: number) =>
      sample.draw(ctx, s.x * scale.x, s.y * scale.y, s.width * scale.x, s.height * scale.y, x, 0, s.width, s.height)
    copy(CLOCK, 0)
    copy(NUMBER, CLOCK.width)
    looks.push({ at: sample.timestamp, clock: readClock(bright(ctx, 0, CLOCK)), number: bright(ctx, CLOCK.width, NUMBER) })
    onProgress(Math.min(1, sample.timestamp / length))
    sample.close()
  }
  input.dispose()
  return { looks, length }
}

function bright(ctx: OffscreenCanvasRenderingContext2D, x: number, spot: Spot): Float32Array {
  const { data } = ctx.getImageData(x, 0, spot.width, spot.height)
  return Float32Array.from({ length: spot.width * spot.height }, (_, i) => 0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!)
}
