/** What this browser remembers: the games you have finished and your volume. Nothing leaves it. */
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

/** A small choice this browser remembers, like the volume. */
export function kept(name: string, otherwise: number): number {
  try {
    const n = Number(localStorage.getItem(`shift-shorts:${name}`) ?? NaN)
    return Number.isFinite(n) ? n : otherwise
  } catch {
    return otherwise
  }
}

export function keep(name: string, value: number): number {
  try {
    localStorage.setItem(`shift-shorts:${name}`, String(value))
  } catch {
    // Same as above.
  }
  return value
}
