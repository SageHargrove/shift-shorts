import type { MouseEvent } from 'react'

/** After a mouse click a button lets go of the keyboard, so the space bar pauses the video instead of pressing it again. */
export function letGo(e: MouseEvent) {
  if (e.type === 'pointerup' || e.detail > 0) requestAnimationFrame(() => (document.activeElement as HTMLElement | null)?.blur())
}
