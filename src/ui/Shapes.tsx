/** The three shapes to choose from, each drawn the way the clip will look. */
import { useEffect, useRef, useState } from 'react'
import { blurring, draw, sizeOf, type Shape } from '../tape/shape.ts'

const SHAPES: { shape: Shape; name: string }[] = [
  { shape: 'wide', name: 'Wide' },
  { shape: 'tall', name: 'Tall' },
  { shape: 'zoom', name: 'Zoomed' },
]

interface Picture {
  image: CanvasImageSource
  width: number
  height: number
}

interface Props {
  /** The recording. Null when clips are cut from a broadcast. */
  url: string | null
  /** The picture Twitch has of the broadcast. Undefined until that's known. */
  still?: string | null
  /** The second of the recording to show. */
  at: number
  /** The name, when it goes on the video. */
  title: string
  value: Shape
  onPick: (s: Shape) => void
  disabled: boolean
}

export function Shapes({ url, still, at, title, value, onPick, disabled }: Props) {
  const frame = useFrame(url, at)
  const loaded = useStill(still)
  const picture = url ? frame : loaded
  return (
    <fieldset className="shapes" disabled={disabled}>
      <legend className="unseen">Shape</legend>
      <div>
        {SHAPES.map(({ shape, name }) => (
          <label key={shape}>
            <Drawn picture={picture} shape={shape} title={title} />
            <span>
              <input type="radio" name="shape" checked={value === shape} onChange={() => onPick(shape)} />
              {name}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function Drawn({ picture, shape, title }: { picture: Picture | null; shape: Shape; title: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [small] = useState(blurring)
  const size = sizeOf(shape, 1280, 720)
  useEffect(() => {
    let gone = false
    void document.fonts.load("700 100px 'Barlow Condensed'").then(() => {
      if (picture && !gone) draw(canvas.current!.getContext('2d')!, picture.image, picture.width, picture.height, shape, shape === 'wide' ? '' : title, small)
    })
    return () => {
      gone = true
    }
  }, [picture, shape, title, small])
  return <canvas ref={canvas} {...size} aria-hidden="true" />
}

/** A picture from a recording. */
function useFrame(url: string | null, at: number): Picture | null {
  const [picture, setPicture] = useState<Picture | null>(null)
  const [video] = useState(() => Object.assign(document.createElement('video'), { muted: true, preload: 'auto' }))
  useEffect(() => {
    if (!url) return
    const seen = () => setPicture({ image: video, width: video.videoWidth, height: video.videoHeight })
    video.addEventListener('seeked', seen)
    video.src = url
    return () => {
      video.removeEventListener('seeked', seen)
      video.removeAttribute('src')
    }
  }, [video, url])
  useEffect(() => {
    if (url) video.currentTime = at
  }, [video, url, at])
  return picture
}

/** A page can't look into Twitch's player, so this one isn't from the clip itself. */
function useStill(address: string | null | undefined): Picture | null {
  const [picture, setPicture] = useState<Picture | null>(null)
  useEffect(() => {
    if (address === undefined) return
    if (address === null) return setPicture(plain())
    let gone = false
    const image = new Image()
    image.src = address
    image.decode().then(
      () => !gone && setPicture({ image, width: image.naturalWidth, height: image.naturalHeight }),
      () => !gone && setPicture(plain()),
    )
    return () => {
      gone = true
    }
  }, [address])
  return picture
}

/** Where things are on the show's picture, for when there is none: the scores on top, the map in the corner. */
function plain(): Picture {
  const [width, height] = [1280, 720]
  const canvas = new OffscreenCanvas(width, height)
  const c = canvas.getContext('2d')!
  const box = (color: string, x: number, y: number, w: number, h: number) => {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  box('#31473d', 0, 0, width, height)
  box('#f39a3b', 330, 26, 270, 60)
  box('#7fa9f7', 680, 26, 270, 60)
  box('#0f1a15', 600, 26, 80, 60)
  c.fillStyle = '#17261f'
  for (const [x, y, r] of [[1160, 590, 100], [640, 400, 90]] as const) {
    c.beginPath()
    c.arc(x, y, r, 0, 2 * Math.PI)
    c.fill()
  }
  return { image: canvas, width, height }
}
