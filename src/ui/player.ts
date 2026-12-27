/** The YouTube player, reduced to what the cut needs: go there, play, pause, and where are we now. */
import { useEffect, useRef, useState } from 'react'

interface YTPlayer {
  playVideo(): void
  pauseVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  loadVideoById(o: { videoId: string; startSeconds: number }): void
  cueVideoById(o: { videoId: string; startSeconds: number }): void
  getCurrentTime(): number
  setVolume(v: number): void
  getVolume(): number
  mute(): void
  unMute(): void
  destroy(): void
}

interface YTApi {
  Player: new (
    el: HTMLElement,
    o: {
      videoId: string
      host?: string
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

export type Playing = 'waiting' | 'playing' | 'paused' | 'loading' | 'ended'

const STATES: Record<number, Playing> = { 0: 'ended', 1: 'playing', 2: 'paused', 3: 'loading' }

function problem(code: number): string {
  if (code === 100) return 'This video was taken down or made private.'
  if (code === 101 || code === 150) return "This video's owner doesn't let it play on other sites."
  return 'YouTube could not play this video here.'
}

export interface Player {
  ready: boolean
  state: Playing
  error: string | null
  time(): number
  /** Goes to a second in a video and plays. Changes video when it has to. */
  play(video: string, at: number): void
  resume(): void
  pause(): void
  volume(v: number): void
}

/** Puts a player inside `box`. The element is replaced by YouTube's frame, so give it a wrapper of its own. */
export function usePlayer(box: React.RefObject<HTMLDivElement | null>, first: { video: string; at: number } | null): Player {
  const yt = useRef<YTPlayer | null>(null)
  const showing = useRef('')
  const [ready, setReady] = useState(false)
  const [state, setState] = useState<Playing>('waiting')
  const [error, setError] = useState<string | null>(null)
  const video = first?.video
  const at = useRef(0)
  at.current = first?.at ?? 0

  useEffect(() => {
    if (!video || !box.current) return
    let gone = false
    const spot = document.createElement('div')
    box.current.replaceChildren(spot)
    setReady(false)
    setState('waiting')
    setError(null)
    api().then(
      (YT) => {
        if (gone) return
        showing.current = video
        yt.current = new YT.Player(spot, {
          videoId: video,
          width: '100%',
          height: '100%',
          // The show's own progress bar would give away how much is left, so its controls are off and ours are below.
          playerVars: { controls: 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1, iv_load_policy: 3, start: Math.floor(at.current) },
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
      yt.current?.destroy()
      yt.current = null
    }
  }, [box, video])

  return {
    ready,
    state,
    error,
    time: () => yt.current?.getCurrentTime?.() ?? 0,
    play(id, second) {
      const p = yt.current
      if (!p) return
      if (showing.current !== id) {
        showing.current = id
        p.loadVideoById({ videoId: id, startSeconds: second })
      } else {
        p.seekTo(second, true)
        p.playVideo()
      }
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
