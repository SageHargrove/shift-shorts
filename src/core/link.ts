/** Links that carry a whole cut: which video, which matches, where each game starts in the video, and the picked clips. */
import type { Range } from './clips.ts'
import type { Span } from './cut.ts'
import { sinceStart, type Game } from './game.ts'
import type { Names } from './story.ts'

/** Where a game is in a video. */
export interface Place {
  /** A YouTube id, or a "v" and the number of a broadcast on Twitch. Empty when all there is is a recording. */
  video: string
  /** Seconds into the video when the game clock reads 0:00. Can be before the video starts. */
  start: number
}

export interface Entry extends Place {
  match: number
  /** Left side of the broadcast first (the Hidden King's side), then the right. */
  names: Names
  /** The picks someone sent along, as seconds on the game clock. */
  clips?: Range[]
  /** The same game in the show's own broadcast, which clips can be cut from. */
  twitch?: Place
  /** Where it stays up for good, when `video` is a broadcast that Twitch deletes one day. Links use this one. */
  lasting?: Place
  /** What Twitch took the sound out of, as seconds in `video`. */
  muted?: Span[]
  /** `start` is only a guess that can be some seconds off. */
  about?: true
  /** The slot of the player whose screen it is. */
  eyes?: number
}

const TWITCH = /^v\d{6,12}$/
const VIDEO = /^[\w-]{11}$/

export const isTwitch = (video: string) => TWITCH.test(video)
const isVideo = (video: string) => isTwitch(video) || VIDEO.test(video)

/** Reads any way of writing the address of a YouTube video or a Twitch broadcast, or a bare id. */
export function videoId(text: string): string | null {
  const s = text.trim()
  if (isVideo(s)) return s
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`)
  } catch {
    return null
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '')
  const parts = url.pathname.split('/').filter(Boolean)
  let id: string | null | undefined
  if (host === 'youtu.be') id = parts[0]
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = url.searchParams.get('v') ?? (['live', 'embed', 'shorts', 'v'].includes(parts[0] ?? '') ? parts[1] : null)
  } else if (host === 'twitch.tv') {
    // twitch.tv/videos/123 and twitch.tv/somechannel/v/123
    const number = /(?:^videos|\/v(?:ideo)?)\/(\d+)$/.exec(parts.join('/'))?.[1]
    id = number && `v${number}`
  }
  return id && isVideo(id) ? id : null
}

/** "18:58" or "1:02:03" or "75", in seconds. */
export function parseClock(text: string): number | null {
  const m = /^\s*(?:(\d+):)?(?:(\d{1,3}):)?(\d{1,3})\s*$/.exec(text)
  if (!m) return null
  const [h, min] = m[2] === undefined ? ['0', m[1] ?? '0'] : [m[1] ?? '0', m[2]]
  const [a, b, c] = [Number(h), Number(min), Number(m[3])]
  if ((m[1] !== undefined && c > 59) || (m[2] !== undefined && b > 59)) return null
  return a * 3600 + b * 60 + c
}

/** Where the game starts in the video, from one look at the clock on screen. It shows whole seconds, so it's half a second late on average. */
export function startFrom(game: Pick<Game, 'pauses'>, video: number, onScreen: number): number {
  return Math.round((video - sinceStart(game, onScreen) - 0.5) * 10) / 10
}

/** 588-612.5_900-931 */
const writeRanges = (r: readonly Range[]) => r.map(([from, to]) => `${from}-${to}`).join('_')

function readRanges(text: string): Range[] {
  return text.split('_').flatMap((x): Range[] => {
    const m = /^(-?\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(x)
    return m && Number(m[2]) > Number(m[1]) ? [[Number(m[1]), Number(m[2])]] : []
  })
}

/** The part of the address after the #. Games in the same video share it. */
export function toLink(entries: Entry[], title = ''): string {
  const q = new URLSearchParams()
  if (title) q.append('t', title)
  for (const e of entries) {
    const fields = [e.match, e.start, e.video, ...e.names.map((n) => n.replaceAll('~', '-')), ...(e.clips?.length ? [writeRanges(e.clips)] : [])]
    q.append('g', fields.join('~'))
  }
  return `/watch?${q}`.replaceAll('%7E', '~')
}

export function fromLink(hash: string): { title: string; games: Entry[] } {
  const at = hash.indexOf('?')
  const q = new URLSearchParams(at < 0 ? '' : hash.slice(at + 1))
  const games = q.getAll('g').flatMap((text): Entry[] => {
    const [match, start, video, a, b, clips] = text.split('~')
    const entry = { match: Number(match), start: Number(start), video: video ?? '', names: [name(a, 0), name(b, 1)] as const }
    const ok = Number.isInteger(entry.match) && entry.match > 0 && Number.isFinite(entry.start) && isVideo(entry.video)
    const picked = readRanges(clips ?? '')
    return ok ? [{ ...entry, ...(picked.length && { clips: picked }) }] : []
  })
  return { title: (q.get('t') ?? '').trim().slice(0, 80), games }
}

export const SIDE_NAMES: Names = ['Hidden King', 'Archmother']
const name = (text: string | undefined, side: 0 | 1) => (text ?? '').trim().slice(0, 40) || SIDE_NAMES[side]
