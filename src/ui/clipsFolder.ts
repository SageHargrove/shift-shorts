/** The folder clips are saved in. Picked the first time you save, and used from then on. */
import { useSyncExternalStore } from 'react'
import { forget, recall, remember } from '../tape/store.ts'

/** What browsers that know folders have on top of what TypeScript knows. Firefox and Safari don't, and get downloads instead. */
export interface Folder extends FileSystemDirectoryHandle {
  queryPermission(o: { mode: 'readwrite' }): Promise<PermissionState>
  requestPermission(o: { mode: 'readwrite' }): Promise<PermissionState>
}
declare global {
  interface Window {
    showDirectoryPicker?: (o: { id: string; mode: 'readwrite' }) => Promise<Folder>
  }
}

const KEPT = 'clips folder'
let now: Folder | null = null
const listeners = new Set<() => void>()
function set(next: Folder | null) {
  now = next
  listeners.forEach((f) => f())
}
// Looked up right away, so a press on Save doesn't have to wait for it.
void recall<Folder>(KEPT).then((f) => f && !now && set(f))

const listen = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
export const useClipsFolder = () => useSyncExternalStore(listen, () => now)

async function allow(folder: Folder): Promise<void> {
  const how = { mode: 'readwrite' } as const
  if ((await folder.queryPermission(how)) === 'granted') return
  if ((await folder.requestPermission(how).catch(() => 'denied')) !== 'granted') throw new Error("Your browser needs permission for that folder. Try again and allow it.")
}

/** Asks for a folder and keeps it. Null when nothing was picked. Has to be called right from a click. */
export async function pickFolder(): Promise<Folder | null> {
  try {
    const picked = await window.showDirectoryPicker!({ id: 'clips', mode: 'readwrite' })
    set(picked)
    await remember(KEPT, picked)
    return picked
  } catch {
    return null
  }
}

/** Where to save, without asking if that's known. Null means downloads. */
export async function folderToSave(): Promise<Folder | null> {
  if (!window.showDirectoryPicker) return null
  const folder = now ?? (await pickFolder())
  if (!folder) throw new Error('Pick a folder to save in.')
  await allow(folder)
  return folder
}

/** It was moved or deleted, so the next save asks again. */
export async function lostFolder(): Promise<void> {
  set(null)
  await forget(KEPT)
}

/** The clips in it, the newest first. Has to be called right from a click. */
export async function filesIn(folder: Folder): Promise<File[]> {
  await allow(folder)
  const files: File[] = []
  for await (const entry of (folder as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()) {
    if (entry.kind === 'file' && /\.mp4$/i.test(entry.name)) files.push(await (entry as FileSystemFileHandle).getFile())
  }
  return files.sort((a, b) => b.lastModified - a.lastModified)
}

/** Never writes over a clip that's already there: the second one gets a (2). */
export async function freeName(folder: FileSystemDirectoryHandle, file: string): Promise<string> {
  const [, name, end] = /^(.*?)(\.\w+)?$/.exec(file)!
  for (let n = 1; ; n++) {
    const next = n === 1 ? file : `${name} (${n})${end ?? ''}`
    const there = await folder.getFileHandle(next).then(
      () => true,
      (e: Error) => {
        if (e.name === 'NotFoundError') return false
        throw e
      },
    )
    if (!there) return next
  }
}
