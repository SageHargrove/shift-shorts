/** Which clips to save, in what shape and in how many files. */
import { useEffect, useRef, useState } from 'react'
import { clipsOf, secondsOf, within, type Clip } from '../core/clips.ts'
import { hasEyes } from '../core/eyes.ts'
import type { Entry } from '../core/link.ts'
import { isMuted, stretches } from '../core/playback.ts'
import { clock, long, neutral, outcome } from '../core/story.ts'
import { saving } from '../later.ts'
import type { Shape } from '../tape/shape.ts'
import { recordedIn, type Recorded } from '../tape/recorded.ts'
import { whyNot } from '../tape/tape.ts'
import type { Account } from '../twitch/account.ts'
import { broadcastAt } from '../twitch/broadcasts.ts'
import { cutFrom, whyNoClip } from '../twitch/clip.ts'
import { filesIn, folderToSave, lostFolder, pickFolder, useClipsFolder } from './clipsFolder.ts'
import { fetchGame, useLoad } from './data.ts'
import { throughEyes } from './eyes.ts'
import { useKept, useSwitch } from './kept.ts'
import { onTwitch } from './places.ts'
import { Preview } from './Preview.tsx'
import type { Saving } from './Save.tsx'
import { allInOne, oneEach, saveAll, titleOf, type Job, type Picks } from './saving.ts'
import { Shapes } from './Shapes.tsx'
import { Shelf, Watch } from './Shelf.tsx'
import { keepTitle, savedEdits } from './useEdits.ts'

async function fromTwitch(account: Account, video: string, jobs: Job[], signal: AbortSignal) {
  const { channel, began, length, live } = await broadcastAt(account, video)
  return cutFrom(account, channel, video, live ? Date.now() / 1000 - began : length, jobs, signal)
}

/** Where a game's clock starts, in what, and how long that is. */
interface Where {
  start: number
  length: number
  file?: File
  url?: string
}

interface Props extends Saving {
  /** What it's cut from: a recording, or whatever this account can get at on Twitch. */
  source: Recorded | Account
}

export function SaveOptions({ source, show, index, game, clips, one, plain, onTitle }: Props) {
  const tape = 'file' in source ? source : null
  const { video } = onTwitch(show.games[index]!) ?? { video: '' }
  const whereIs = (g: Entry): Where | null => {
    if (tape) return recordedIn(g.match)
    const place = onTwitch(g)
    return place?.video === video ? { start: place.start, length: Infinity } : null
  }
  const [shape, setShape] = useKept('shape', 'wide') as [Shape, (s: string) => void]
  const [print, setPrint] = useState(false)
  const [together, setTogether] = useState(false)
  const games = show.bestOf ?? show.games.length
  const single = one || (clips.length === 1 && games === 1)
  const here = whereIs(show.games[index]!)
  const mine: Picks = { number: index + 1, game, start: here?.start ?? 0, file: here?.file, url: here?.url, clips, plain }
  const list = useList(show.games, mine, whereIs, tape ? 'your recordings' : 'this broadcast', onTitle)
  const count = list.chosen.reduce((n, p) => n + p.clips.length, 0)
  const quiet = tape ? 0 : list.chosen.reduce((n, p) => n + p.clips.filter((c) => isMuted(p.game, c, p.start, show.games[p.number - 1]!.muted)).length, 0)
  const named = shape !== 'wide' && !together
  /** The clip that's playing. It's the first one that will be saved until you pick another. */
  const [on, setOn] = useState<{ number: number; id: string } | null>(null)
  const from = (on && list.shown.find((p) => p.number === on.number && p.clips.some((c) => c.id === on.id))) || list.chosen[0] || mine
  const look = from.clips.find((c) => c.id === on?.id) ?? from.clips[0]!
  const isOn = (number: number, c: Clip) => number === from.number && c.id === look.id
  const broadcast = useLoad(tape ? null : `${(source as Account).id} ${video}`, () => broadcastAt(source as Account, video))

  const [progress, setProgress] = useState<{ at: number; of: number; done: number } | null>(null)
  const [said, setSaid] = useState<{ good: string } | { bad: string } | null>(null)
  const stop = useRef<AbortController | null>(null)
  useEffect(() => () => stop.current?.abort(), [])

  const folder = useClipsFolder()
  /** What's in that folder, while it's open here. */
  const [shelf, setShelf] = useState<File[] | null>(null)
  const [watching, setWatching] = useState<File | null>(null)
  async function openShelf() {
    setSaid(null)
    try {
      const files = await filesIn(folder!)
      setShelf(files)
      setWatching(files[0] ?? null)
    } catch (e) {
      await failed(e)
    }
  }
  /** Says what went wrong with the folder, the recording or Twitch. */
  async function failed(e: unknown) {
    const gone = (e as Error).name === 'NotFoundError'
    if (gone) await lostFolder()
    setSaid({ bad: gone ? "Can't find that folder. Press Save and pick another one." : tape ? await whyNot(tape.file, e) : whyNoClip(e) })
  }

  const match = { title: show.title, games }
  const jobs = together ? [allInOne(match, list.chosen)] : oneEach(match, list.chosen, print && named)

  async function run() {
    setSaid(null)
    const { signal } = (stop.current = new AbortController())
    try {
      const folder = await folderToSave()
      // Before Twitch makes any clips, since those can't be taken back.
      await saving()
      const onProgress = (at: number, done: number) => setProgress((p) => (p?.at === at && done > 0 && done - p.done < 0.01 ? p : { at, of: jobs.length, done }))
      onProgress(0, 0)
      const pieces = 'file' in source ? (job: number) => jobs[job]!.parts.map(({ from, to, loud, file }) => ({ file: file!, from, to, loud })) : await fromTwitch(source, video, jobs, signal)
      await saveAll(jobs, pieces, shape, folder, onProgress, signal)
      setSaid({ good: `Saved ${jobs.length === 1 ? 'it' : `${jobs.length} clips`}${folder ? '' : ' to your downloads'}.` })
    } catch (e) {
      if (!signal.aborted) await failed(e)
      stop.current.abort()
    }
    setProgress(null)
  }

  const title = print && named ? titleOf(from, look) : ''
  const channel = broadcast.state === 'ready' ? broadcast.value.name : null
  return (
    <form
      className="options"
      onSubmit={(e) => {
        e.preventDefault()
        if (!progress) void run()
      }}
    >
      <div className="preview">
        {shelf ? (
          watching ? <Watch file={watching} /> : <div className="screen" />
        ) : (
          <>
            <Preview url={from.url ?? null} video={video} game={from.game} clip={look} start={from.start} shape={shape} title={title} busy={!!progress} />
            <Shapes
              url={from.url ?? null}
              still={broadcast.state === 'ready' ? broadcast.value.picture : broadcast.state === 'failed' ? null : undefined}
              at={(stretches(from.game, look, from.start)[0]?.from ?? 0) + (look.to - look.from) / 2}
              title={title}
              value={shape}
              onPick={setShape}
              disabled={!!progress}
            />
          </>
        )}
      </div>
      {shelf ? (
        <Shelf name={folder?.name ?? ''} files={shelf} now={watching} onPick={setWatching} onBack={() => setShelf(null)} />
      ) : (
        <div className="choices">
          {single ? (
            <div className="field">
              <label htmlFor="clip-title">Title</label>
              <input id="clip-title" value={look.title} placeholder={plain(look)} maxLength={60} onChange={(e) => onTitle(look.id, e.target.value)} disabled={!!progress} />
            </div>
          ) : (
            <fieldset className="bunch" disabled={!!progress}>
              <legend>Clips</legend>
              <AllOfThem {...list.all} counted={games > 1} />
              {Array.from({ length: games }, (_, i) => (
                <Bunch
                  key={i}
                  number={games > 1 ? i + 1 : null}
                  picks={list.open.has(i) ? list.picksOf(i) : null}
                  why={list.why[i]}
                  silent={tape ? undefined : show.games[i]?.muted}
                  isIn={list.isIn}
                  isOn={isOn}
                  onLook={(number, c) => setOn({ number, id: c.id })}
                  onClip={list.toggleClip}
                  onTitle={list.entitle}
                  onGame={() => void list.toggleGame(i)}
                />
              ))}
            </fieldset>
          )}
          {named && (
            <label className="choice">
              <input type="checkbox" checked={print} onChange={(e) => setPrint(e.target.checked)} disabled={!!progress} />
              <span>Title on the video</span>
            </label>
          )}
          {!single && (
            <div className="seg" role="group" aria-label="Files">
              <button type="button" aria-pressed={!together} disabled={!!progress} onClick={() => setTogether(false)}>
                One file each
              </button>
              <button type="button" aria-pressed={together} disabled={!!progress} onClick={() => setTogether(true)}>
                All in one video
              </button>
            </div>
          )}
          {!tape && (
            <p className="public">
              {count === 1 ? 'This clip' : 'These clips'} will also show up on {channel ? <b>{channel}'s</b> : 'the'} Twitch channel. You can <a href="https://dashboard.twitch.tv/content/clips">delete {count === 1 ? 'it' : 'them'} there</a>.
            </p>
          )}
          {quiet > 0 && !progress && !said && <p className="bad">{count === 1 ? 'Twitch muted part of this clip.' : `Twitch muted part of ${quiet} of these clips.`}</p>}
          {progress ? (
            <div className="row">
              <progress value={(progress.at + progress.done) / progress.of} aria-label="Saving" />
              <button type="button" onClick={() => stop.current?.abort()}>
                Stop
              </button>
            </div>
          ) : (
            <button className="main" disabled={!count}>
              {single || together ? 'Save' : `Save ${count} ${count === 1 ? 'clip' : 'clips'}`}
            </button>
          )}
          <p role="status">{progress ? `${tape || progress.done ? 'Saving' : 'Twitch is making'} ${progress.at + 1} of ${progress.of}` : said && 'good' in said ? said.good : ''}</p>
          {said && 'bad' in said && (
            <p className="bad" role="alert">
              {said.bad}
            </p>
          )}
          {folder && !progress && (
            <p className="into">
              Folder: <b>{folder.name}</b>
              <button type="button" className="link" onClick={() => void openShelf()}>
                Open
              </button>
              <button type="button" className="link" onClick={() => void pickFolder()}>
                Change
              </button>
            </p>
          )}
        </div>
      )}
    </form>
  )
}

/** The picks of every game of the match that is in the same video. The game you came from is in, the others can be added. */
function useList(entries: Entry[], mine: Picks, whereIs: (g: Entry) => Where | null, where: string, onTitle: Saving['onTitle']) {
  const [spoilers] = useSwitch('spoilers')
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set([mine.number - 1]))
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set())
  const [others, setOthers] = useState<Record<number, Picks>>({})
  const [why, setWhy] = useState<Record<number, string>>({})
  const picksOf = (i: number) => (i === mine.number - 1 ? mine : others[i]!)
  const key = (number: number, c: Clip) => `${number}/${c.id}`

  async function find(i: number): Promise<Picks> {
    const g = entries[i]
    if (!g) throw new Error(`There's no game ${i + 1}.`)
    const place = whereIs(g)
    if (!place) throw new Error(`Game ${i + 1} isn't in ${where}.`)
    const { start, length, file, url } = place
    const { entry, game } = throughEyes(g, await fetchGame(g.match))
    const clips = within(game, clipsOf(game, savedEdits(entry, game)), start, length).filter((c) => c.on)
    if (!clips.length) throw new Error(`No clips picked in game ${i + 1}.`)
    return { number: i + 1, game, start, file, url, clips, plain: (c) => (spoilers || hasEyes(game) ? outcome(game, c.part, g.names) : neutral(game, c.part)) }
  }
  const shown = [...open].sort((a, b) => a - b).map((i) => picksOf(i))
  const keys = shown.flatMap((p) => p.clips.map((c) => key(p.number, c)))
  const flip = <T,>(set: ReadonlySet<T>, x: T): ReadonlySet<T> => new Set(set.has(x) ? [...set].filter((y) => y !== x) : [...set, x])

  return {
    open,
    shown,
    why,
    picksOf,
    isIn: (number: number, c: Clip) => !left.has(key(number, c)),
    toggleClip: (number: number, c: Clip) => setLeft((s) => flip(s, key(number, c))),
    entitle(number: number, c: Clip, title: string) {
      const i = number - 1
      if (number === mine.number) return onTitle(c.id, title)
      const { game } = others[i]!
      keepTitle(throughEyes(entries[i]!, game).entry, game, c.id, title)
      setOthers((o) => ({ ...o, [i]: { ...o[i]!, clips: o[i]!.clips.map((x) => (x.id === c.id ? { ...x, title } : x)) } }))
    },
    async toggleGame(i: number) {
      try {
        if (!open.has(i) && i !== mine.number - 1 && !others[i]) {
          const found = await find(i)
          setOthers((o) => ({ ...o, [i]: found }))
        }
        setOpen((s) => flip(s, i))
      } catch (e) {
        setWhy((w) => ({ ...w, [i]: (e as Error).message }))
      }
    },
    all: { of: keys.length, picked: keys.filter((k) => !left.has(k)).length, onPick: (on: boolean) => setLeft(new Set(on ? [] : keys)) },
    /** What will be saved, game by game. */
    chosen: shown
      .map((p) => ({ ...p, clips: p.clips.filter((c) => !left.has(key(p.number, c))) }))
      .filter((p) => p.clips.length),
  }
}

/** Ticks or unticks every clip in the list at once. */
function AllOfThem({ of, picked, counted, onPick }: { of: number; picked: number; /** Each game says how many already. */ counted: boolean; onPick: (on: boolean) => void }) {
  const some = picked > 0 && picked < of
  if (of < 2) return null
  return (
    <label className="choice all">
      <input
        type="checkbox"
        checked={picked === of}
        ref={(box) => {
          if (box) box.indeterminate = some
        }}
        onChange={(e) => onPick(e.target.checked)}
      />
      <b>All</b>
      {!counted && (
        <span className="long">
          {picked} of {of}
        </span>
      )}
    </label>
  )
}

interface BunchProps {
  /** Null when the match is a single game. */
  number: number | null
  /** Null while the game isn't in. */
  picks: Picks | null
  why?: string
  silent?: Entry['muted']
  isIn: (number: number, c: Clip) => boolean
  /** Whether it's the one that's playing. */
  isOn: (number: number, c: Clip) => boolean
  onLook: (number: number, c: Clip) => void
  onClip: (number: number, c: Clip) => void
  onTitle: (number: number, c: Clip, title: string) => void
  onGame: () => void
}

/** One game and its clips. */
function Bunch({ number, picks, why, silent, isIn, isOn, onLook, onClip, onTitle, onGame }: BunchProps) {
  return (
    <>
      {number && (
        <label className="choice game">
          <input type="checkbox" checked={!!picks} onChange={onGame} />
          <b>Game {number}</b>
          {picks && (
            <span className="long">
              {picks.clips.filter((c) => isIn(picks.number, c)).length} of {picks.clips.length}
            </span>
          )}
        </label>
      )}
      {why && !picks && <p role="status">{why}</p>}
      {picks?.clips.map((c) => (
        <div key={c.id} className={isOn(picks.number, c) ? 'choice now' : 'choice'} onClick={(e) => (e.target as HTMLElement).matches('[type=checkbox]') || onLook(picks.number, c)}>
          <input type="checkbox" checked={isIn(picks.number, c)} onChange={() => onClip(picks.number, c)} aria-label={`Save ${clock(c.from)}`} />
          <button type="button" className="stamp" aria-pressed={isOn(picks.number, c)} aria-label={`Play ${clock(c.from)}`}>
            {clock(c.from)}
          </button>
          <input className="own-title" value={c.title} placeholder={picks.plain(c)} maxLength={60} aria-label={`Title for ${clock(c.from)}`} onFocus={() => onLook(picks.number, c)} onChange={(e) => onTitle(picks.number, c, e.target.value)} />
          {isMuted(picks.game, c, picks.start, silent) && <small className="muted">Muted</small>}
          <span className="long">{long(Math.round(secondsOf(c)))}</span>
        </div>
      ))}
    </>
  )
}
