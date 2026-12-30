/** Which file on this computer has a game: the recording that is open, or one from the recordings folder. */
import { useSyncExternalStore } from 'react'
import { folderNow, onFolder } from './folder.ts'
import { onTape, tapeNow } from './tape.ts'

export interface Recorded {
  file: File
  url: string
  /** The second in the file where the game clock reads 0:00. */
  start: number
  /** How long the file is, in seconds. */
  length: number
}

/** The same object for as long as nothing about it changes. */
const told = new Map<number, Recorded>()

export function recordedIn(match: number): Recorded | null {
  const [open, folder] = [tapeNow(), folderNow()]
  const files = [...(open.state === 'ready' ? [open.tape] : []), ...(folder.state === 'open' ? folder.recordings : [])]
  for (const { file, url, length, games } of files) {
    const game = games.find((g) => g.match === match)
    if (!game) continue
    const last = told.get(match)
    if (last?.url === url && last.start === game.start) return last
    const next = { file, url, length, start: game.start }
    told.set(match, next)
    return next
  }
  return null
}

const listen = (f: () => void) => {
  const [a, b] = [onTape(f), onFolder(f)]
  return () => void (a(), b())
}
export const useRecorded = (match: number): Recorded | null => useSyncExternalStore(listen, () => recordedIn(match))
