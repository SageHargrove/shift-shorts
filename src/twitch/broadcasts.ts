/** A channel's past broadcasts, the one that's on right now included. */
import type { Span } from '../core/cut.ts'
import { ask, type Account } from './account.ts'

export interface Broadcast {
  /** "v" and its number, the way videos are written everywhere here. */
  video: string
  /** The number of the channel it's on. */
  channel: string
  name: string
  title: string
  /** When it started, in seconds since 1970. */
  began: number
  /** In seconds. Still growing when it's live. */
  length: number
  live: boolean
  /** Seconds of it that have no sound, because Twitch heard music in them. */
  muted: Span[]
  /** The address of a picture from it. Twitch makes one some time after the broadcast begins. */
  picture: string | null
}

interface Video {
  id: string
  stream_id: string | null
  user_id: string
  user_name: string
  title: string
  created_at: string
  duration: string
  thumbnail_url: string
  muted_segments: { offset: number; duration: number }[] | null
}

/** "3h8m33s" in seconds. */
export function readLength(text: string): number {
  const part = (unit: string) => Number(new RegExp(`(\\d+)${unit}`).exec(text)?.[1] ?? 0)
  return part('h') * 3600 + part('m') * 60 + part('s')
}

const broadcast = (v: Video, on?: string): Broadcast => ({
  video: `v${v.id}`,
  channel: v.user_id,
  name: v.user_name,
  title: v.title,
  began: Date.parse(v.created_at) / 1000,
  length: readLength(v.duration),
  live: !!on && v.stream_id === on,
  muted: (v.muted_segments ?? []).map((m) => ({ from: m.offset, to: m.offset + m.duration })),
  picture: v.thumbnail_url && !v.thumbnail_url.includes('404_processing') ? v.thumbnail_url.replace(/%?\{width\}/, '1280').replace(/%?\{height\}/, '720') : null,
})

/** The newest broadcasts of a channel. */
export async function broadcastsOf(account: Account, login: string): Promise<Broadcast[]> {
  const [user] = await ask<{ id: string }>(account, 'users', { login })
  if (!user) throw new Error(`There's no channel called ${login}.`)
  const [videos, [stream]] = await Promise.all([
    ask<Video>(account, 'videos', { user_id: user.id, type: 'archive', first: '20' }),
    ask<{ id: string }>(account, 'streams', { user_id: user.id }),
  ])
  return videos.map((v) => broadcast(v, stream?.id))
}

export async function broadcastAt(account: Account, video: string): Promise<Broadcast> {
  const [found] = await ask<Video>(account, 'videos', { id: video.slice(1) })
  if (!found) throw new Error("That broadcast isn't on Twitch anymore.")
  const [stream] = await ask<{ id: string }>(account, 'streams', { user_id: found.user_id })
  return broadcast(found, stream?.id)
}
