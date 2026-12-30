/** Cuts clips out of a broadcast. Twitch makes them, this fetches them, and `save` trims them to the frame. */
import type { Span } from '../core/cut.ts'
import { looking } from '../later.ts'
import { beginsAt } from '../tape/begins.ts'
import type { Piece } from '../tape/save.ts'
import { ask, TwitchSaid, type Account } from './account.ts'

/** What Twitch allows, in seconds. */
const SHORTEST = 5
const LONGEST = 60
/** Taken along on both sides. Twitch starts a clip up to four seconds before the spot it's asked for, so there's more at the end. */
const BEFORE = 1
const AFTER = 5

/** A stretch of a broadcast. `secondOf` says where in the broadcast the game clock changes to a second. */
export interface Part extends Span {
  secondOf(clock: number): number
}

export interface Order {
  /** The second of the broadcast where the clip ends. Twitch only takes whole ones. */
  end: number
  length: number
  /** The part of the clip that's wanted. */
  from: number
  to: number
}

/** The clips to ask for to get one stretch of a broadcast that is `length` long. A long stretch takes several. */
export function ordersFor({ from, to }: Span, length = Infinity): Order[] {
  const count = Math.ceil((to - from) / (LONGEST - BEFORE - AFTER - 1))
  const step = (to - from) / count
  return Array.from({ length: count }, (_, i): Order => {
    const [first, last] = [from + i * step, from + (i + 1) * step]
    const end = Math.max(SHORTEST, Math.min(Math.floor(length), Math.ceil(last + AFTER)))
    const long = Math.min(end, Math.max(SHORTEST, Math.ceil((end - first + BEFORE) * 10) / 10))
    return { end, length: long, from: first - (end - long), to: last - (end - long) }
  })
}

/** What to keep of a clip once it's here. Without a clock in it, more is better than a fight without its end. */
async function piece(file: Blob, order: Order, secondOf: Part['secondOf'], isLast: boolean): Promise<Piece> {
  const asked = order.end - order.length
  const where = (ticks: Parameters<typeof beginsAt>[0]) => {
    const real = beginsAt(ticks, secondOf)
    // Anything else is a replay, or another game's clock.
    return real !== null && asked - real > -BEFORE - 1 && asked - real < AFTER + 3 ? asked - real : null
  }
  const { clocksIn } = await looking()
  const late = where(await clocksIn(file, (ticks) => where(ticks) !== null).catch(() => []))
  if (late === null) return { file, from: order.from, to: order.to + (isLast ? AFTER : 0) }
  return { file, from: Math.max(0, order.from + late), to: order.to + late }
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(signal.reason as Error)
    })
  })

/** Twitch checks titles for words a channel doesn't want, and "3 kills" can be one of them. */
const refusedTitle = (e: unknown) => e instanceof TwitchSaid && e.status === 400 && /title/i.test(e.message)

/** How long to wait each time Twitch says it's too busy or was asked too often, in milliseconds. */
const PAUSES = [2000, 3000, 5000, 8000, 12000, 15000, 15000]

async function patiently<T>(send: () => Promise<T>, signal: AbortSignal): Promise<T> {
  for (const pause of PAUSES) {
    try {
      return await send()
    } catch (e) {
      if (!(e instanceof TwitchSaid && (e.status === 429 || e.status >= 500))) throw e
      await wait(pause, signal)
    }
  }
  return send()
}

async function make(account: Account, channel: string, video: string, o: Order, title: string, signal: AbortSignal): Promise<string> {
  const q = { editor_id: account.id, broadcaster_id: channel, vod_id: video.slice(1), vod_offset: String(o.end), duration: o.length.toFixed(1) }
  const send = (title: string) => patiently(() => ask<{ id: string }>(account, 'videos/clips', { ...q, title }, 'POST'), signal)
  const [made] = await send(title.slice(0, 100)).catch((e) => {
    if (refusedTitle(e)) return send('Clip')
    throw e
  })
  if (!made) throw new Error("Twitch didn't make that clip. Try again.")
  return made.id
}

/** Waits for a clip to be finished, which takes some seconds, and fetches it. */
async function fetchClip(account: Account, channel: string, id: string, signal: AbortSignal): Promise<Blob> {
  for (let tries = 0; tries < 45; tries++) {
    const [clip] = await ask<{ landscape_download_url: string | null }>(account, 'clips/downloads', { editor_id: account.id, broadcaster_id: channel, clip_id: id })
    if (clip?.landscape_download_url) {
      const r = await fetch(clip.landscape_download_url, { signal }).catch((e) => {
        if (signal.aborted) throw e
        throw new Error("Twitch made the clip, but this page couldn't fetch it. You can download it from the channel's clips page.")
      })
      if (r.ok) return r.blob()
    }
    await wait(2000, signal)
  }
  throw new Error("Twitch didn't finish that clip. Try again.")
}

export function whyNoClip(e: unknown): string {
  if (e instanceof TwitchSaid && e.status === 403) return 'Only the channel and its editors can make clips there. Open the recording instead.'
  if (e instanceof TwitchSaid && e.status === 404) return 'That broadcast is gone from Twitch.'
  return (e as Error).message
}

/**
 * Gives back what cuts stretches out of a broadcast. Twitch is asked for everything in `jobs` right away, because it's
 * Twitch that takes the time. One after another, since it refuses two at once. Files are only fetched when it's their turn.
 */
export function cutFrom(account: Account, channel: string, video: string, length: number, jobs: { parts: Part[]; file: string }[], signal: AbortSignal): (job: number) => Promise<Piece[]> {
  const asked = jobs.map((j) => j.parts.flatMap((part) => ordersFor(part, length).map((order, i, all) => ({ order, part, isLast: i === all.length - 1, name: j.file.replace(/\.mp4$/, ''), id: Promise.withResolvers<string>() }))))
  const queue = asked.flat()
  queue.forEach((q) => q.id.promise.catch(() => {}))
  const work = async () => {
    for (const q of queue) {
      if (signal.aborted) return q.id.reject(signal.reason)
      await make(account, channel, video, q.order, q.name, signal).then(q.id.resolve, q.id.reject)
    }
  }
  void work()
  return (job) =>
    Promise.all(asked[job]!.map(async ({ order, part, isLast, id }) => piece(await fetchClip(account, channel, await id.promise, signal), order, part.secondOf, isLast)))
}
