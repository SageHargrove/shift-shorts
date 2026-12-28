/** What plays the video: YouTube's player or a file on this computer, reduced to the same few calls. */
import { useEffect, useRef, useState, type RefObject } from 'react'
import { CHANGED } from '../tape/tape.ts'

export type Playing = 'waiting' | 'playing' | 'paused' | 'loading' | 'ended'

export interface Player {
  ready: boolean
  state: Playing
  error: string | null
  time(): number
  /** Goes to a second and plays from there. */
  play(at: number): void
  /** Goes to a second and leaves it playing or paused as it was. `rough` while a finger is still moving. */
  show(at: number, rough?: boolean): void
  resume(): void
  pause(): void
  volume(v: number): void
}

interface YTPlayer {
  playVideo(): void
  pauseVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  loadVideoById(o: { videoId: string; startSeconds: number }): void
  cueVideoById(o: { videoId: string; startSeconds: number }): void
  getCurrentTime(): number
  setVolume(v: number): void
  mute(): void
  unMute(): void
  destroy(): void
}

interface YTApi {
  Player: new (
    el: HTMLElement,
    o: {
      videoId: string
      width: string
      height: string
      playerVars: Record<string, string | number>
      events: {
        onReady?: () => void
        onStateChange?: (e: { data: number }) => void
        onError?: (e: { data: number }) => void
      }
    },
  ) => YTPlayer
}

declare global {
  interface Window {
    YT?: YTApi
    onYouTubeIframeAPIReady?: () => void
  }
}

let loading: Promise<YTApi> | undefined

function api(): Promise<YTApi> {
  loading ??= new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT)
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!)
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.onerror = () => {
      loading = undefined
      reject(new Error('YouTube did not load.'))
    }
    document.head.append(s)
  })
  return loading
}

const STATES: Record<number, Playing> = { 0: 'ended', 1: 'playing', 2: 'paused', 3: 'loading' }

function problem(code: number): string {
  if (code === 100) return 'This video was taken down or made private.'
  if (code === 101 || code === 150) return "This video doesn't play on other sites."
  return "YouTube can't play this video here."
}

/**
 * YouTube, inside `box`. The player is made once, as soon as `at` says where to start. A game in another video is loaded
 * into the same player, because a new one would need a new tap on a phone. `off` takes it away.
 */
export function useYouTube(box: RefObject<HTMLDivElement | null>, video: string, at: number | null, off = false): Player {
  const yt = useRef<YTPlayer | null>(null)
  const showing = useRef('')
  const settling = useRef(0)
  const [ready, setReady] = useState(false)
  const [state, setState] = useState<Playing>('waiting')
  const [error, setError] = useState<string | null>(null)
  const wanted = useRef({ video, at })
  wanted.current = { video, at }
  const begun = useRef(false)
  begun.current = !off && !!video && (begun.current || at !== null)
  const go = begun.current

  useEffect(() => {
    if (!go || !box.current) return
    let gone = false
    const spot = document.createElement('div')
    box.current.replaceChildren(spot)
    setReady(false)
    setState('waiting')
    setError(null)
    api().then(
      (YT) => {
        if (gone) return
        const first = wanted.current
        showing.current = first.video
        yt.current = new YT.Player(spot, {
          videoId: first.video,
          width: '100%',
          height: '100%',
          // The bar under the video knows where the fights are, so YouTube's own controls are off.
          playerVars: { controls: 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1, iv_load_policy: 3, start: Math.max(0, Math.floor(first.at ?? 0)) },
          events: {
            onReady: () => !gone && setReady(true),
            onStateChange: (e) => !gone && setState(STATES[e.data] ?? 'waiting'),
            onError: (e) => !gone && setError(problem(e.data)),
          },
        })
      },
      (e: Error) => !gone && setError(e.message),
    )
    return () => {
      gone = true
      clearTimeout(settling.current)
      yt.current?.destroy()
      yt.current = null
    }
  }, [box, go])

  return {
    ready,
    state,
    error,
    time: () => yt.current?.getCurrentTime?.() ?? 0,
    play(second) {
      const p = yt.current
      if (!p) return
      clearTimeout(settling.current)
      if (showing.current !== video) {
        showing.current = video
        setError(null)
        p.loadVideoById({ videoId: video, startSeconds: second })
      } else {
        p.seekTo(second, true)
        p.playVideo()
      }
    },
    show(second, rough) {
      const p = yt.current
      if (!p) return
      clearTimeout(settling.current)
      if (showing.current !== video) {
        if (rough) return
        showing.current = video
        p.cueVideoById({ videoId: video, startSeconds: second })
      } else if (rough) settling.current = window.setTimeout(() => p.seekTo(second, true), 180)
      else p.seekTo(second, true)
    },
    resume: () => yt.current?.playVideo(),
    pause: () => yt.current?.pauseVideo(),
    volume(v) {
      const p = yt.current
      if (!p) return
      if (v <= 0) p.mute()
      else {
        p.unMute()
        p.setVolume(v)
      }
    },
  }
}

/** A file on this computer, in the page's own video element. */
export function useFile(element: RefObject<HTMLVideoElement | null>, url: string | null): Player {
  const [ready, setReady] = useState(false)
  const [state, setState] = useState<Playing>('waiting')
  const [error, setError] = useState<string | null>(null)
  const next = useRef<number | null>(null)

  useEffect(() => {
    const v = element.current
    if (!v || !url) return
    setReady(false)
    setState('waiting')
    setError(null)
    next.current = null
    const on = {
      loadeddata: () => setReady(true),
      playing: () => setState('playing'),
      pause: () => setState('paused'),
      ended: () => setState('ended'),
      waiting: () => setState('loading'),
      error: () => setError(v.error?.code === MediaError.MEDIA_ERR_NETWORK ? CHANGED : "This browser can't play that file."),
      // While someone drags, the next picture is only asked for once the last one is up.
      seeked: () => {
        const to = next.current
        next.current = null
        if (to !== null) v.currentTime = to
      },
    }
    for (const [name, f] of Object.entries(on)) v.addEventListener(name, f)
    v.src = url
    return () => {
      for (const [name, f] of Object.entries(on)) v.removeEventListener(name, f)
      v.removeAttribute('src')
      v.load()
    }
  }, [element, url])

  const show = (at: number, rough?: boolean) => {
    const v = element.current
    if (!v) return
    if (rough && v.seeking) next.current = at
    else {
      next.current = null
      v.currentTime = at
    }
  }
  const resume = () => void element.current?.play().catch(() => {})
  return {
    ready,
    state,
    error,
    time: () => element.current?.currentTime ?? 0,
    play(at) {
      show(at)
      resume()
    },
    show,
    resume,
    pause: () => element.current?.pause(),
    volume(v) {
      if (element.current) element.current.volume = v / 100
    },
  }
}
