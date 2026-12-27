/** Which games you've finished, kept in this browser only. */
import { useSyncExternalStore } from 'react'

const KEY = 'shift-shorts:seen'
const listeners = new Set<() => void>()
let seen: ReadonlySet<number> = read()

function read(): ReadonlySet<number> {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return new Set(Array.isArray(list) ? list.filter((x): x is number => typeof x === 'number') : [])
  } catch {
    return new Set()
  }
}

export function markSeen(match: number): void {
  if (seen.has(match)) return
  seen = new Set([...seen, match])
  try {
    localStorage.setItem(KEY, JSON.stringify([...seen]))
  } catch {
    // Private windows can refuse. It just won't be remembered.
  }
  listeners.forEach((f) => f())
}

export const useSeen = () =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    () => seen,
  )
