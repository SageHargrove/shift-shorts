/**
 * The video code is big, so it only loads once there's a video to work on. It can be gone by then: a page that was left
 * open while the site changed asks for a file that isn't there anymore.
 */
const part = <T>(load: () => Promise<T>) =>
  load().catch(() => {
    throw new Error('This page is out of date. Reload it. Your picks are kept.')
  })

export const saving = () => part(() => import('./tape/save.ts'))
export const looking = () => part(() => import('./tape/look.ts'))
