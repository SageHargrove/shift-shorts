/** Where the video is, in seconds on the game clock. It lives outside React's state, so only the bars redraw as it runs. */
import { useState, useSyncExternalStore } from 'react'

export interface Ticker {
  get(): number
  set(t: number): void
  subscribe(f: () => void): () => void
}

function make(): Ticker {
  let now = 0
  const listeners = new Set<() => void>()
  return {
    get: () => now,
    set(t) {
      if (t === now) return
      now = t
      listeners.forEach((f) => f())
    },
    subscribe(f) {
      listeners.add(f)
      return () => listeners.delete(f)
    },
  }
}

export const useTicker = () => useState(make)[0]
export const useTick = (t: Ticker) => useSyncExternalStore(t.subscribe, t.get)
