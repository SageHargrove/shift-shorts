/** Cuts pieces out of recordings into a new MP4, in the browser. The picture is encoded again so a clip can start on any frame. */
import {
  AudioSampleSink,
  AudioSampleSource,
  BufferTarget,
  CanvasSource,
  canEncodeAudio,
  canEncodeVideo,
  EncodedAudioPacketSource,
  EncodedPacketSink,
  Mp4OutputFormat,
  Output,
  Quality,
  StreamTarget,
  VideoSampleSink,
  AudioSample,
  type InputAudioTrack,
  type InputVideoTrack,
} from 'mediabunny'
import { openFile } from './look.ts'
import { bitrateOf, draw, sizeOf, type Shape } from './shape.ts'

/** A stretch of a file, in seconds. */
export interface Piece {
  file: Blob
  from: number
  to: number
  /** 1 is as loud as it was. */
  loud: number
}

export interface Wanted {
  /** Played one after another. */
  parts: Piece[]
  shape: Shape
  /** Big print on tall clips. */
  title: string
}

/**
 * Makes one clip. It goes straight to `to`, or comes back whole when there's nowhere to put it yet. Stop it with the
 * signal. `onProgress` runs from 0 to 1.
 */
export async function save(wanted: Wanted, to: WritableStream | null, onProgress: (done: number) => void, signal: AbortSignal): Promise<Blob | null> {
  const target = to ? new StreamTarget(to, { chunked: true }) : new BufferTarget()
  const inputs = new Map([...new Set(wanted.parts.map((p) => p.file))].map((file) => [file, openFile(file)]))
  const output = new Output({ format: new Mp4OutputFormat(), target })
  try {
    const pictures: Stretch<InputVideoTrack>[] = []
    const sounds: Sound[] = []
    let at = 0
    for (const { file, from, to, loud } of wanted.parts) {
      const input = inputs.get(file)!
      const [picture, sound] = [await input.getPrimaryVideoTrack(), await input.getPrimaryAudioTrack()]
      if (!picture) throw new Error('There is no picture in that file.')
      pictures.push({ track: picture, from, to, at })
      if (sound) sounds.push({ track: sound, from, to, at, loud })
      at += to - from
    }
    const video = await copyPicture(pictures, wanted, output, onProgress, signal)
    const audio = sounds.length ? await copySound(sounds, output, signal) : null
    await output.start()
    await Promise.all([video(), audio?.()])
    signal.throwIfAborted()
    await output.finalize()
    return target instanceof BufferTarget ? new Blob([target.buffer!], { type: 'video/mp4' }) : null
  } catch (e) {
    await output.cancel().catch(() => {})
    throw e
  } finally {
    inputs.forEach((input) => input.dispose())
  }
}

/** A piece, and the second it goes to in the new file. */
interface Stretch<T> {
  track: T
  from: number
  to: number
  at: number
}
interface Sound extends Stretch<InputAudioTrack> {
  loud: number
}

/** Adds the track, and gives back what fills it. */
async function copyPicture(parts: Stretch<InputVideoTrack>[], { shape, title }: Wanted, output: Output, onProgress: (done: number) => void, signal: AbortSignal) {
  const { track } = parts[0]!
  const [width, height] = [await track.getDisplayWidth(), await track.getDisplayHeight()]
  const size = sizeOf(shape, width, height)
  const { averagePacketRate: rate, averageBitrate: came } = await track.computePacketStats(600)
  const quality = new Quality({ bitrate: bitrateOf(size, rate, came) })
  if (!(await canEncodeVideo('avc', { ...size, quality }))) throw new Error("This browser can't make MP4 files. Try Chrome or Edge.")

  // Even a wide clip goes through a canvas. Handing the encoder the decoder's own frames took twice as long.
  const canvas = new OffscreenCanvas(size.width, size.height)
  const ctx = canvas.getContext('2d', { alpha: false })!
  const source = new CanvasSource(canvas, { codec: 'avc', quality, keyFrameInterval: 2 })
  output.addVideoTrack(source)

  const total = parts.reduce((sum, p) => sum + p.to - p.from, 0)
  return async () => {
    for (const p of parts) {
      for await (const frame of new VideoSampleSink(p.track).samples(p.from, p.to)) {
        try {
          signal.throwIfAborted()
          // The first frame can begin a little before the clip does, and the last one can end after it.
          const at = p.at + Math.max(0, frame.timestamp - p.from)
          const lasts = Math.min(frame.timestamp + frame.duration, p.to) - Math.max(frame.timestamp, p.from)
          draw(ctx, frame.toCanvasImageSource(), width, height, shape, title)
          await source.add(at, Math.max(1e-3, lasts))
          onProgress(Math.min(1, at / total))
        } finally {
          frame.close()
        }
      }
    }
    source.close()
  }
}

/** Sound that already fits in an MP4 is copied as it is. Anything else, and any that gets louder, is turned into one that does. */
async function copySound(parts: Sound[], output: Output, signal: AbortSignal) {
  const { track } = parts[0]!
  const codec = await track.getCodec()
  const config = await track.getDecoderConfig()
  if ((codec === 'aac' || codec === 'opus' || codec === 'mp3') && config && parts.every((p) => p.loud === 1)) {
    const source = new EncodedAudioPacketSource(codec)
    output.addAudioTrack(source)
    return async () => {
      // Packets are about 20 ms long and are laid end to end. Each part starts on the packet that keeps it in time.
      let written = 0
      let first = true
      for (const p of parts) {
        const packets = new EncodedPacketSink(p.track)
        const from = p.from + Math.max(0, written - p.at)
        written = Math.max(written, p.at)
        for await (const packet of packets.packets((await packets.getPacket(from)) ?? undefined)) {
          signal.throwIfAborted()
          if (packet.timestamp >= p.to) break
          if (packet.timestamp + packet.duration / 2 < from) continue
          await source.add(packet.clone({ timestamp: written }), first ? { decoderConfig: config } : undefined)
          first = false
          written += packet.duration
        }
      }
      source.close()
    }
  }
  if (!(await track.canDecode())) return null
  const to = (await canEncodeAudio('aac')) ? 'aac' : 'opus'
  const source = new AudioSampleSource({ codec: to, quality: new Quality({ bitrate: 192e3 }) })
  output.addAudioTrack(source)
  return async () => {
    for (const p of parts) {
      for await (const sample of new AudioSampleSink(p.track).samples(p.from, p.to)) {
        try {
          signal.throwIfAborted()
          const part = louder(sample, p)
          if (part) await source.add(part)
          part?.close()
        } finally {
          sample.close()
        }
      }
    }
    source.close()
  }
}

/** The bit of a sample that belongs to a stretch, as loud as it should be, at its place in the new file. */
function louder(sample: AudioSample, { from, to, at, loud }: Sound): AudioSample | null {
  const { sampleRate, numberOfFrames, numberOfChannels, timestamp } = sample
  const first = Math.max(0, Math.round((from - timestamp) * sampleRate))
  const count = Math.min(numberOfFrames, Math.round((to - timestamp) * sampleRate)) - first
  if (count <= 0) return null
  const data = new Float32Array(count * numberOfChannels)
  for (let c = 0; c < numberOfChannels; c++) {
    sample.copyTo(data.subarray(c * count, (c + 1) * count), { planeIndex: c, format: 'f32-planar', frameOffset: first, frameCount: count })
  }
  if (loud !== 1) data.forEach((x, i) => (data[i] = Math.max(-1, Math.min(1, x * loud))))
  return new AudioSample({ data, format: 'f32-planar', numberOfChannels, sampleRate, timestamp: at + Math.max(0, timestamp + first / sampleRate - from) })
}
