/** Makes a cut of any match that is on YouTube: the video, the match number, and one look at the clock. */
import { useMemo, useRef, useState } from 'react'
import { cut } from '../core/cut.ts'
import { parseClock, startFrom, toLink, videoId, type Entry } from '../core/link.ts'
import { sinceStart } from '../core/game.ts'
import { lengthOf, stops } from '../core/playback.ts'
import { clock } from '../core/story.ts'
import { useGame } from './data.ts'
import { usePlayer } from './player.ts'

export function Maker() {
  const [address, setAddress] = useState('')
  const [number, setNumber] = useState('')
  const [left, setLeft] = useState('')
  const [right, setRight] = useState('')
  const [reading, setReading] = useState('')
  const [seenAt, setSeenAt] = useState<number | null>(null)
  const [checked, setChecked] = useState(false)
  const [games, setGames] = useState<Entry[]>([])

  const video = videoId(address)
  const match = /^\s*(\d{5,12})\s*$/.exec(number)?.[1] ?? null
  const loaded = useGame(match ? Number(match) : null)
  const game = match && loaded.state === 'ready' ? loaded.value : null

  const box = useRef<HTMLDivElement>(null)
  const player = usePlayer(box, video ? { video, at: 0 } : null)

  const onScreen = parseClock(reading)
  const start = game && seenAt !== null && onScreen !== null && onScreen <= game.length ? startFrom(game, seenAt, onScreen) : null
  const entry: Entry | null =
    video && game && start !== null
      ? { match: game.id, video, start, names: [left.trim() || 'Hidden King', right.trim() || 'Archmother'] }
      : null

  // Somewhere near the end, so a pause that was missed would show.
  const test = useMemo(() => {
    if (!game) return null
    const f = [...game.deaths].reverse().find((d) => d.t < game.length - 60) ?? game.deaths[0]
    return f ? f.t : null
  }, [game])

  const look = () => {
    player.pause()
    setSeenAt(player.time())
    setChecked(false)
  }
  const tryIt = () => {
    if (!video || !game || start === null || test === null) return
    player.play(video, Math.max(0, start + sinceStart(game, test) - 2))
    setChecked(true)
  }
  const jump = (by: number) => video && player.play(video, Math.max(0, player.time() + by))

  const add = () => {
    if (!entry) return
    setGames([...games.filter((g) => g.match !== entry.match), entry])
    setNumber('')
    setReading('')
    setSeenAt(null)
    setChecked(false)
  }

  const all = entry ? [...games.filter((g) => g.match !== entry.match), entry] : games
  const minutes = game ? Math.round(lengthOf(stops(game, cut(game, 10), 0)) / 60) : 0

  return (
    <main className="maker">
      <header>
        <h1>Make a cut of any match</h1>
        <p>Works for any Deadlock match that's on YouTube with the game clock showing. You need the video, the match number, and one look at the clock.</p>
      </header>

      <div className="bench">
        <form onSubmit={(e) => e.preventDefault()}>
          <Field label="YouTube link" value={address} onChange={setAddress} placeholder="https://www.youtube.com/watch?v=" bad={address && !video ? "That doesn't look like a YouTube video." : ''} />
          <Field
            label="Match number"
            value={number}
            onChange={setNumber}
            placeholder="155670384"
            hint="Night Shift shows it in the bottom right corner."
            bad={number && !match ? 'Match numbers are all digits.' : match && loaded.state === 'failed' ? loaded.why : ''}
            good={game ? `Found it. ${clock(game.length)} long, so about ${minutes} minutes cut.` : match && loaded.state === 'loading' ? 'Looking it up.' : ''}
          />
          <div className="pair">
            <Field label="Team on the left" value={left} onChange={setLeft} placeholder="Hidden King" />
            <Field label="Team on the right" value={right} onChange={setRight} placeholder="Archmother" />
          </div>

          <fieldset disabled={!video || !game || !player.ready}>
            <legend>Line up the clock</legend>
            <p>Play the video until the game clock is on screen. Stop there and type what it says.</p>
            <div className="row">
              <button type="button" onClick={() => jump(-60)}>
                Back a minute
              </button>
              <button type="button" onClick={() => jump(300)}>
                Skip 5 minutes
              </button>
              <button type="button" className="main" onClick={look}>
                Stop here
              </button>
            </div>
            {seenAt !== null && (
              <Field
                label="The game clock says"
                value={reading}
                onChange={setReading}
                placeholder="7:15"
                bad={reading && onScreen === null ? 'Type it like 7:15.' : game && onScreen !== null && onScreen > game.length ? `This match only lasted ${clock(game.length)}. Check the match number.` : ''}
              />
            )}
            {start !== null && test !== null && (
              <div className="row">
                <button type="button" onClick={tryIt}>
                  Check it
                </button>
                {checked && <p>The clock on screen should read about {clock(test - 2)}, and someone dies two seconds later. If it's off, stop and read the clock again.</p>}
              </div>
            )}
          </fieldset>

          {all.length > 0 && (
            <div className="done">
              <p>
                {all.length === 1 ? 'Your cut is ready.' : `Your cut has ${all.length} games.`} The link holds everything, so you can post it anywhere.
              </p>
              <div className="row">
                <a className="button main" href={`#${toLink(all)}`}>
                  Watch the cut
                </a>
                <button type="button" onClick={add} disabled={!entry}>
                  Add another game
                </button>
              </div>
            </div>
          )}
        </form>

        <div className="screen">
          <div className="video" ref={box} />
          {!video && <p className="blocked">Your video shows up here.</p>}
          {player.error && (
            <p className="blocked" role="alert">
              {player.error}
            </p>
          )}
        </div>
      </div>
    </main>
  )
}

interface FieldProps {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  hint?: string
  bad?: string
  good?: string
}

function Field({ label, value, onChange, placeholder, hint, bad, good }: FieldProps) {
  const id = `f-${label.replace(/\W+/g, '-').toLowerCase()}`
  const note = bad || good || hint
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} value={value} placeholder={placeholder} autoComplete="off" onChange={(e) => onChange(e.target.value)} aria-invalid={bad ? true : undefined} aria-describedby={note ? `${id}-note` : undefined} />
      {note && (
        <p id={`${id}-note`} className={bad ? 'bad' : 'hint'} role={bad ? 'alert' : undefined}>
          {note}
        </p>
      )}
    </div>
  )
}
