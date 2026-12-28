/** A match that isn't on the rack: from a recording, or from a video online with one look at the clock. */
import { useMemo, useRef, useState } from 'react'
import { sinceStart } from '../core/game.ts'
import { parseClock, startFrom, toLink, videoId, SIDE_NAMES, type Entry } from '../core/link.ts'
import { clock } from '../core/story.ts'
import { placeGame, useTape } from '../tape/tape.ts'
import { useGame } from './data.ts'
import { OpenTape } from './OpenTape.tsx'
import { useFile, useOnline } from './player.ts'

export function Any({ hash }: { hash: string }) {
  const tape = useTape()
  const byHand = /[?&](hand|match=(\d*))/.exec(hash)
  const file = byHand && tape.state === 'ready' ? tape.tape.url : null
  return (
    <main className="any">
      <h1>Any other match</h1>
      {file ? (
        <LineUp file={file} match={byHand?.[2] ?? ''} />
      ) : (
        <>
          <section>
            <h2>From a recording</h2>
            <OpenTape>
              <p>Finds the games by itself. Nothing gets uploaded.</p>
            </OpenTape>
          </section>
          <section>
            <h2>From YouTube or Twitch</h2>
            <LineUp file={null} match="" />
          </section>
        </>
      )}
    </main>
  )
}

/** Which second of the video the game starts at, worked out from one look at the clock. */
function LineUp({ file, match: known }: { file: string | null; match: string }) {
  const [address, setAddress] = useState('')
  const [number, setNumber] = useState(known)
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
  const element = useRef<HTMLVideoElement>(null)
  const online = useOnline(box, video ?? '', 0, !!file || !video)
  const local = useFile(element, file)
  const player = file ? local : online

  const onScreen = parseClock(reading)
  const start = game && seenAt !== null && onScreen !== null && onScreen <= game.length ? startFrom(game, seenAt, onScreen) : null
  const entry: Entry | null = video && game && start !== null ? { match: game.id, video, start, names: [left.trim() || SIDE_NAMES[0], right.trim() || SIDE_NAMES[1]] } : null
  const all = entry ? [...games.filter((g) => g.match !== entry.match), entry] : games

  // Somewhere near the end, so a pause that was missed would show.
  const test = useMemo(() => game && ([...game.deaths].reverse().find((d) => d.t < game.length - 60) ?? game.deaths[0])?.t, [game])

  const add = () => {
    setGames(all)
    setNumber('')
    setReading('')
    setSeenAt(null)
    setChecked(false)
  }

  return (
    <div className="bench">
      <form onSubmit={(e) => e.preventDefault()}>
        {!file && <Field label="Link to the video" value={address} onChange={setAddress} placeholder="https://www.youtube.com/watch?v=" bad={address && !video ? "That isn't a video on YouTube or Twitch." : ''} />}
        <Field
          label="Match number"
          value={number}
          onChange={setNumber}
          placeholder="155670384"
          hint="Bottom right corner of the show's screen."
          bad={number && !match ? 'Numbers only.' : match && loaded.state === 'failed' ? loaded.why : ''}
          good={game ? `Found it, ${clock(game.length)} long.` : match && loaded.state === 'loading' ? 'Looking it up.' : ''}
        />
        {!file && (
          <div className="pair">
            <Field label="Left team" value={left} onChange={setLeft} placeholder={SIDE_NAMES[0]} />
            <Field label="Right team" value={right} onChange={setRight} placeholder={SIDE_NAMES[1]} />
          </div>
        )}

        <fieldset disabled={!game || !player.ready}>
          <legend>Line up the clock</legend>
          <p>Play until the game clock shows, then press Stop here.</p>
          <div className="row">
            <button type="button" onClick={() => player.play(Math.max(0, player.time() - 60))}>
              Back 1 min
            </button>
            <button type="button" onClick={() => player.play(player.time() + 300)}>
              Skip 5 min
            </button>
            <button
              type="button"
              className="main"
              onClick={() => {
                player.pause()
                setSeenAt(player.time())
                setChecked(false)
              }}
            >
              Stop here
            </button>
          </div>
          {seenAt !== null && (
            <Field
              label="The clock says"
              value={reading}
              onChange={setReading}
              placeholder="7:15"
              bad={reading && onScreen === null ? 'Type it like 7:15.' : game && onScreen !== null && onScreen > game.length ? 'This match was over by then. Check the match number.' : ''}
            />
          )}
          {game && start !== null && test != null && (
            <div className="row">
              <button
                type="button"
                onClick={() => {
                  player.play(Math.max(0, start + sinceStart(game, test) - 2))
                  setChecked(true)
                }}
              >
                Check it
              </button>
              {checked && <p>The clock should say {clock(test - 2)}, and someone dies two seconds later.</p>}
            </div>
          )}
        </fieldset>

        {file && game && start !== null && (
          <a className="button main" href="#/tape" onClick={() => placeGame({ match: game.id, start })}>
            Show the fights
          </a>
        )}
        {!file && all.length > 0 && (
          <div className="row">
            <a className="button main" href={`#${toLink(all)}`}>
              Show the fights
            </a>
            <button type="button" onClick={add} disabled={!entry}>
              Add another game
            </button>
            {all.length > 1 && <p>{all.length} games</p>}
          </div>
        )}
      </form>

      <div className="screen">
        {file ? <video ref={element} className="video" controls playsInline /> : <div className="video" ref={box} />}
        {!file && !video && <p className="blocked">Your video shows up here.</p>}
        {player.error && (
          <p className="blocked" role="alert">
            {player.error}
          </p>
        )}
      </div>
    </div>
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
