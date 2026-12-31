/** The clip you're on in the save window. It plays over and over, in the shape it will be saved in. */
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { Clip } from '../core/clips.ts'
import { sinceStart, type Game } from '../core/game.ts'
import { blurring, draw, type Shape } from '../tape/shape.ts'
import { Icon } from './Icon.tsx'
import { useKept } from './kept.ts'
import { Loudness } from './Loudness.tsx'
import { useFile, useTwitch } from './player.ts'
import { useTick, type Ticker } from './ticker.ts'
import { TOUCH } from './touch.ts'
import { useCut } from './useCut.ts'

interface Props {
  /** The recording it's in. Null plays the broadcast on Twitch. */
  url: string | null
  video: string
  game: Game
  clip: Clip
  /** The second in the video where the game's clock starts. */
  start: number
  shape: Shape
  /** The name, when it goes on the video. */
  title: string
  /** Something is being saved, which has enough to do without a video playing. */
  busy: boolean
}

export function Preview({ url, video, game, clip, start, shape, title, busy }: Props) {
  const element = useRef<HTMLVideoElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const file = useFile(element, url)
  const twitch = useTwitch(box, video, url ? null : start + sinceStart(game, clip.from), !!url)
  const player = url ? file : twitch

  const only = useMemo(() => [{ ...clip, on: true }], [clip])
  const again = useRef(() => {})
  const cut = useCut(game, only, start, player, () => setTimeout(() => again.current()))
  again.current = () => cut.open(only[0]!)
  useEffect(() => {
    if (!player.ready) return
    cut.reset()
    cut.open(only[0]!)
  }, [player.ready, url, video, game.id, clip.id, clip.from, clip.to]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (busy) player.pause()
  }, [busy]) // eslint-disable-line react-hooks/exhaustive-deps

  const [sound, setSound] = useKept('sound', '80')
  const [quiet, setQuiet] = useState(sound === '0')
  const asleep = !url && player.ready && player.state === 'waiting'
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    if (!asleep) return setStuck(false)
    const timer = setTimeout(() => setStuck(true), 4000)
    return () => clearTimeout(timer)
  }, [asleep])

  // A page can't look into Twitch's player, so only a recording can be shown in another shape.
  const redrawn = !!url && shape !== 'wide'
  return (
    <div className="playing">
      <div className="screen">
        {url ? <video ref={element} className={redrawn ? 'video under-it' : 'video'} playsInline onClick={cut.toggle} /> : <div className="video" ref={box} />}
        {redrawn && <Reshaped from={element} shape={shape} title={title} onClick={cut.toggle} />}
        {player.error && (
          <p className="blocked" role="alert">
            {player.error}
          </p>
        )}
      </div>
      <div className="reel">
        <button type="button" className="square" onClick={cut.toggle} disabled={!player.ready} aria-label={cut.playing ? 'Pause' : 'Play'}>
          <Icon name={cut.playing ? 'pause' : 'play'} size={22} />
        </button>
        <Spot ticker={cut.clock} clip={clip} onMove={cut.scrub} />
        {!TOUCH && (
          <button
            type="button"
            className="square"
            aria-label={quiet ? 'Sound on' : 'Sound off'}
            onClick={() => {
              if (sound === '0') setSound('80')
              setQuiet(!quiet)
            }}
          >
            <Icon name={quiet ? 'silent' : 'sound'} />
          </button>
        )}
      </div>
      {stuck && <p role="status">Tap the video to start it.</p>}
      {!TOUCH && <Loudness ticker={cut.clock} slices={clip.slices} volume={quiet ? 0 : Number(sound)} player={player} />}
    </div>
  )
}

function Spot({ ticker, clip, onMove }: { ticker: Ticker; clip: Clip; onMove: (t: number, settled: boolean) => void }) {
  const now = Math.min(clip.to, Math.max(clip.from, useTick(ticker)))
  const done = ((now - clip.from) / (clip.to - clip.from)) * 100
  const settle = (e: { currentTarget: HTMLInputElement }) => onMove(Number(e.currentTarget.value), true)
  return (
    <input
      type="range"
      min={clip.from}
      max={clip.to}
      step={0.05}
      value={now}
      style={{ '--done': `${done}%` } as React.CSSProperties}
      aria-label="Place in the clip"
      aria-valuetext={`${Math.round(now - clip.from)} of ${Math.round(clip.to - clip.from)} seconds`}
      onChange={(e) => onMove(Number(e.target.value), false)}
      onPointerUp={settle}
      onKeyUp={settle}
    />
  )
}

/** Draws every picture of a video again in another shape. Half the size it's saved in is plenty here. */
function Reshaped({ from, shape, title, onClick }: { from: RefObject<HTMLVideoElement | null>; shape: Shape; title: string; onClick: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [small] = useState(blurring)
  useEffect(() => {
    const video = from.current
    const ctx = canvas.current?.getContext('2d')
    if (!video || !ctx) return
    let next = 0
    const show = () => video.videoWidth && video.readyState >= 2 && draw(ctx, video, video.videoWidth, video.videoHeight, shape, title, small)
    const loop = () => {
      show()
      next = video.requestVideoFrameCallback(loop)
    }
    void document.fonts.load("700 100px 'Barlow Condensed'").then(show)
    loop()
    return () => video.cancelVideoFrameCallback(next)
  }, [from, shape, title, small])
  return <canvas ref={canvas} width={540} height={960} className="reshaped" onClick={onClick} aria-hidden="true" />
}
