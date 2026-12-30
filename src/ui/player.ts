/** What plays the video: YouTube's player, Twitch's, or a file on this computer, reduced to the same few calls. */
import { useEffect, useRef, useState, type RefObject } from 'react'
import { isTwitch } from '../core/link.ts'
import { CHANGED } from '../tape/tape.ts'
import { TOUCH } from './touch.ts'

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
  /** The sharpest picture there is, for reading small print. Off again, it goes by the connection. */
  sharp?(on: boolean): void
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

interface TwitchPlayer {
  play(): void
  pause(): void
  isPaused(): boolean
  seek(seconds: number): void
  getCurrentTime(): number
  setVolume(v: number): void
  setMuted(on: boolean): void
  setQuality(name: string): void
  addEventListener(name: string, f: () => void): void
}

interface TwitchApi {
  Player: {
    new (el: HTMLElement, o: { video: string; width: string; height: string; parent: string[]; autoplay: boolean; time: string }): TwitchPlayer
    READY: string
    PLAYING: string
    PAUSE: string
    ENDED: string
  }
}

declare global {
  interface Window {
    YT?: YTApi
    onYouTubeIframeAPIReady?: () => void
    Twitch?: TwitchApi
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

/**
 * Twitch draws its name, title and buttons at one size, and on a small player they cover half the picture. Zoomed out until
 * the player seems this wide, they shrink with it. Fingers need them as big as they are. It can't be wider: the still
 * picture Twitch shows before you press play is 1280 pixels and doesn't grow.
 *
 * It has to be `zoom`. Twitch lets a page start its video only while the browser says that all of the player can be seen,
 * and browsers never say that about something a transform makes smaller.
 */
const ROOMY = 1280
/** Any smaller and its buttons are hard to read and to hit. */
const FINE_PRINT = 0.8
/** The smallest player Twitch allows is 400 by 300 pixels. Near that, its real size is what it gets to see. */
const SMALL = 534
const zoomOut = (spot: HTMLElement, width: number) => void (spot.style.zoom = TOUCH || width < SMALL ? '1' : `${Math.min(1, Math.max(FINE_PRINT, width / ROOMY))}`)

let loadingTwitch: Promise<TwitchApi> | undefined

function twitch(): Promise<TwitchApi> {
  loadingTwitch ??= new Promise((resolve, reject) => {
    if (window.Twitch) return resolve(window.Twitch)
    const s = document.createElement('script')
    s.src = 'https://player.twitch.tv/js/embed/v1.js'
    s.onload = () => resolve(window.Twitch!)
    s.onerror = () => {
      loadingTwitch = undefined
      reject(new Error('Twitch did not load.'))
    }
    document.head.append(s)
  })
  return loadingTwitch
}

/** How long after a change to full screen a pause is still Twitch's own doing, in milliseconds. */
const SWITCHING = 4000

/** Where Twitch says the video is, is this old by the time it says so. */
const OLD = 0.2

/** A broadcast on Twitch, inside `box`. It's made the same way as YouTube's, and again for another broadcast. */
export function useTwitch(box: RefObject<HTMLDivElement | null>, video: string, at: number | null, off = false): Player {
  const player = useRef<TwitchPlayer | null>(null)
  const [ready, setReady] = useState(false)
  const [state, setState] = useState<Playing>('waiting')
  const [error, setError] = useState<string | null>(null)
  /** Twitch only says where the video is about once a second. In between it's counted along from here. */
  const heard = useRef({ time: 0, at: 0 })
  const first = useRef(at)
  first.current = at
  /** For its first second or two it won't be told to play, so it's told again until it does. */
  const asking = useRef(0)
  /** It was told to play, or someone pressed play on it. */
  const wanted = useRef(false)
  /** When the page last went in or out of full screen. */
  const grown = useRef(-Infinity)
  const begun = useRef(false)
  begun.current = !off && !!video && (begun.current || at !== null)
  const go = begun.current

  useEffect(() => {
    if (!go || !box.current) return
    let gone = false
    const spot = document.createElement('div')
    spot.className = 'spot'
    box.current.replaceChildren(spot)
    const fit = new ResizeObserver(([e]) => zoomOut(spot, e!.contentRect.width))
    fit.observe(box.current)
    zoomOut(spot, box.current.clientWidth)
    setReady(false)
    setState('waiting')
    setError(null)
    twitch().then(
      ({ Player }) => {
        if (gone) return
        const p = new Player(spot, { video, width: '100%', height: '100%', parent: [location.hostname], autoplay: false, time: `${Math.max(0, Math.floor(first.current ?? 0))}s` })
        player.current = p
        const on = (name: string, f: () => void) => p.addEventListener(name, () => !gone && f())
        on(Player.READY, () => setReady(true))
        on(Player.PLAYING, () => {
          clearTimeout(asking.current)
          wanted.current = true
          setState('playing')
        })
        on(Player.ENDED, () => setState('ended'))
        // Every jump starts with a pause that is over in a moment.
        on(Player.PAUSE, () =>
          setTimeout(() => {
            if (gone || !p.isPaused()) return
            // Twitch stops when it's out of sight for a moment, and that's what going full screen looks like to it.
            if (wanted.current && Date.now() - grown.current < SWITCHING) {
              grown.current = -Infinity
              begin()
            } else setState('paused')
          }, 600),
        )
      },
      (e: Error) => !gone && setError(e.message),
    )
    return () => {
      gone = true
      clearTimeout(asking.current)
      fit.disconnect()
      player.current = null
      spot.remove()
    }
  }, [box, video, go])
  useEffect(() => {
    const changed = () => (grown.current = Date.now())
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [])

  const time = () => {
    const now = player.current?.getCurrentTime() ?? 0
    if (now !== heard.current.time) heard.current = { time: now, at: Date.now() }
    return state === 'playing' ? now + OLD + Math.min(1.5, (Date.now() - heard.current.at) / 1000) : now
  }
  const settling = useRef(0)
  const seek = (second: number, wait = 0) => {
    clearTimeout(settling.current)
    settling.current = window.setTimeout(() => player.current?.seek(second), wait)
  }
  function begin(tries = 7) {
    clearTimeout(asking.current)
    wanted.current = true
    player.current?.play()
    if (tries) asking.current = window.setTimeout(() => begin(tries - 1), tries > 4 ? 800 : 3000)
  }
  return {
    ready,
    state,
    error,
    time,
    play(second) {
      seek(second)
      begin()
    },
    show: (second, rough) => seek(second, rough ? 250 : 0),
    resume: () => begin(),
    pause() {
      clearTimeout(asking.current)
      wanted.current = false
      player.current?.pause()
      setState('paused')
    },
    volume(v) {
      player.current?.setMuted(v <= 0)
      player.current?.setVolume(v / 100)
    },
    sharp: (on) => player.current?.setQuality(on ? 'chunked' : 'auto'),
  }
}

/** Whichever of the two sites the video is on. */
export function useOnline(box: RefObject<HTMLDivElement | null>, video: string, at: number | null, off = false): Player {
  const there = isTwitch(video)
  const onYouTube = useYouTube(box, video, at, off || there)
  const onTwitch = useTwitch(box, video, at, off || !there)
  return there ? onTwitch : onYouTube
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
