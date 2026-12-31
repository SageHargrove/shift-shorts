/** Cuts clips out of a broadcast. Twitch makes them, this fetches them, and `save` trims them to the frame. */
import type { Voiced } from '../core/playback.ts'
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
export interface Part extends Voiced {
  secondOf(clock: number): number
}

export interface Order {
  /** The second of the broadcast where the clip ends. Twitch only takes whole ones. */
  end: number
  length: number
  /** The parts of the clip that are wanted, in seconds from its start. */
  wanted: Voiced[]
}

/** The most that can be wanted from one clip. */
const ROOM = LONGEST - BEFORE - AFTER - 1

/** The clips to ask for to get these stretches of a broadcast that is `length` long. Close ones share a clip, and a long one takes several. */
export function ordersFor(parts: readonly Voiced[], length = Infinity): Order[] {
  const short = parts.flatMap(({ from, to, loud }) => {
    const count = Math.ceil((to - from) / ROOM)
    const step = (to - from) / count
    return Array.from({ length: count }, (_, i) => ({ from: from + i * step, to: from + (i + 1) * step, loud }))
  })
  const groups: Voiced[][] = []
  for (const s of short) {
    const group = groups.at(-1)
    if (group && s.from >= group[0]!.from && s.to - group[0]!.from <= ROOM + 1e-6) group.push(s)
    else groups.push([s])
  }
  return groups.map((group) => {
    const [first, last] = [group[0]!.from, group.at(-1)!.to]
    const end = Math.max(SHORTEST, Math.min(Math.floor(length), Math.ceil(last + AFTER)))
    const long = Math.min(end, Math.max(SHORTEST, Math.ceil((end - first + BEFORE) * 10) / 10))
    return { end, length: long, wanted: group.map((s) => ({ from: s.from - (end - long), to: s.to - (end - long), loud: s.loud })) }
  })
}

/**
 * What to keep of a clip that should begin at the second `asked` of the broadcast. The clock in it says where it really
 * does. Without one, `spare` seconds more are kept at the end.
 */
async function pieces(file: Blob, asked: number, wanted: Voiced[], secondOf: Part['secondOf'], spare = 0): Promise<Piece[]> {
  const where = (ticks: Parameters<typeof beginsAt>[0]) => {
    const real = beginsAt(ticks, secondOf)
    // Anything else is a replay, or another game's clock.
    return real !== null && asked - real > -BEFORE - 1 && asked - real < AFTER + 3 ? asked - real : null
  }
  const { clocksIn } = await looking()
  const late = where(await clocksIn(file, (ticks) => where(ticks) !== null).catch(() => []))
  return wanted.map(({ from, to, loud }, i, all) =>
    late === null ? { file, from, to: to + (i === all.length - 1 ? spare : 0), loud } : { file, from: Math.max(0, from + late), to: to + late, loud },
  )
}

/** The stretches of one game after the other. Each game has its own clock. */
function byGame(parts: Part[]): Part[][] {
  const out: Part[][] = []
  for (const p of parts) {
    if (out.at(-1)?.[0]!.secondOf === p.secondOf) out.at(-1)!.push(p)
    else out.push([p])
  }
  return out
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
  if (e instanceof TwitchSaid && e.status === 403) return 'Only the channel and its editors can save from Twitch. You can still save from a recording.'
  if (e instanceof TwitchSaid && e.status === 404) return "That broadcast isn't on Twitch anymore. You can still save from a recording."
  return (e as Error).message
}

/**
 * Gives back what cuts stretches out of a broadcast. Twitch is asked for everything in `jobs` right away, because it's
 * Twitch that takes the time. One after another, since it refuses two at once. Files are only fetched when it's their turn.
 */
export function cutFrom(account: Account, channel: string, video: string, length: number, jobs: { parts: Part[]; name: string }[], signal: AbortSignal): (job: number) => Promise<Piece[]> {
  const asked = jobs.map((j) =>
    byGame(j.parts).flatMap((parts) =>
      ordersFor(parts, length).map((order, i, all) => ({ order, secondOf: parts[0]!.secondOf, isLast: i === all.length - 1, name: j.name, id: Promise.withResolvers<string>() })),
    ),
  )
  const queue = asked.flat()
  queue.forEach((q) => q.id.promise.catch(() => {}))
  const work = async () => {
    for (const q of queue) {
      if (signal.aborted) return q.id.reject(signal.reason)
      await make(account, channel, video, q.order, q.name, signal).then(q.id.resolve, q.id.reject)
    }
  }
  void work()
  return async (job) => {
    const all = asked[job]!.map(async ({ order, secondOf, isLast, id }) =>
      // More is better than a fight without its end.
      pieces(await fetchClip(account, channel, await id.promise, signal), order.end - order.length, order.wanted, secondOf, isLast ? AFTER : 0),
    )
    return (await Promise.all(all)).flat()
  }
}
