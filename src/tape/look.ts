/** Goes through a recording and reads the clock and the match number every few seconds. */
import { BlobSource, EncodedPacketSink, Input, MATROSKA, MP4, MPEG_TS, QTFF, VideoSampleSink, WEBM, type InputVideoTrack, type VideoSample } from 'mediabunny'
import { clearest, FACES, NUMBER, SCREEN, seeClock, type Reading } from './clock.ts'
import { around, shrink, type Spot } from './corner.ts'
import type { Look } from './find.ts'
import type { Tick } from './begins.ts'

/** Seconds between two looks. Only whole pictures (keyframes) are used, so it can be a little more. */
const EVERY = 4

/** Browsers leave HEVC, which OBS often records in, to the graphics card. */
const NEEDS_CARD = "Chrome can't open HEVC recordings with graphics acceleration off. Turn it on in Chrome's settings under System, or record in H.264."

export const openFile = (file: Blob) => new Input({ formats: [MP4, MATROSKA, QTFF, WEBM, MPEG_TS], source: new BlobSource(file) })

export async function lookThrough(file: File, onProgress: (done: number) => void): Promise<{ looks: Look[]; length: number }> {
  const input = openFile(file)
  const track = await input.getPrimaryVideoTrack().catch(() => null)
  if (!track) throw new Error("That isn't a video this browser can open. MP4 and MKV work best.")
  if (!(await track.canDecode())) throw new Error(track.codec === 'hevc' ? NEEDS_CARD : "This browser can't read that video. Try Chrome or Edge.")
  const length = await input.computeDuration()

  const packets = new EncodedPacketSink(track)
  async function* spots() {
    let packet = await packets.getFirstKeyPacket({ metadataOnly: true })
    while (packet) {
      yield packet.timestamp
      const later = await packets.getKeyPacket(packet.timestamp + EVERY, { metadataOnly: true })
      packet = later && later.timestamp > packet.timestamp ? later : await packets.getNextKeyPacket(packet, { metadataOnly: true })
    }
  }

  const looks: Look[] = []
  for await (const sample of new VideoSampleSink(track, await decoder(track)).samplesAtTimestamps(spots())) {
    if (!sample) continue
    looks.push({ at: sample.timestamp, clock: (await clockIn(sample))?.seconds ?? null, number: await corner(sample, NUMBER) })
    onProgress(Math.min(1, sample.timestamp / length))
    sample.close()
  }
  input.dispose()
  return { looks, length }
}

/** Seconds of a clip that are looked at, and between two looks. Never the same part of a second twice, to see when it changes. */
const ENOUGH = 9
const STEP = 0.29

/** What the clock says near the beginning of a short clip, or near its end when it isn't up there. */
export async function clocksIn(file: Blob, enough: (ticks: Tick[]) => boolean): Promise<Tick[]> {
  const input = openFile(file)
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track || !(await track.canDecode())) return []
    const length = await input.computeDuration()
    const sink = new VideoSampleSink(track, await decoder(track))
    for (const from of [0.1, Math.max(0.1, length - ENOUGH - 0.2)]) {
      const at = Array.from({ length: Math.floor(ENOUGH / STEP) }, (_, i) => from + i * STEP).filter((t) => t < length - 0.1)
      const ticks: Tick[] = []
      for await (const sample of sink.samplesAtTimestamps(at)) {
        if (!sample) continue
        const clock = await clockIn(sample)
        if (clock) ticks.push({ at: sample.timestamp, clock: clock.seconds })
        sample.close()
      }
      if (enough(ticks)) return ticks
    }
    return []
  } finally {
    input.dispose()
  }
}

/** The clock is somewhere else on a player's own screen than on the show's, so this tries both. */
async function clockIn(sample: VideoSample): Promise<Reading | null> {
  const seen = []
  for (const face of FACES) seen.push(seeClock(await corner(sample, face.spot, face.size)))
  return clearest(seen)
}

/** Pictures decoded by the processor are already in memory. Getting them back from a graphics card takes far longer. */
async function decoder(track: InputVideoTrack) {
  const config = await track.getDecoderConfig()
  const soft = { ...config!, hardwareAcceleration: 'prefer-software' } as const
  const { supported } = await VideoDecoder.isConfigSupported(soft)
  return supported ? { hardwareAcceleration: soft.hardwareAcceleration } : {}
}

/** Formats that start with a plain plane of brightness, a byte for each pixel. */
const PLAIN = /^(I420|I422|I444)A?$|^NV12$/

async function corner(sample: VideoSample, spot: Spot, size = 1): Promise<Float32Array> {
  const seen = sample.visibleRect
  const scale = { x: (seen.width / SCREEN.width) * size, y: (seen.height / SCREEN.height) * size }
  if (!PLAIN.test(sample.format ?? '')) return drawn(sample, spot, size)
  const piece = around(spot, scale, seen.width, seen.height)
  const rect = { ...piece, x: piece.x + seen.left, y: piece.y + seen.top }
  const data = new Uint8Array(sample.allocationSize({ rect }))
  const [bright] = await sample.copyTo(data, { rect })
  return shrink({ data, offset: bright!.offset, stride: bright!.stride, ...piece }, spot, scale)
}

let ctx: OffscreenCanvasRenderingContext2D | undefined

/** The slow way, for pictures in any other format. */
function drawn(sample: VideoSample, spot: Spot, size: number): Float32Array {
  ctx ??= new OffscreenCanvas(100, 40).getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  const scale = { x: (sample.displayWidth / SCREEN.width) * size, y: (sample.displayHeight / SCREEN.height) * size }
  sample.draw(ctx, spot.x * scale.x, spot.y * scale.y, spot.width * scale.x, spot.height * scale.y, 0, 0, spot.width, spot.height)
  const { data } = ctx.getImageData(0, 0, spot.width, spot.height)
  return Float32Array.from({ length: spot.width * spot.height }, (_, i) => 0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!)
}
