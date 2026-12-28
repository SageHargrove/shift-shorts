/** Cuts clips out of a broadcast. Twitch makes them, this fetches them, and `save` trims them to the frame. */
import type { Span } from '../core/cut.ts'
import type { Piece } from '../tape/save.ts'
import { ask, TwitchSaid, type Account } from './account.ts'

/** What Twitch allows, in seconds. */
const SHORTEST = 5
const LONGEST = 60
/** Taken along on both sides, since a clip doesn't always start on the second you ask for. */
const SPARE = 2

export interface Order {
  /** The second of the broadcast where the clip ends. Twitch only takes whole ones. */
  end: number
  length: number
  /** The part of the clip that's wanted. */
  from: number
  to: number
}

/** The clips to ask for to get one stretch of a broadcast. A long stretch takes several. */
export function ordersFor({ from, to }: Span): Order[] {
  const count = Math.ceil((to - from) / (LONGEST - 2 * SPARE - 1))
  const step = (to - from) / count
  return Array.from({ length: count }, (_, i): Order => {
    const [first, last] = [from + i * step, from + (i + 1) * step]
    const end = Math.max(SHORTEST, Math.ceil(last + SPARE))
    const length = Math.min(end, Math.max(SHORTEST, Math.ceil((end - first + SPARE) * 10) / 10))
    return { end, length, from: first - (end - length), to: last - (end - length) }
  })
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

async function make(account: Account, channel: string, video: string, o: Order, title: string): Promise<string> {
  const q = { editor_id: account.id, broadcaster_id: channel, vod_id: video.slice(1), vod_offset: String(o.end), duration: o.length.toFixed(1) }
  const send = (title: string) => ask<{ id: string }>(account, 'videos/clips', { ...q, title }, 'POST')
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
 * Gives back what cuts stretches out of a broadcast. Twitch is asked for everything in `jobs` right away, a few at a
 * time, because it's Twitch that takes the time. Files are only fetched when it's their turn.
 */
export function cutFrom(account: Account, channel: string, video: string, jobs: { parts: Span[]; file: string }[], signal: AbortSignal): (job: number) => Promise<Piece[]> {
  const asked = jobs.map((j) => j.parts.flatMap(ordersFor).map((order) => ({ order, name: j.file.replace(/\.mp4$/, ''), id: Promise.withResolvers<string>() })))
  const queue = asked.flat()
  queue.forEach((q) => q.id.promise.catch(() => {}))
  const work = async () => {
    for (let q = queue.shift(); q; q = queue.shift()) {
      if (signal.aborted) return q.id.reject(signal.reason)
      await make(account, channel, video, q.order, q.name).then(q.id.resolve, q.id.reject)
    }
  }
  for (let i = 0; i < 3; i++) void work()
  return (job) =>
    Promise.all(asked[job]!.map(async ({ order, id }): Promise<Piece> => ({ file: await fetchClip(account, channel, await id.promise, signal), from: order.from, to: order.to })))
}
