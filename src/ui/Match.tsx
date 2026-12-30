/** One match: the video, the bar, the clip you're on, and every fight on the right. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { add, clipsOf, remove, toRanges, trim, untrim, within, type Clip } from '../core/clips.ts'
import { isTwitch, startFrom, toLink, type Entry } from '../core/link.ts'
import { sinceStart } from '../core/game.ts'
import { stretches } from '../core/playback.ts'
import { clock, neutral, outcome, type Names } from '../core/story.ts'
import { useTape } from '../tape/tape.ts'
import { Bar } from './Bar.tsx'
import { Check, Readbar } from './Check.tsx'
import { fetchGame, useGame, type Region } from './data.ts'
import { Fights } from './Fights.tsx'
import { Icon } from './Icon.tsx'
import { kept, markSeen, useKept, useSwitch } from './kept.ts'
import { letGo } from './letGo.ts'
import { lineUpName, onTwitch } from './places.ts'
import { useFile, useOnline } from './player.ts'
import { Save } from './Save.tsx'
import { useTick, type Ticker } from './ticker.ts'
import { TOUCH } from './touch.ts'
import { Trim } from './Trim.tsx'
import { useCut } from './useCut.ts'
import { savedEdits, useEdits } from './useEdits.ts'
import { useKeys } from './useKeys.ts'
import { guessed, useReading } from './useReading.ts'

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
  // What you typed in only counts while our own list can't say.
  const [said, setSaid] = useKept(lineUpName(entry), '')
  const start = onTape?.start ?? (entry.about && said ? Number(said) : entry.start)
  const unsure = !file && !!entry.about && !said

  /** Twitch took the sound out of part of it. */
  const muted = useCallback(
    (c: Clip) => !file && !!game && !!entry.muted?.length && stretches(game, c, start).some((s) => entry.muted!.some((m) => Math.min(s.to, m.to) - Math.max(s.from, m.from) > 0.5)),
    [file, game, entry, start],
  )

  const { edits, change: onEdit, undo, redo } = useEdits(entry, game)
  const length = file && tape.state === 'ready' ? tape.tape.length : Infinity
  const clips = useMemo(() => (game && edits ? within(game, clipsOf(game, edits), start, length) : []), [game, edits, start, length])

  const box = useRef<HTMLDivElement>(null)
  const screen = useRef<HTMLDivElement>(null)
  const element = useRef<HTMLVideoElement>(null)
  const firstPick = clips.find((c) => c.on) ?? clips.find((c) => !c.missing) ?? clips[0]
  const online = useOnline(box, entry.video, game && firstPick ? start + sinceStart(game, firstPick.from) : null, !!file)
  const local = useFile(element, file)
  const player = file ? local : online
  const clockReader = useReading(player, screen)
  /** What the video does once the next game's record is in. It's often the same video, so it has to be moved there. */
  const [next, setNext] = useState<'play' | 'show' | null>(null)
  const cut = useCut(
    game,
    clips,
    start,
    player,
    () => game && markSeen(game.id),
    clockReader.reading || !!next,
  )

  const [sound, setSound] = useKept('sound', '80')
  useEffect(() => {
    if (!TOUCH) player.volume(Number(sound))
  }, [sound, player.ready, file]) // eslint-disable-line react-hooks/exhaustive-deps
  const silent = sound === '0'
  const loud = useRef('80')
  const mute = () => {
    if (!silent) loud.current = sound
    setSound(silent ? loud.current : '0')
  }

  // Names and results
  const [spoilers] = useSwitch('spoilers')
  const [typed, setTyped] = useKept(`names:${show.games[0]!.match}`, '')
  const names = useMemo(() => (show.unnamed ? swap(typed, entry.names, show.games[0]!.names) : entry.names), [show, typed, entry])
  const shown: Names = spoilers || cut.started || index > 0 || !show.holder ? names : names[0] === show.holder ? [names[0], 'The challenger'] : ['The challenger', names[1]]
  const { reached } = cut
  /** You asked for spoilers, or have seen how it went. */
  const known = useCallback((c: Clip) => spoilers || c.to <= reached, [spoilers, reached])
  const label = useCallback((c: Clip) => (!game ? '' : known(c) ? outcome(game, c.part, names) : neutral(game, c.part)), [game, names, known])

  // Changing clips
  const clip = cut.clip ?? firstPick ?? null
  const midway = useRef(false)
  const moveEdge = (edge: 'from' | 'to', t: number, settled: boolean) => {
    if (!game || !edits || !clip) return
    const next = trim(game, edits, clip, edge, t)
    onEdit(() => next, midway.current)
    midway.current = !settled
    const [from, to] = (clip.own ? next.own : next.trims)[clip.id]!
    cut.moved({ id: clip.id, from, to }, edge, settled)
  }
  const addClip = () => {
    if (!game || !edits) return
    const made = add(game, edits, cut.clock.get())
    onEdit(() => made.edits)
    cut.choose(made.id)
  }
  const [saving, setSaving] = useState<Clip[] | null>(null)

  /** Says whether it worked. Either way the clip you were on is up again, in its right place if that's known now. */
  const readClock = async () => {
    const all = await clockReader.read(() => guessed(show.games))
    if (game && clip) cut.show(clip, Number(kept(lineUpName(entry)) ?? start))
    return all
  }

  // Going from game to game
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    if (!missing) return
    const timer = setTimeout(() => setMissing(false), 4000)
    return () => clearTimeout(timer)
  }, [missing])
  const goTo = (i: number, play = next === 'play' || cut.wanted()) => {
    setMissing(i >= show.games.length)
    if (i >= show.games.length || i === index) return
    // A video that never started would start from being moved. Pressing play takes that one to the right place anyway.
    const started = player.state === 'paused' || player.state === 'ended'
    player.pause()
    cut.reset()
    setIndex(i)
    setNext(play ? 'play' : started ? 'show' : null)
  }
  useEffect(() => {
    if (!next || game?.id !== entry.match || !firstPick || !player.ready) return
    setNext(null)
    if (next === 'play') cut.open(firstPick)
    else cut.show(firstPick)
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
      ...(TOUCH ? {} : { m: mute }),
      'ctrl+z': undo,
      'ctrl+y': redo,
      'ctrl+shift+z': redo,
    },
    !!game && player.ready && !clockReader.reading,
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
  const message =
    loaded.state === 'failed'
      ? loaded.why
      : missing
        ? `There was no game ${show.games.length + 1}.`
        : stuck
          ? 'Tap the video to start it.'
          : game
            ? ''
            : 'Loading the match.'
  /** Every game with its picks, the ones you haven't opened too. */
  const link = async () => {
    const games = await Promise.all(
      show.games.map(async (g) => {
        const record = await fetchGame(g.match)
        return { ...g, ...(isTwitch(g.video) && onTwitch(g)), ...g.lasting, clips: toRanges(clipsOf(record, savedEdits(g, record))) }
      }),
    )
    return `${location.origin}${location.pathname}#${toLink(games, show.title)}`
  }

  return (
    <main className="match">
      <div className="work">
        <div className="stage" ref={stage}>
          <div className={clockReader.reading ? 'screen reading' : 'screen'} ref={screen}>
            {/* Behind the video, so it's only there until YouTube or Twitch draws over it. */}
            {!file && <p className="loading">Loading the video.</p>}
            {file ? <video ref={element} className="video" playsInline onClick={cut.toggle} /> : <div className="video" ref={box} />}
            {player.error && (
              <p className="blocked" role="alert">
                {player.error}{' '}
                {!file && (isTwitch(entry.video) ? <a href={`https://www.twitch.tv/videos/${entry.video.slice(1)}`}>Watch it on Twitch</a> : <a href={`https://www.youtube.com/watch?v=${entry.video}`}>Watch it on YouTube</a>)}
              </p>
            )}
          </div>
          {clockReader.reading && <Readbar onStop={clockReader.stop} />}
          <div className="under">
            {unsure && game && (
              <Check
                game={game}
                failed={clockReader.failed}
                onRead={() => void readClock()}
                onPause={player.pause}
                onSay={(t) => {
                  setSaid(String(startFrom(game, player.time(), t)))
                  cut.clock.set(t)
                }}
              />
            )}
            <div className="controls" onClick={letGo} onPointerUp={letGo}>
              {game ? <Time ticker={cut.clock} of={game.length} /> : <span className="time" />}
              <div className="transport">
                <button onClick={() => cut.step(-1)} disabled={!game} title="Left arrow" aria-label="Previous fight">
                  <Icon name="previous" size={24} />
                </button>
                <button onClick={() => cut.scrub(here() - 1, true)} disabled={!game} title="," aria-label="Back 1 second">
                  −1 s
                </button>
                {cut.done && !last ? (
                  <button className="main" onClick={() => goTo(index + 1, true)}>
                    Next game
                  </button>
                ) : (
                  <button className="play" onClick={cut.toggle} disabled={!game || !player.ready} title="Space" aria-label={cut.playing ? 'Pause' : 'Play'}>
                    <Icon name={cut.playing ? 'pause' : 'play'} size={26} />
                  </button>
                )}
                <button onClick={() => cut.scrub(here() + 1, true)} disabled={!game} title="." aria-label="Forward 1 second">
                  +1 s
                </button>
                <button onClick={() => cut.step(1)} disabled={!game} title="Right arrow" aria-label="Next fight">
                  <Icon name="next" size={24} />
                </button>
              </div>
              <div className="tools">
                <button onClick={addClip} disabled={!game} title="N">
                  <Icon name="add" size={18} />
                  New clip
                </button>
                {!TOUCH && (
                  <div className="volume">
                    <button className="square" onClick={mute} title="M" aria-label={silent ? 'Sound on' : 'Sound off'}>
                      <Icon name={silent ? 'silent' : 'sound'} />
                    </button>
                    <input type="range" min={0} max={100} step={5} value={Number(sound)} onChange={(e) => setSound(e.target.value)} aria-label="Sound" />
                  </div>
                )}
                {document.fullscreenEnabled && (
                  <button className="square" onClick={full} title="F" aria-label={filled ? 'Leave full screen' : 'Full screen'}>
                    <Icon name={filled ? 'small' : 'big'} />
                  </button>
                )}
              </div>
            </div>
            {game ? <Bar game={game} clips={clips} current={clip?.id ?? null} ticker={cut.clock} label={label} onScrub={cut.scrub} /> : <div className="bar" />}
            <p className="line" role="status">
              {message}
            </p>
          </div>
        </div>
        {game && clip && (
          <Trim
            game={game}
            clip={clip}
            ticker={cut.clock}
            onMove={moveEdge}
            onScrub={cut.scrub}
            onPlay={() => cut.open(clip, true)}
            onReset={() => onEdit((e) => (clip.own ? remove(e, clip.id) : untrim(e, clip.id)))}
            onSave={() => setSaving([clip])}
            known={known(clip)}
          />
        )}
      </div>

      <aside>
        <Fights
          {...{ show, index, game, edits, onEdit, clips, label, known, muted, names: show.unnamed ? names : shown, length: cut.length }}
          current={clip?.id ?? null}
          onGame={(i) => goTo(i)}
          onNames={show.unnamed ? (n) => setTyped(JSON.stringify(entry.names[0] === show.games[0]!.names[0] ? n : [n[1], n[0]])) : undefined}
          onOpen={(c) => {
            cut.open(c)
            // On small screens the list is far below the picture.
            screen.current?.scrollIntoView({ block: 'nearest' })
          }}
        >
          {entry.video && !unsure && <CopyLink link={link} />}
          <button className="main" disabled={!clips.some((c) => c.on)} onClick={() => setSaving(clips.filter((c) => c.on))}>
            <Icon name="save" />
            Save clips
          </button>
        </Fights>
      </aside>

      {saving && game && (
        <Save
          {...{ show, index, label, muted }}
          game={game}
          clips={saving}
          onClose={() => setSaving(null)}
          onRead={async () => {
            setSaving(null)
            if (await readClock()) setSaving(saving)
          }}
        />
      )}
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
      <b>{clock(useTick(ticker))}</b> / {clock(of)}
    </span>
  )
}

function CopyLink({ link }: { link: () => Promise<string> }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    const text = await link()
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      window.prompt('Copy this link', text)
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <button onClick={copy}>
      <Icon name="link" />
      {copied ? 'Copied' : 'Copy link'}
    </button>
  )
}
