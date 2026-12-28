/** Cuts pieces out of a recording into a new MP4, in the browser. The picture is encoded again so a clip can start on any frame. */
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
  VideoSampleSource,
  type InputAudioTrack,
  type InputVideoTrack,
} from 'mediabunny'
import type { Span } from '../core/cut.ts'
import { openFile } from './look.ts'
import { draw, sizeOf, type Shape } from './shape.ts'

export interface Wanted {
  /** Seconds in the recording, played one after another. */
  parts: Span[]
  shape: Shape
  /** Big print on tall clips. */
  title: string
}

/**
 * Makes one clip. It goes straight to `to`, or comes back whole when there's nowhere to put it yet. Stop it with the
 * signal. `onProgress` runs from 0 to 1.
 */
export async function save(file: File, wanted: Wanted, to: WritableStream | null, onProgress: (done: number) => void, signal: AbortSignal): Promise<Blob | null> {
  const target = to ? new StreamTarget(to, { chunked: true }) : new BufferTarget()
  const input = openFile(file)
  const picture = await input.getPrimaryVideoTrack()
  if (!picture) throw new Error('There is no picture in that file.')
  const sound = await input.getPrimaryAudioTrack()
  const output = new Output({ format: new Mp4OutputFormat(), target })
  try {
    const video = await copyPicture(picture, wanted, output, onProgress, signal)
    const audio = sound && (await copySound(sound, wanted.parts, output, signal))
    await output.start()
    await Promise.all([video(), audio?.()])
    signal.throwIfAborted()
    await output.finalize()
    return target instanceof BufferTarget ? new Blob([target.buffer!], { type: 'video/mp4' }) : null
  } catch (e) {
    await output.cancel().catch(() => {})
    throw e
  } finally {
    input.dispose()
  }
}

/** Adds the track, and gives back what fills it. */
async function copyPicture(track: InputVideoTrack, { parts, shape, title }: Wanted, output: Output, onProgress: (done: number) => void, signal: AbortSignal) {
  const [width, height] = [await track.getDisplayWidth(), await track.getDisplayHeight()]
  const size = sizeOf(shape, width, height)
  const rate = (await track.computePacketStats(120)).averagePacketRate
  // About 16 Mbps for 1080p at 60 frames a second: these get squeezed again wherever they are posted.
  const bitrate = Math.min(50e6, Math.max(6e6, size.width * size.height * rate * 0.13))
  const config = { codec: 'avc', quality: new Quality({ bitrate }), keyFrameInterval: 2 } as const
  if (!(await canEncodeVideo('avc', { ...size, quality: config.quality }))) throw new Error("This browser can't make MP4 files. Try Chrome or Edge.")

  const total = parts.reduce((sum, p) => sum + p.to - p.from, 0)
  const frames = new VideoSampleSink(track)
  const plain = shape === 'wide' && size.width === width && size.height === height
  const canvas = new OffscreenCanvas(size.width, size.height)
  const ctx = canvas.getContext('2d', { alpha: false })!
  const source = plain ? new VideoSampleSource(config) : new CanvasSource(canvas, config)
  output.addVideoTrack(source)

  return async () => {
    let before = 0
    for (const p of parts) {
      for await (const frame of frames.samples(p.from, p.to)) {
        try {
          signal.throwIfAborted()
          // The first frame can begin a little before the clip does.
          const at = before + Math.max(0, frame.timestamp - p.from)
          const lasts = Math.max(1e-3, Math.min(frame.timestamp + frame.duration, p.to) - Math.max(frame.timestamp, p.from))
          if (source instanceof VideoSampleSource) {
            frame.setTimestamp(at)
            frame.setDuration(lasts)
            await source.add(frame)
          } else {
            draw(ctx, frame.toCanvasImageSource(), width, height, shape, title)
            await source.add(at, lasts)
          }
          onProgress(Math.min(1, at / total))
        } finally {
          frame.close()
        }
      }
      before += p.to - p.from
    }
    source.close()
  }
}

/** Sound that already fits in an MP4 is copied as it is. Anything else is turned into one that does. */
async function copySound(track: InputAudioTrack, parts: Span[], output: Output, signal: AbortSignal) {
  const codec = await track.getCodec()
  const config = await track.getDecoderConfig()
  if ((codec === 'aac' || codec === 'opus' || codec === 'mp3') && config) {
    const source = new EncodedAudioPacketSource(codec)
    output.addAudioTrack(source)
    const packets = new EncodedPacketSink(track)
    return async () => {
      // Packets are about 20 ms long and are laid end to end. Each part starts on the packet that keeps it in time.
      let written = 0
      let before = 0
      let first = true
      for (const p of parts) {
        const from = p.from + Math.max(0, written - before)
        written = Math.max(written, before)
        for await (const packet of packets.packets((await packets.getPacket(from)) ?? undefined)) {
          signal.throwIfAborted()
          if (packet.timestamp >= p.to) break
          if (packet.timestamp + packet.duration / 2 < from) continue
          await source.add(packet.clone({ timestamp: written }), first ? { decoderConfig: config } : undefined)
          first = false
          written += packet.duration
        }
        before += p.to - p.from
      }
      source.close()
    }
  }
  if (!(await track.canDecode())) return null
  const to = (await canEncodeAudio('aac')) ? 'aac' : 'opus'
  const source = new AudioSampleSource({ codec: to, quality: new Quality({ bitrate: 192e3 }) })
  output.addAudioTrack(source)
  const samples = new AudioSampleSink(track)
  return async () => {
    let before = 0
    for (const p of parts) {
      for await (const sample of samples.samples(p.from, p.to)) {
        try {
          signal.throwIfAborted()
          sample.setTimestamp(before + Math.max(0, sample.timestamp - p.from))
          await source.add(sample)
        } finally {
          sample.close()
        }
      }
      before += p.to - p.from
    }
    source.close()
  }
}
