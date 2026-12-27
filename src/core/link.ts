/** Links that carry a whole cut: which video, which matches, and where each game starts in the video. */
import { sinceStart, type Game } from './game.ts'
import type { Names } from './story.ts'

export interface Entry {
  match: number
  /** The YouTube id of the video this game is in. */
  video: string
  /** Seconds into the video when the game clock reads 0:00. Can be before the video starts. */
  start: number
  /** Left side of the broadcast first (the Hidden King's side), then the right. */
  names: Names
}

const VIDEO = /^[\w-]{11}$/

/** Reads any way of writing a YouTube address, or a bare id. */
export function videoId(text: string): string | null {
  const s = text.trim()
  if (VIDEO.test(s)) return s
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
  }
  return id && VIDEO.test(id) ? id : null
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

/** Where the game starts in the video, from one look at the clock on screen. */
export function startFrom(game: Pick<Game, 'pauses'>, video: number, onScreen: number): number {
  return Math.round((video - sinceStart(game, onScreen)) * 10) / 10
}

/** The part of the address after the #. Games in the same video share it. */
export function toLink(entries: Entry[]): string {
  const q = new URLSearchParams()
  for (const e of entries) q.append('g', [e.match, e.start, e.video, ...e.names.map((n) => n.replaceAll('~', '-'))].join('~'))
  return `/watch?${q}`.replaceAll('%7E', '~')
}

export function fromLink(hash: string): Entry[] {
  const at = hash.indexOf('?')
  if (at < 0) return []
  return new URLSearchParams(hash.slice(at + 1)).getAll('g').flatMap((text) => {
    const [match, start, video, a, b] = text.split('~')
    const entry = { match: Number(match), start: Number(start), video: video ?? '', names: [name(a, 0), name(b, 1)] as const }
    const ok = Number.isInteger(entry.match) && entry.match > 0 && Number.isFinite(entry.start) && VIDEO.test(entry.video)
    return ok ? [entry] : []
  })
}

export const SIDE_NAMES: Names = ['Hidden King', 'Archmother']
const name = (text: string | undefined, side: 0 | 1) => (text ?? '').trim().slice(0, 40) || SIDE_NAMES[side]
