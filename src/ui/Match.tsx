/** One match: the video, the bar, the clip you're on, and every fight on the right. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { add, clipsOf, remove, toRanges, trim, untrim, type Clip } from '../core/clips.ts'
import { toLink, type Entry } from '../core/link.ts'
import { sinceStart } from '../core/game.ts'
import { between, clock, neutral, outcome, type Names } from '../core/story.ts'
import { useTape } from '../tape/tape.ts'
import { Bar } from './Bar.tsx'
import { useGame, type Region } from './data.ts'
import { Fights } from './Fights.tsx'
import { markSeen, useKept, useSwitch } from './kept.ts'
import { letGo } from './letGo.ts'
import { doneBy, useNow } from './now.ts'
import { useFile, useYouTube } from './player.ts'
import { Save } from './Save.tsx'
import { useTick, type Ticker } from './ticker.ts'
import { Trim } from './Trim.tsx'
import { useCut } from './useCut.ts'
import { useEdits } from './useEdits.ts'
import { useKeys } from './useKeys.ts'

/** Phones and tablets have their own volume buttons, and iPhones ignore a page that tries to change the sound. */
const TOUCH = matchMedia('(hover: none) and (pointer: coarse)').matches

export interface Showing {
  title: string
  region?: Region
  bestOf?: 1 | 3
  /** The team that was already through. The other one stays unnamed until you press play. */
  holder?: string
  games: Entry[]
  /** Nobody told us the team names, so they can be typed in. */
  unnamed?: boolean
}

export function Match({ show }: { show: Showing }) {
  const [index, setIndex] = useState(0)
  const entry = show.games[index]!
  const loaded = useGame(entry.match)
  const game = loaded.state === 'ready' ? loaded.value : null

  const tape = useTape()
  const onTape = tape.state === 'ready' ? tape.tape.games.find((g) => g.match === entry.match) : undefined
  const file = onTape && tape.state === 'ready' ? tape.tape.url : null
  const start = onTape?.start ?? entry.start

  const [edits, onEdit] = useEdits(entry, game)
  const clips = useMemo(() => (game && edits ? clipsOf(game, edits) : []), [game, edits])
  const [won, setWon] = useState<Record<number, string>>({})

  const box = useRef<HTMLDivElement>(null)
  const element = useRef<HTMLVideoElement>(null)
  const firstPick = clips.find((c) => c.on) ?? clips[0]
  const youtube = useYouTube(box, entry.video, file || !game || !firstPick ? null : start + sinceStart(game, firstPick.from))
  const local = useFile(element, file)
  const player = file ? local : youtube
  const cut = useCut(game, clips, start, player, () => {
    if (!game) return
    markSeen(game.id)
    setWon((w) => ({ ...w, [index]: names[game.winner] }))
  })

  const [sound, setSound] = useKept('sound', '80')
  useEffect(() => {
    if (!TOUCH) player.volume(Number(sound))
  }, [sound, player.ready, file]) // eslint-disable-line react-hooks/exhaustive-deps

  // Names and results
  const [spoilers] = useSwitch('spoilers')
  const [typed, setTyped] = useKept(`names:${show.games[0]!.match}`, '')
  const names = useMemo(() => (show.unnamed ? swap(typed, entry.names, show.games[0]!.names) : entry.names), [show, typed, entry])
  const shown: Names = spoilers || cut.started || index > 0 || !show.holder ? names : names[0] === show.holder ? [names[0], 'The challenger'] : ['The challenger', names[1]]
  const { reached } = cut
  const label = useCallback((c: Clip) => (!game ? '' : spoilers || c.to <= reached ? outcome(game, c.part, names) : neutral(game, c.part)), [game, names, spoilers, reached])

  // Changing clips
  const clip = cut.clip ?? firstPick ?? null
  const moveEdge = (edge: 'from' | 'to', t: number, settled: boolean) => {
    if (!game || !clip) return
    const after = { id: clip.id, from: clip.from, to: clip.to }
    onEdit((e) => {
      const next = trim(game, e, clip, edge, t)
      const [from, to] = next.trims[clip.id] ?? next.own[clip.id] ?? [clip.from, clip.to]
      Object.assign(after, { from, to })
      return next
    })
    cut.moved(after, edge, settled)
  }
  const addClip = () => {
    if (!game || !edits) return
    const made = add(game, edits, cut.clock.get())
    onEdit(() => made.edits)
    cut.choose(made.id)
  }
  const [saving, setSaving] = useState<Clip[] | null>(null)

  // Going from game to game
  const [missing, setMissing] = useState(false)
  const [starting, setStarting] = useState(false)
  const goTo = (i: number, play = false) => {
    setMissing(i >= show.games.length)
    if (i >= show.games.length || i === index) return
    player.pause()
    cut.reset()
    setIndex(i)
    setStarting(play)
  }
  useEffect(() => {
    if (!starting || game?.id !== entry.match || !firstPick || !player.ready) return
    setStarting(false)
    cut.open(firstPick)
  }) // Runs until the next game's record is in, once.

  const stage = useRef<HTMLDivElement>(null)
  const [filled, setFilled] = useState(false)
  useEffect(() => {
    const changed = () => setFilled(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [])
  const full = () => void (document.fullscreenElement ? document.exitFullscreen() : stage.current?.requestFullscreen?.())

  const here = () => cut.clock.get()
  useKeys(
    {
      ' ': cut.toggle,
      k: cut.toggle,
      arrowright: () => cut.step(1),
      arrowleft: () => cut.step(-1),
      ',': () => cut.scrub(here() - 1, true),
      '.': () => cut.scrub(here() + 1, true),
      i: () => moveEdge('from', here(), true),
      o: () => moveEdge('to', here(), true),
      n: addClip,
      f: full,
    },
    !!game && player.ready,
  )

  // Some phones only start a video from a tap on the video itself, so the first press of our button does nothing there.
  const asleep = cut.started && !cut.done && player.state === 'waiting' && !player.error
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    if (!asleep) return
    const timer = setTimeout(() => setStuck(true), 2500)
    return () => {
      clearTimeout(timer)
      setStuck(false)
    }
  }, [asleep])

  const last = index === show.games.length - 1
  const link = () => {
    const games = show.games.map((g, i) => (i === index ? { ...g, names, clips: toRanges(clips) } : g))
    return `${location.origin}${location.pathname}#${toLink(games, show.title)}`
  }

  return (
    <main className="match">
      <div className="work">
        <div className={cut.playing ? 'stage' : 'stage still'} ref={stage}>
          <div className="screen">
            {file ? <video ref={element} className="video" playsInline onClick={cut.toggle} /> : <div className="video" ref={box} />}
            {player.error && (
              <p className="blocked" role="alert">
                {player.error} {!file && <a href={`https://www.youtube.com/watch?v=${entry.video}`}>Watch it on YouTube</a>}
              </p>
            )}
          </div>
          <div className="under">
            {game ? <Bar game={game} clips={clips} current={clip?.id ?? null} ticker={cut.clock} label={label} onScrub={cut.scrub} /> : <div className="bar" />}
            <p className="line" aria-live="polite">
              {game && <Time ticker={cut.clock} of={game.length} />}
              <span>
                {loaded.state === 'failed' ? (
                  loaded.why
                ) : missing ? (
                  `There was no game ${show.games.length + 1}.`
                ) : cut.done ? (
                  <EndLine show={show} won={won} index={index} last={last} winner={game ? names[game.winner] : ''} />
                ) : stuck ? (
                  'Tap the video to start it.'
                ) : game ? (
                  <Line {...{ game, clips, names, cut }} />
                ) : (
                  'Loading the match.'
                )}
              </span>
            </p>
            <div className="controls" onClick={letGo} onPointerUp={letGo}>
              {cut.done && !last ? (
                <button className="main" onClick={() => goTo(index + 1, true)}>
                  Next game
                </button>
              ) : (
                <button className="main" onClick={cut.toggle} disabled={!game || !player.ready} title="Space">
                  {cut.playing ? 'Pause' : 'Play'}
                </button>
              )}
              <button onClick={() => cut.step(-1)} disabled={!game} title="Left arrow">
                Back
              </button>
              <button onClick={() => cut.step(1)} disabled={!game} title="Right arrow">
                Next fight
              </button>
              <button onClick={addClip} disabled={!game} title="N">
                New clip
              </button>
              {!TOUCH && (
                <label className="volume">
                  <span>Sound</span>
                  <input type="range" min={0} max={100} step={5} value={Number(sound)} onChange={(e) => setSound(e.target.value)} />
                </label>
              )}
              {document.fullscreenEnabled && (
                <button onClick={full} title="F">
                  {filled ? 'Leave full screen' : 'Full screen'}
                </button>
              )}
            </div>
          </div>
        </div>
        {game && clip && (
          <Trim
            game={game}
            clip={clip}
            ticker={cut.clock}
            label={label(clip)}
            onMove={moveEdge}
            onScrub={cut.scrub}
            onPlay={() => cut.open(clip, true)}
            onUndo={() => onEdit((e) => (clip.own ? remove(e, clip.id) : untrim(e, clip.id)))}
            onSave={() => setSaving([clip])}
          />
        )}
      </div>

      <aside>
        <Fights
          {...{ show, index, game, edits, onEdit, clips, label, names: show.unnamed ? names : shown, length: cut.length }}
          current={clip?.id ?? null}
          onGame={goTo}
          onNames={show.unnamed ? (n) => setTyped(JSON.stringify(entry.names[0] === show.games[0]!.names[0] ? n : [n[1], n[0]])) : undefined}
          onOpen={(c) => cut.open(c)}
        >
          <button className="main" disabled={!clips.some((c) => c.on)} onClick={() => setSaving(clips.filter((c) => c.on))}>
            Save clips
          </button>
          {entry.video && <CopyLink link={link} />}
        </Fights>
      </aside>

      {saving && game && <Save {...{ show, entry, index, game, start, label }} clips={saving} onClose={() => setSaving(null)} />}
    </main>
  )
}

/** Typed names, the right way round for this game. Teams can swap sides between games. */
function swap(typed: string, here: Names, first: Names): Names {
  try {
    const n = JSON.parse(typed || 'null') as unknown
    if (!Array.isArray(n) || n.length !== 2 || !n.every((x) => typeof x === 'string')) return here
    const [a, b] = n as [string, string]
    return here[0] === first[0] ? [a, b] : [b, a]
  } catch {
    return here
  }
}

function Time({ ticker, of }: { ticker: Ticker; of: number }) {
  return (
    <span className="time">
      {clock(useTick(ticker))} / {clock(of)}
    </span>
  )
}

/** What you skipped to get here. Before you start, when you'd be done. */
function Line({ game, clips, names, cut }: { game: NonNullable<Parameters<typeof between>[0]>; clips: Clip[]; names: Names; cut: ReturnType<typeof useCut> }) {
  const now = useNow()
  if (!cut.started) return cut.length ? <>Done by {doneBy(now, cut.length)}.</> : <>Tick a fight on the card.</>
  const picked = clips.filter((c) => c.on)
  const i = picked.findIndex((c) => c.id === cut.clip?.id)
  if (cut.alone || i < 0) return null
  const { when, facts } = between(game, i ? picked[i - 1]!.to : 0, picked[i]!.from, names)
  if (!facts.length) return null
  return (
    <>
      <b>{when}:</b> {facts.join('. ')}.
    </>
  )
}

function EndLine({ show, won, index, last, winner }: { show: Showing; won: Record<number, string>; index: number; last: boolean; winner: string }) {
  if (!last) return <b>{`${winner} won game ${index + 1}.`}</b>
  // Without real names there's no telling who switched sides.
  const names = show.unnamed ? [] : Object.values(won)
  const tally = [...new Set(names)].map((n) => ({ n, w: names.filter((x) => x === n).length })).sort((a, b) => b.w - a.w)
  // Someone who skipped a game hasn't seen who won it, so don't add them up.
  if (show.games.length === 1 || names.length < show.games.length || !tally[0]) return <b>{winner} won.</b>
  return <b>{`${tally[0].n} won ${tally[0].w}-${tally[1]?.w ?? 0}.`}</b>
}

function CopyLink({ link }: { link: () => string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link())
    } catch {
      window.prompt('Copy this link', link())
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return <button onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
}
