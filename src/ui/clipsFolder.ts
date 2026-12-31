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
    showOpenFilePicker?: (o: { startIn: Folder; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle[]>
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

const NOT_ALLOWED = "Your browser didn't get the OK to save there. Press Save again and allow it."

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
  const how = { mode: 'readwrite' } as const
  if ((await folder.queryPermission(how)) !== 'granted' && (await folder.requestPermission(how).catch(() => 'denied')) !== 'granted') throw new Error(NOT_ALLOWED)
  return folder
}

/** It was moved or deleted, so the next save asks again. */
export async function lostFolder(): Promise<void> {
  set(null)
  await forget(KEPT)
}

export const canOpen = () => !!window.showOpenFilePicker

/** A page can't open a window of the computer's own. The nearest thing is a "pick a file" window that starts in the folder. */
export async function fileFrom(folder: Folder): Promise<File | null> {
  const picked = await window.showOpenFilePicker!({ startIn: folder, types: [{ description: 'Clips', accept: { 'video/mp4': ['.mp4'] } }] }).catch(() => null)
  return picked?.[0]?.getFile() ?? null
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
