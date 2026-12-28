/** The window where clips become MP4 files, cut from the recording that is open. */
import { useEffect, useRef, useState } from 'react'
import { clipsOf, within, type Clip } from '../core/clips.ts'
import type { Game } from '../core/game.ts'
import { stretches } from '../core/playback.ts'
import { neutral, outcome } from '../core/story.ts'
import { draw, sizeOf, type Shape } from '../tape/shape.ts'
import { useTape, whyNot, type Tape } from '../tape/tape.ts'
import { fetchGame } from './data.ts'
import { useKept, useSwitch } from './kept.ts'
import type { Showing } from './Match.tsx'
import { OpenTape } from './OpenTape.tsx'
import { allInOne, askFolder, oneEach, saveAll, type Picks } from './saving.ts'
import { savedEdits } from './useEdits.ts'

interface Props {
  show: Showing
  index: number
  game: Game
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
  const { game, clips, onClose } = props
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  const now = useTape()
  const here = now.state === 'ready' && now.tape.games.some((g) => g.match === game.id)
  return (
    <dialog ref={dialog} className="save" onClose={onClose} aria-labelledby="save-title">
      <header>
        <h2 id="save-title">{clips.length === 1 ? 'Save this clip' : 'Save clips'}</h2>
        <button onClick={() => dialog.current?.close()}>Close</button>
      </header>
      {here ? (
        <Options {...props} tape={now.tape} />
      ) : (
        <>
          <p>YouTube videos can't be saved, so clips are cut from your own recording. It never leaves this computer.</p>
          {now.state === 'ready' && (
            <p className="bad" role="alert">
              This game isn't in {now.tape.file.name}. If it should be, <a href={`#/any?match=${game.id}`}>line it up by hand</a>.
            </p>
          )}
          <OpenTape />
        </>
      )}
    </dialog>
  )
}

function Options({ show, index, game, clips, label, tape }: Props & { tape: Tape }) {
  const [shape, setShape] = useKept('shape', 'wide') as [Shape, (s: string) => void]
  const [spoilers] = useSwitch('spoilers')
  const [title, setTitle] = useState(label(clips[0]!))
  const [print, setPrint] = useState(false)
  const [everyGame, setEveryGame] = useState(false)
  const [together, setTogether] = useState(false)
  const [progress, setProgress] = useState<{ at: number; of: number; done: number } | null>(null)
  const [said, setSaid] = useState<{ good: string } | { bad: string } | null>(null)
  const stop = useRef<AbortController | null>(null)
  useEffect(() => () => stop.current?.abort(), [])

  const single = clips.length === 1
  const startOf = (match: number) => tape.games.find((g) => g.match === match)?.start
  const start = startOf(game.id) ?? 0
  const others = show.games.map((g, i) => ({ g, i, at: startOf(g.match) })).filter(({ i, at }) => i !== index && at !== undefined)
  const mine: Picks = { number: index + 1, game, start, clips, name: single ? () => title.trim() || label(clips[0]!) : label }

  /** The picks of every game of this match that is in the recording. */
  const wholeMatch = async (): Promise<Picks[]> => {
    const rest = others.map(async ({ g, i, at }): Promise<Picks> => {
      const record = await fetchGame(g.match)
      const name = (c: Clip) => (spoilers ? outcome(record, c.part, g.names) : neutral(record, c.part))
      return { number: i + 1, game: record, start: at!, clips: within(record, clipsOf(record, savedEdits(g, record)), at!, tape.length).filter((c) => c.on), name }
    })
    return [...(await Promise.all(rest)), mine].sort((a, b) => a.number - b.number)
  }

  async function run() {
    setSaid(null)
    const folder = await askFolder()
    if (folder === undefined) return
    const { signal } = (stop.current = new AbortController())
    try {
      const picks = everyGame ? await wholeMatch() : [mine]
      const jobs = together ? [allInOne(show.title, picks)] : oneEach(show.title, picks, print && shape !== 'wide')
      const onProgress = (at: number, done: number) => setProgress((p) => (p?.at === at && done - p.done < 0.01 ? p : { at, of: jobs.length, done }))
      onProgress(0, 0)
      await saveAll(tape.file, jobs, shape, folder, onProgress, signal)
      setSaid({ good: `Saved ${jobs.length === 1 ? 'it' : `${jobs.length} clips`} to ${folder?.name ?? 'your downloads'}.` })
    } catch (e) {
      if (!signal.aborted) setSaid({ bad: await whyNot(tape.file, e) })
    }
    setProgress(null)
  }

  return (
    <form
      className="options"
      onSubmit={(e) => {
        e.preventDefault()
        if (!progress) void run()
      }}
    >
      <Preview url={tape.url} at={(stretches(game, clips[0]!, start)[0]?.from ?? 0) + (clips[0]!.to - clips[0]!.from) / 2} shape={shape} title={print && shape !== 'wide' && !together ? mine.name(clips[0]!) : ''} />
      <div className="choices">
        <fieldset disabled={!!progress}>
          <legend>Shape</legend>
          {SHAPES.map((s) => (
            <Choice key={s.shape} name="shape" on={shape === s.shape} pick={() => setShape(s.shape)}>
              {s.name}
            </Choice>
          ))}
        </fieldset>
        {!single && others.length > 0 && (
          <fieldset disabled={!!progress}>
            <legend>Picks from</legend>
            <Choice name="games" on={!everyGame} pick={() => setEveryGame(false)}>
              This game
            </Choice>
            <Choice name="games" on={everyGame} pick={() => setEveryGame(true)}>
              The whole match
            </Choice>
          </fieldset>
        )}
        {single ? (
          <div className="field">
            <label htmlFor="clip-name">Name</label>
            <input id="clip-name" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} disabled={!!progress} />
          </div>
        ) : (
          <fieldset disabled={!!progress}>
            <legend>Files</legend>
            <Choice name="files" on={!together} pick={() => setTogether(false)}>
              One each
            </Choice>
            <Choice name="files" on={together} pick={() => setTogether(true)}>
              All in one video
            </Choice>
          </fieldset>
        )}
        {shape !== 'wide' && !together && (
          <label className="choice">
            <input type="checkbox" checked={print} onChange={(e) => setPrint(e.target.checked)} disabled={!!progress} />
            <span>Put the name on the picture</span>
          </label>
        )}
        {progress ? (
          <div className="row">
            <progress value={(progress.at + progress.done) / progress.of} aria-label="Saving" />
            <button type="button" onClick={() => stop.current?.abort()}>
              Stop
            </button>
          </div>
        ) : (
          <button className="main">Save</button>
        )}
        <p role="status">{progress ? `Saving ${progress.at + 1} of ${progress.of}` : said && 'good' in said ? said.good : ''}</p>
        {said && 'bad' in said && (
          <p className="bad" role="alert">
            {said.bad}
          </p>
        )}
      </div>
    </form>
  )
}

function Choice({ name, on, pick, children }: { name: string; on: boolean; pick: () => void; children: React.ReactNode }) {
  return (
    <label className="choice">
      <input type="radio" name={name} checked={on} onChange={pick} />
      <span>{children}</span>
    </label>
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
