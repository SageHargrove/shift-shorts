/**
 * The folder OBS records into, picked once. New recordings in it are found by themselves, so nobody has to open one. They
 * are read right here in the browser and never uploaded.
 */
import { useSyncExternalStore } from 'react'
import { looking } from '../later.ts'
import { findGames, startOf, type Found, type GetGame, type Unread } from './find.ts'
import { forget, recall, remember } from './store.ts'

/** What browsers that know folders have on top of what TypeScript knows. */
interface Dir extends FileSystemDirectoryHandle {
  queryPermission(o: { mode: 'read' }): Promise<PermissionState>
  requestPermission(o: { mode: 'read' }): Promise<PermissionState>
}

/** What was found in a file. */
interface Inside {
  /** In seconds. */
  length: number
  games: Found[]
  unread: Unread[]
}

export interface Recording extends Inside {
  file: File
  /** An address the page can play it from. */
  url: string
}

export type FolderState =
  | { state: 'none' }
  /** The browser asks again on a new visit, and only after a click. */
  | { state: 'asleep'; name: string }
  | { state: 'open'; name: string; recordings: Recording[]; looking: { name: string; done: number } | null; unreadable: { count: number; why: string } | null }

export const canConnect = 'showDirectoryPicker' in globalThis

const VIDEO = /\.(mp4|m4v|mov|mkv|webm|m?ts|m2ts)$/i
/** Older ones have been cut long ago. */
const DAYS = 45
const MOST = 40
/** How deep it looks into folders in the folder. */
const DEPTH = 2
/** A file that changed less than this long ago can still be growing, in milliseconds. */
const FRESH = 30_000
const EVERY = 10_000

const FOLDER = 'folder'
/** What was found in a file is kept under this. The 3 goes up when the reader gets better, so every file is looked at again. */
const nameOf = (f: File) => `in 3 ${f.name} ${f.size} ${f.lastModified}`

let now: FolderState = { state: 'none' }
let folder: Dir | null = null
let turn = 0
const listeners = new Set<() => void>()
function set(next: FolderState) {
  now = next
  listeners.forEach((f) => f())
}
export const folderNow = () => now
export const onFolder = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
export const useFolder = () => useSyncExternalStore(onFolder, folderNow)

/** Has to be called right from a click. */
export async function connect(getGame: GetGame): Promise<void> {
  const ask = window.showDirectoryPicker as unknown as (o: { id: string; mode: 'read' }) => Promise<Dir>
  const chosen = await ask({ id: 'recordings', mode: 'read' }).catch(() => null)
  if (!chosen) return
  await remember(FOLDER, chosen)
  start(chosen, getGame)
}

/** Opens the folder from last time. Only a click may make the browser ask. */
export async function wake(getGame: GetGame, clicked: boolean): Promise<void> {
  folder ??= await recall<Dir>(FOLDER)
  if (!folder || now.state === 'open') return
  const how = { mode: 'read' } as const
  const may = clicked ? await folder.requestPermission(how) : await folder.queryPermission(how)
  if (may === 'granted') start(folder, getGame)
  else set({ state: 'asleep', name: folder.name })
}

export async function disconnect(): Promise<void> {
  turn++
  if (now.state === 'open') now.recordings.forEach((r) => URL.revokeObjectURL(r.url))
  folder = null
  set({ state: 'none' })
  await forget(FOLDER)
}

function start(dir: Dir, getGame: GetGame) {
  folder = dir
  set({ state: 'open', name: dir.name, recordings: [], looking: null, unreadable: null })
  void watch(dir, getGame, ++turn)
}

async function videosIn(dir: Dir, depth = DEPTH): Promise<File[]> {
  const out: File[] = []
  for await (const entry of dir.values()) {
    if (entry.kind === 'directory') {
      if (depth > 1) out.push(...(await videosIn(entry as Dir, depth - 1).catch(() => [])))
    } else if (VIDEO.test(entry.name)) {
      const file = await entry.getFile().catch(() => null)
      if (file?.size) out.push(file)
    }
  }
  return out
}

/** Looks for new recordings every few seconds, the newest first, one file at a time. */
async function watch(dir: Dir, getGame: GetGame, mine: number): Promise<void> {
  const on = () => mine === turn && now.state === 'open'
  /** Files as they were the last time. One that's new or different can still be growing, whatever its date says. */
  let before: Set<string> | null = null
  /** Files that couldn't be read the way they are now. */
  const broken = new Set<string>()
  while (on()) {
    const all = (await videosIn(dir).catch(() => [])).filter((f) => f.lastModified > Date.now() - DAYS * 86_400_000)
    const files = all.sort((a, b) => b.lastModified - a.lastModified).slice(0, MOST)
    if (!on()) return
    keepOnly(new Set(files.map(nameOf)))
    for (const file of files) {
      const name = nameOf(file)
      const done = before ? before.has(name) : Date.now() - file.lastModified > FRESH
      if (!done || broken.has(name) || held(name)) continue
      const inside = await look(file, getGame, on).catch((e: Error) => e)
      if (!on() || now.state !== 'open') return
      if (!(inside instanceof Error)) add({ file, url: URL.createObjectURL(file), ...inside })
      else {
        broken.add(name)
        set({ ...now, unreadable: { count: broken.size, why: inside.message } })
      }
    }
    await askAgain(getGame, on)
    before = new Set(files.map(nameOf))
    await new Promise((r) => setTimeout(r, EVERY))
  }
}

const held = (name: string) => now.state === 'open' && now.recordings.some((r) => nameOf(r.file) === name)
function add(r: Recording) {
  if (now.state === 'open') set({ ...now, looking: null, recordings: [...now.recordings, r].sort((a, b) => b.file.lastModified - a.file.lastModified) })
}
function keepOnly(names: Set<string>) {
  if (now.state !== 'open') return
  const gone = now.recordings.filter((r) => !names.has(nameOf(r.file)))
  if (!gone.length) return
  gone.forEach((r) => {
    URL.revokeObjectURL(r.url)
    void forget(nameOf(r.file))
  })
  set({ ...now, recordings: now.recordings.filter((r) => !gone.includes(r)) })
}

/** The games in a file. It's only gone through once, and remembered. */
async function look(file: File, getGame: GetGame, on: () => boolean): Promise<Inside> {
  const known = await recall<Inside>(nameOf(file))
  if (known) return known
  const { lookThrough } = await looking()
  try {
    const { looks, length } = await lookThrough(file, (done) => {
      if (!on()) throw new Error('The folder was closed.')
      if (now.state === 'open' && !(now.looking && now.looking.name === file.name && done - now.looking.done < 0.01)) set({ ...now, looking: { name: file.name, done } })
    })
    const { found, unread } = await findGames(looks, getGame)
    const inside = { length, games: found, unread }
    await remember(nameOf(file), inside)
    return inside
  } finally {
    if (now.state === 'open') set({ ...now, looking: null })
  }
}

let asked = 0
/** A record can come out some minutes after the game, so this asks for the missing ones once a minute. */
async function askAgain(getGame: GetGame, on: () => boolean): Promise<void> {
  if (now.state !== 'open' || Date.now() - asked < 60_000) return
  asked = Date.now()
  for (const r of now.recordings) {
    for (const u of r.unread) {
      const record = u.guess ? await getGame(u.guess, true).catch(() => null) : null
      const start = record && startOf(record, u.looks, u.looks.at(-1)!.at)
      if (!on() || now.state !== 'open') return
      if (!record || start === null) continue
      const inside: Inside = { length: r.length, games: [...r.games, { match: record.id, start }].sort((a, b) => a.start - b.start), unread: r.unread.filter((x) => x !== u) }
      set({ ...now, recordings: now.recordings.map((x) => (x.url === r.url ? { ...x, ...inside } : x)) })
      await remember(nameOf(r.file), inside)
    }
  }
}
