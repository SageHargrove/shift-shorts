/** Turns picks into files: what to cut, what to call it, and where it goes. */
import type { Clip } from '../core/clips.ts'
import { sinceStart, type Game } from '../core/game.ts'
import { stopsToSave, stretchesToSave, type Voiced } from '../core/playback.ts'
import { clock } from '../core/story.ts'
import { saving } from '../later.ts'
import type { Piece } from '../tape/save.ts'
import type { Shape } from '../tape/shape.ts'
import type { Part } from '../twitch/clip.ts'
import { freeName, type Folder } from './clipsFolder.ts'

/** The picks of one game. */
export interface Picks {
  /** Which game of the match, counting from 1. */
  number: number
  game: Game
  /** The second in the video where its clock starts. */
  start: number
  clips: Clip[]
  /** What to call a clip without a title of its own. */
  plain: (c: Clip) => string
  /** The file it's in. Every game of a match can be in one of its own. */
  file?: File
  /** An address the page can play that file from. */
  url?: string
}
export const titleOf = (p: Picks, c: Clip): string => c.title.trim() || p.plain(c)

export interface Job {
  file: string
  /** What it's called on Twitch, if it's made there. */
  name: string
  parts: (Part & { file?: File })[]
  title: string
}

/** Letters, numbers and a few signs, so the name works on any computer. */
const clean = (s: string) =>
  s
    .replace(/(\d):(\d)/g, '$1m$2')
    .replace(/[^\p{L}\p{N} ._-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()

function ofGame(p: Picks, list: Voiced[]): Job['parts'] {
  const secondOf = (clock: number) => p.start + sinceStart(p.game, clock)
  return list.map((s) => ({ ...s, secondOf, file: p.file }))
}

/** What the files of a match are called. Which game it is only matters when there are more. */
export interface Named {
  title: string
  /** How many games it has. */
  games: number
}
const ofMatch = ({ title, games }: Named, p: Picks) => (games > 1 ? `${title} game ${p.number}` : title)

export const oneEach = (match: Named, picks: Picks[], print: boolean): Job[] =>
  picks.flatMap((p) =>
    p.clips.map((c) => ({
      file: `${clean(`${ofMatch(match, p)} ${clock(c.from).padStart(5, '0')} ${titleOf(p, c)}`)}.mp4`,
      name: c.title.trim() || clean(`${ofMatch(match, p)} ${clock(c.from)} ${p.plain(c)}`),
      parts: ofGame(p, stretchesToSave(p.game, c, p.start)),
      title: print ? titleOf(p, c) : '',
    })),
  )

const allOf = (match: Named, picks: Picks[]) => `${picks.length === 1 ? ofMatch(match, picks[0]!) : match.title} fights`

/** All of it in one file, the way it plays on the page. */
export const allInOne = (match: Named, picks: Picks[]): Job => ({
  file: `${clean(allOf(match, picks))}.mp4`,
  name: clean(allOf(match, picks)),
  parts: picks.flatMap((p) => ofGame(p, stopsToSave(p.game, p.clips, p.start))),
  title: '',
})

/** Saves them one after another. `pieces` gives the files a job is cut from. */
export async function saveAll(jobs: Job[], pieces: (job: number) => Piece[] | Promise<Piece[]>, shape: Shape, folder: Folder | null, onProgress: (at: number, done: number) => void, signal: AbortSignal): Promise<void> {
  const { save } = await saving()
  await document.fonts.load("700 100px 'Barlow Condensed'")
  for (const [i, { file, title }] of jobs.entries()) {
    const parts = await pieces(i)
    onProgress(i, 0)
    const name = folder ? await freeName(folder, file) : file
    const to = folder && (await (await folder.getFileHandle(name, { create: true })).createWritable())
    try {
      const made = await save({ parts, shape, title }, to, (done) => onProgress(i, done), signal)
      if (made) download(made, name)
    } catch (e) {
      // Half a clip is worse than none.
      await folder?.removeEntry(name).catch(() => {})
      throw e
    }
  }
}

function download(blob: Blob, name: string) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}
