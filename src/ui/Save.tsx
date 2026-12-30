/** The window where clips become MP4 files, cut from the recording that is open or from the broadcast on Twitch. */
import { useEffect, useRef, useState } from 'react'
import { clipsOf, within, type Clip } from '../core/clips.ts'
import type { Game } from '../core/game.ts'
import { isTwitch, type Entry } from '../core/link.ts'
import { stretches } from '../core/playback.ts'
import { neutral, outcome } from '../core/story.ts'
import { saving } from '../later.ts'
import { useAccount, type Account } from '../twitch/account.ts'
import { broadcastAt } from '../twitch/broadcasts.ts'
import { cutFrom, whyNoClip } from '../twitch/clip.ts'
import { draw, sizeOf, type Shape } from '../tape/shape.ts'
import { canWatch } from '../tape/screen.ts'
import { useTape, whyNot, type Tape } from '../tape/tape.ts'
import { fetchGame } from './data.ts'
import { useKept, useSwitch } from './kept.ts'
import type { Showing } from './Match.tsx'
import { OpenTape } from './OpenTape.tsx'
import { allInOne, askFolder, oneEach, saveAll, type Job, type Picks } from './saving.ts'
import { onTwitch } from './places.ts'
import { SignIn } from './Twitch.tsx'
import { savedEdits } from './useEdits.ts'

interface Props {
  show: Showing
  index: number
  game: Game
  clips: Clip[]
  label: (c: Clip) => string
  /** Part of it has no sound on Twitch. */
  muted: (c: Clip) => boolean
  onClose: () => void
  /** Reads the game clock off the screen first, then comes back here. */
  onRead: () => void
}

const SHAPES: { shape: Shape; name: string }[] = [
  { shape: 'wide', name: 'Wide' },
  { shape: 'tall', name: 'Tall' },
  { shape: 'zoom', name: 'Tall, zoomed in' },
]

export function Save(props: Props) {
  const { show, index, game, clips, onClose, onRead } = props
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
    // Loaded by the time you press Save. If it can't be, that's when it says so.
    saving().catch(() => {})
  }, [])
  const now = useTape()
  const who = useAccount()
  const here = now.state === 'ready' && now.tape.games.some((g) => g.match === game.id)
  const entry = show.games[index]!
  /** From a recording after all, so nothing ends up on the channel. */
  const [instead, setInstead] = useState(false)
  const place = instead ? null : onTwitch(entry)
  return (
    <dialog ref={dialog} className="save" onClose={onClose} aria-labelledby="save-title">
      <header>
        <h2 id="save-title">{clips.length === 1 ? 'Save this clip' : 'Save clips'}</h2>
        <button onClick={() => dialog.current?.close()}>Close</button>
      </header>
      {!here && !place && !instead && isTwitch(entry.video) ? (
        canWatch ? (
          <>
            <p>Clips need the game clock first. Your browser asks to share this tab.</p>
            <p>
              <button className="main" onClick={onRead}>
                Read the clock
              </button>
            </p>
          </>
        ) : (
          <p>Set the game clock under the video first.</p>
        )
      ) : here ? (
        <Options {...props} from={now.tape} />
      ) : place && who.state === 'in' ? (
        <Options {...props} from={who.account} onInstead={() => setInstead(true)} />
      ) : (
        <>
          {place && (
            <section>
              <h3>From Twitch</h3>
              <p>Works live. Only for the channel and its editors.</p>
              <SignIn why={who.state === 'out' ? who.why : undefined} />
            </section>
          )}
          {place && <h3>From a recording</h3>}
          {!place && !instead && <p>YouTube videos can't be saved. Open the recording instead.</p>}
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

async function fromTwitch(account: Account, video: string, jobs: Job[], signal: AbortSignal) {
  const { channel, began, length, live } = await broadcastAt(account, video)
  return cutFrom(account, channel, video, live ? Date.now() / 1000 - began : length, jobs, signal)
}

function Options({ show, index, game, clips, label, muted, from, onInstead }: Props & { from: Tape | Account; onInstead?: () => void }) {
  const tape = 'file' in from ? from : null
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
  const quiet = tape ? 0 : clips.filter(muted).length
  const { video } = onTwitch(show.games[index]!) ?? { video: '' }
  const startOf = (g: Entry) => {
    if (tape) return tape.games.find((x) => x.match === g.match)?.start
    const place = onTwitch(g)
    return place?.video === video ? place.start : undefined
  }
  const start = startOf(show.games[index]!) ?? 0
  const others = show.games.map((g, i) => ({ g, i, at: startOf(g) })).filter(({ i, at }) => i !== index && at !== undefined)
  const mine: Picks = { number: index + 1, game, start, clips, name: single ? () => title.trim() || label(clips[0]!) : label }

  /** The picks of every game of this match that is in the same video. */
  const wholeMatch = async (): Promise<Picks[]> => {
    const rest = others.map(async ({ g, i, at }): Promise<Picks> => {
      const record = await fetchGame(g.match)
      const name = (c: Clip) => (spoilers ? outcome(record, c.part, g.names) : neutral(record, c.part))
      return { number: i + 1, game: record, start: at!, clips: within(record, clipsOf(record, savedEdits(g, record)), at!, tape?.length ?? Infinity).filter((c) => c.on), name }
    })
    return [...(await Promise.all(rest)), mine].sort((a, b) => a.number - b.number)
  }

  async function run() {
    setSaid(null)
    const folder = await askFolder()
    if (folder === undefined) return
    const { signal } = (stop.current = new AbortController())
    try {
      // Before Twitch makes any clips, since those can't be taken back.
      await saving()
      const picks = everyGame ? await wholeMatch() : [mine]
      const jobs = together ? [allInOne(show.title, picks)] : oneEach(show.title, picks, print && shape !== 'wide')
      const onProgress = (at: number, done: number) => setProgress((p) => (p?.at === at && done > 0 && done - p.done < 0.01 ? p : { at, of: jobs.length, done }))
      onProgress(0, 0)
      const pieces = 'file' in from ? (job: number) => jobs[job]!.parts.map(({ from: a, to }) => ({ file: from.file, from: a, to })) : await fromTwitch(from, video, jobs, signal)
      await saveAll(jobs, pieces, shape, folder, onProgress, signal)
      setSaid({ good: `Saved ${jobs.length === 1 ? 'it' : `${jobs.length} clips`} to ${folder?.name ?? 'your downloads'}.` })
    } catch (e) {
      if (!signal.aborted) setSaid({ bad: tape ? await whyNot(tape.file, e) : whyNoClip(e) })
      stop.current.abort()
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
      {tape && <Preview url={tape.url} at={(stretches(game, clips[0]!, start)[0]?.from ?? 0) + (clips[0]!.to - clips[0]!.from) / 2} shape={shape} title={print && shape !== 'wide' && !together ? mine.name(clips[0]!) : ''} />}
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
            <span>Name on the video</span>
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
        <p role="status">
          {progress ? `${tape || progress.done ? 'Saving' : 'Twitch is making'} ${progress.at + 1} of ${progress.of}` : said && 'good' in said ? said.good : ''}
        </p>
        {quiet > 0 && !progress && !said && (
          <p className="bad">{single ? 'Twitch muted part of this clip.' : `Twitch muted part of ${quiet} of these clips.`} A recording has the sound.</p>
        )}
        {!tape && !progress && (
          <p>
            {said && 'good' in said ? (
              <>
                {single ? "It's" : "They're"} on the channel too. <a href="https://dashboard.twitch.tv/content/clips">Delete {single ? 'it' : 'them'} on Twitch</a>
              </>
            ) : (
              <>
                Twitch makes the {single ? 'clip, so it lands' : 'clips, so they land'} on the channel too.{' '}
                <button type="button" className="link" onClick={onInstead}>
                  Use a recording instead
                </button>
              </>
            )}
          </p>
        )}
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
