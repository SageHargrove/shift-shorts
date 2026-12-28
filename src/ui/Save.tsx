/** Saves clips as MP4 files, cut from the recording that is open. */
import { useEffect, useRef, useState } from 'react'
import type { Clip } from '../core/clips.ts'
import type { Game } from '../core/game.ts'
import type { Entry } from '../core/link.ts'
import { stretches } from '../core/playback.ts'
import { clock } from '../core/story.ts'
import { draw, sizeOf, type Shape } from '../tape/shape.ts'
import { useTape } from '../tape/tape.ts'
import { useKept } from './kept.ts'
import type { Showing } from './Match.tsx'
import { OpenTape } from './OpenTape.tsx'

interface Props {
  show: Showing
  entry: Entry
  index: number
  game: Game
  /** Where the game starts in the recording. */
  start: number
  clips: Clip[]
  label: (c: Clip) => string
  onClose: () => void
}

const SHAPES: { shape: Shape; name: string }[] = [
  { shape: 'wide', name: 'Wide' },
  { shape: 'tall', name: 'Tall' },
  { shape: 'zoom', name: 'Tall, zoomed in' },
]

export function Save(props: Props) {
  const { entry, clips, onClose } = props
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  const now = useTape()
  const here = now.state === 'ready' && now.tape.games.some((g) => g.match === entry.match)
  return (
    <dialog ref={dialog} className="save" onClose={onClose} aria-labelledby="save-title">
      <header>
        <h2 id="save-title">{clips.length === 1 ? 'Save this clip' : `Save ${clips.length} clips`}</h2>
        <button onClick={() => dialog.current?.close()}>Close</button>
      </header>
      {here ? (
        <Options {...props} file={now.tape.file} url={now.tape.url} />
      ) : (
        <>
          <p>YouTube doesn't let anyone save its videos, so clips are cut from your own recording. It never leaves this computer.</p>
          {now.state === 'ready' && (
            <p className="bad" role="alert">
              This game isn't in {now.tape.file.name}. If it should be, <a href={`#/any?match=${entry.match}`}>line it up by hand</a>.
            </p>
          )}
          <OpenTape />
        </>
      )}
    </dialog>
  )
}

/** Letters, numbers and spaces only, so the name works on any computer. */
const clean = (s: string) =>
  s
    .replace(/(\d):(\d)/g, '$1m$2')
    .replace(/[^\p{L}\p{N} ._-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()

type Progress = { at: number; of: number; done: number } | { saved: number; where: string } | null

function Options({ show, index, game, start, clips, label, file, url }: Props & { file: File; url: string }) {
  const [shape, setShape] = useKept('shape', 'wide') as [Shape, (s: string) => void]
  const [title, setTitle] = useState(clips.length === 1 ? label(clips[0]!) : '')
  const [print, setPrint] = useState(false)
  const [together, setTogether] = useState(false)
  const [progress, setProgress] = useState<Progress>(null)
  const [bad, setBad] = useState('')
  const stop = useRef<AbortController | null>(null)
  useEffect(() => () => stop.current?.abort(), [])

  const titleOf = (c: Clip) => (clips.length === 1 ? title.trim() : label(c))
  const first = clips[0]!

  async function run() {
    setBad('')
    let folder: Folder | null = null
    try {
      folder = (await window.showDirectoryPicker?.({ id: 'clips', mode: 'readwrite' })) ?? null
    } catch {
      return // Closed the window that asks where to put them.
    }
    const name = (c: Clip, what: string) => `${clean(`${show.title} game ${index + 1} ${clock(c.from).padStart(5, '0')} ${what}`)}.mp4`
    const jobs = together
      ? [{ name: name(first, `${clips.length} clips`), parts: clips.flatMap((c) => stretches(game, c, start)), title: '' }]
      : clips.map((c) => ({ name: name(c, titleOf(c)), parts: stretches(game, c, start), title: print ? titleOf(c) : '' }))
    const signal = (stop.current = new AbortController()).signal
    try {
      const { save } = await import('../tape/save.ts')
      await document.fonts.load("700 100px 'Barlow Condensed'")
      for (const [i, job] of jobs.entries()) {
        const onProgress = (done: number) => setProgress((p) => (p && 'at' in p && p.at === i && done - p.done < 0.01 ? p : { at: i, of: jobs.length, done }))
        onProgress(0)
        const wanted = { parts: job.parts, shape, title: job.title }
        const to = folder && (await (await folder.getFileHandle(job.name, { create: true })).createWritable())
        const made = await save(file, wanted, to, onProgress, signal).catch(async (e: unknown) => {
          await folder?.removeEntry(job.name).catch(() => {})
          throw e
        })
        if (made) download(made, job.name)
      }
      setProgress({ saved: jobs.length, where: folder?.name ?? 'your downloads' })
    } catch (e) {
      setProgress(null)
      if (!signal.aborted) setBad((e as Error).message)
    }
  }

  const busy = progress !== null && 'at' in progress
  return (
    <form
      className="options"
      onSubmit={(e) => {
        e.preventDefault()
        if (!busy) void run()
      }}
    >
      <Preview {...{ url, shape, title: print && shape !== 'wide' ? titleOf(first) : '' }} at={(stretches(game, first, start)[0]?.from ?? 0) + (first.to - first.from) / 2} />
      <div className="choices">
        <fieldset disabled={busy}>
          <legend>Shape</legend>
          {SHAPES.map((s) => (
            <label key={s.shape}>
              <input type="radio" name="shape" checked={shape === s.shape} onChange={() => setShape(s.shape)} />
              <span>{s.name}</span>
            </label>
          ))}
        </fieldset>
        {clips.length === 1 ? (
          <div className="field">
            <label htmlFor="clip-name">Name</label>
            <input id="clip-name" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} disabled={busy} />
          </div>
        ) : (
          <fieldset disabled={busy}>
            <legend>Files</legend>
            <label>
              <input type="radio" name="files" checked={!together} onChange={() => setTogether(false)} />
              <span>One each</span>
            </label>
            <label>
              <input type="radio" name="files" checked={together} onChange={() => setTogether(true)} />
              <span>All in one video</span>
            </label>
          </fieldset>
        )}
        {shape !== 'wide' && !together && (
          <label className="check">
            <input type="checkbox" checked={print} onChange={(e) => setPrint(e.target.checked)} disabled={busy} />
            <span>Put the name on the picture</span>
          </label>
        )}
        {busy ? (
          <div className="row">
            <progress value={(progress.at + progress.done) / progress.of} aria-label="Saving" />
            <button type="button" onClick={() => stop.current?.abort()}>
              Stop
            </button>
          </div>
        ) : (
          <button className="main">{clips.length === 1 || together ? 'Save' : `Save ${clips.length} clips`}</button>
        )}
        <p role="status">
          {busy && `Saving ${progress.at + 1} of ${progress.of}`}
          {progress && 'saved' in progress && `Saved ${progress.saved === 1 ? 'it' : `${progress.saved} clips`} to ${progress.where}.`}
        </p>
        {bad && (
          <p className="bad" role="alert">
            {bad}
          </p>
        )}
      </div>
    </form>
  )
}

/** One picture from the middle of the clip, drawn the way it will be saved. */
function Preview({ url, at, shape, title }: { url: string; at: number; shape: Shape; title: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [video] = useState(() => Object.assign(document.createElement('video'), { muted: true, preload: 'auto' }))
  useEffect(() => {
    video.src = url
    video.currentTime = at
    return () => video.removeAttribute('src')
  }, [video, url, at])
  useEffect(() => {
    const paint = () => {
      const c = canvas.current
      if (!c || video.readyState < 2) return
      Object.assign(c, sizeOf(shape, video.videoWidth, video.videoHeight))
      draw(c.getContext('2d')!, video, video.videoWidth, video.videoHeight, shape, title)
    }
    void document.fonts.load("700 100px 'Barlow Condensed'").then(paint)
    video.addEventListener('seeked', paint)
    return () => video.removeEventListener('seeked', paint)
  }, [video, shape, title])
  return <canvas ref={canvas} className={shape} aria-label="How it will look" role="img" />
}

function download(blob: Blob, name: string) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}

/** The part of the browser's file system calls used here. Firefox and Safari don't have them and get downloads. */
interface Folder {
  name: string
  getFileHandle(name: string, o: { create: boolean }): Promise<{ createWritable(): Promise<WritableStream> }>
  removeEntry(name: string): Promise<void>
}
declare global {
  interface Window {
    showDirectoryPicker?: (o: { id: string; mode: 'readwrite' }) => Promise<Folder>
  }
}
