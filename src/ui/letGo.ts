import type { MouseEvent } from 'react'

/** After a mouse click a control lets go of the keyboard, so the space bar pauses the video instead of pressing it again. */
export function letGo(e: MouseEvent) {
  const pressed = (e.target as HTMLElement).closest<HTMLElement>('button, input')
  if (e.type === 'pointerup' || e.detail > 0) requestAnimationFrame(() => pressed?.blur())
}
