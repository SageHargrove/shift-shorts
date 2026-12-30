/** Turns picks into files: what to cut, what to call it, and where it goes. */
import type { Clip } from '../core/clips.ts'
import type { Span } from '../core/cut.ts'
import { sinceStart, type Game } from '../core/game.ts'
import { stops, stretches } from '../core/playback.ts'
import { clock } from '../core/story.ts'
import { saving } from '../later.ts'
import type { Piece } from '../tape/save.ts'
import type { Shape } from '../tape/shape.ts'
import type { Part } from '../twitch/clip.ts'

/** The picks of one game. */
export interface Picks {
  /** Which game of the match, counting from 1. */
  number: number
  game: Game
  /** The second in the video where its clock starts. */
  start: number
  clips: Clip[]
  name: (c: Clip) => string
}

export interface Job {
  file: string
  parts: Part[]
  title: string
}

/** Letters, numbers and a few signs, so the name works on any computer. */
const clean = (s: string) =>
  s
    .replace(/(\d):(\d)/g, '$1m$2')
    .replace(/[^\p{L}\p{N} ._-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()

const ofGame = (p: Picks, list: Span[]): Part[] => list.map((s) => ({ ...s, secondOf: (clock) => p.start + sinceStart(p.game, clock) }))

export const oneEach = (title: string, picks: Picks[], print: boolean): Job[] =>
  picks.flatMap((p) =>
    p.clips.map((c) => ({
      file: `${clean(`${title} game ${p.number} ${clock(c.from).padStart(5, '0')} ${p.name(c)}`)}.mp4`,
      parts: ofGame(p, stretches(p.game, c, p.start)),
      title: print ? p.name(c) : '',
    })),
  )

/** All of it in one file, the way it plays on the page. */
export const allInOne = (title: string, picks: Picks[]): Job => ({
  file: `${clean(`${title}${picks.length === 1 ? ` game ${picks[0]!.number}` : ''} fights`)}.mp4`,
  parts: picks.flatMap((p) => ofGame(p, stops(p.game, p.clips, p.start))),
  title: '',
})

/** The part of the browser's file system calls used here. Firefox and Safari don't have them and get downloads instead. */
export interface Folder {
  name: string
  getFileHandle(name: string, o: { create: boolean }): Promise<{ createWritable(): Promise<WritableStream> }>
  removeEntry(name: string): Promise<void>
}
declare global {
  interface Window {
    showDirectoryPicker?: (o: { id: string; mode: 'readwrite' }) => Promise<Folder>
  }
}

/** Asks where the clips should go. Undefined when the question was closed, null when this browser can't ask. */
export async function askFolder(): Promise<Folder | null | undefined> {
  if (!window.showDirectoryPicker) return null
  return window.showDirectoryPicker({ id: 'clips', mode: 'readwrite' }).catch(() => undefined)
}

/** Saves them one after another. `pieces` gives the files a job is cut from. */
export async function saveAll(jobs: Job[], pieces: (job: number) => Piece[] | Promise<Piece[]>, shape: Shape, folder: Folder | null, onProgress: (at: number, done: number) => void, signal: AbortSignal): Promise<void> {
  const { save } = await saving()
  await document.fonts.load("700 100px 'Barlow Condensed'")
  for (const [i, { file, title }] of jobs.entries()) {
    const parts = await pieces(i)
    onProgress(i, 0)
    const to = folder && (await (await folder.getFileHandle(file, { create: true })).createWritable())
    try {
      const made = await save({ parts, shape, title }, to, (done) => onProgress(i, done), signal)
      if (made) download(made, file)
    } catch (e) {
      // Half a clip is worse than none.
      await folder?.removeEntry(file).catch(() => {})
      throw e
    }
  }
}

function download(blob: Blob, name: string) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}
