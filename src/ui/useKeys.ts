import { useEffect, useEffectEvent } from 'react'

/** Longer than anyone holds the button for a click, in milliseconds. */
const CLICK = 400

/** Keys that work anywhere on the page. What the Tab key landed on keeps its own: space presses a button, arrows move a slider. */
export function useKeys(keys: Record<string, () => void>, on: boolean): void {
  const press = useEffectEvent((e: KeyboardEvent) => {
    const target = e.target as HTMLElement
    if (!on || e.altKey || e.defaultPrevented || document.querySelector('dialog[open]')) return
    if (target.matches('input:not([type=checkbox], [type=radio], [type=range]), textarea')) return
    if (e.key === ' ' && target.matches('button, a, input')) return
    if (e.key.startsWith('Arrow') && target.matches('input, [role=slider]')) return
    const ctrl = e.ctrlKey || e.metaKey
    const act = keys[`${ctrl ? 'ctrl+' : ''}${ctrl && e.shiftKey ? 'shift+' : ''}${e.key.toLowerCase()}`]
    if (!act) return
    e.preventDefault()
    act()
  })
  useEffect(() => {
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [])
}

/** Clicking inside the video hands its player the keyboard. This takes it back, but not while the button is still down. */
export function useKeyboardBack(): void {
  useEffect(() => {
    let tabbed = 0
    const key = (e: KeyboardEvent) => (tabbed = e.key === 'Tab' ? Date.now() : 0)
    const lost = () =>
      setTimeout(() => {
        const at = document.activeElement
        if (at instanceof HTMLIFrameElement && Date.now() - tabbed > 900) at.blur()
      }, CLICK)
    window.addEventListener('keydown', key, true)
    window.addEventListener('blur', lost)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('blur', lost)
    }
  }, [])
}
