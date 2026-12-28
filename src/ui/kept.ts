/** What this browser remembers: games you've finished, your picks, your volume. Nothing leaves it. */
import { useCallback, useSyncExternalStore } from 'react'

const held = new Map<string, string | null>()
const listeners = new Set<() => void>()

export function kept(name: string): string | null {
  if (!held.has(name)) {
    let value: string | null = null
    try {
      value = localStorage.getItem(`shift-shorts:${name}`)
    } catch {
      // Private windows can refuse. It just won't be remembered.
    }
    held.set(name, value)
  }
  return held.get(name) ?? null
}

export function keep(name: string, value: string): void {
  if (kept(name) === value) return
  held.set(name, value)
  try {
    localStorage.setItem(`shift-shorts:${name}`, value)
  } catch {
    // Same as above.
  }
  listeners.forEach((f) => f())
}

const listen = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}

/** One remembered value, kept the same everywhere it is used. */
export function useKept(name: string, otherwise: string): [string, (value: string) => void] {
  const value = useSyncExternalStore(listen, () => kept(name)) ?? otherwise
  return [value, useCallback((v: string) => keep(name, v), [name])]
}

export function useSwitch(name: string): [boolean, (on: boolean) => void] {
  const [value, set] = useKept(name, '')
  return [value === 'on', useCallback((on: boolean) => set(on ? 'on' : ''), [set])]
}

/** The games watched to the end. */
function read(text: string | null): number[] {
  try {
    const list: unknown = JSON.parse(text ?? '[]')
    return Array.isArray(list) ? list.filter((x): x is number => typeof x === 'number') : []
  } catch {
    return []
  }
}
export const markSeen = (match: number) => keep('seen', JSON.stringify([...new Set([...read(kept('seen')), match])]))
export const useSeen = (): ReadonlySet<number> => new Set(read(useKept('seen', '[]')[0]))
