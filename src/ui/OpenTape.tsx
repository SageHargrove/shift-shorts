/** Opens a recording of the show from this computer, and lists the matches in it. */
import { useRef, useState } from 'react'
import { clock } from '../core/story.ts'
import type { Unread } from '../tape/find.ts'
import { startOf } from '../tape/find.ts'
import { closeTape, openTape, placeGame, useTape, type Tape } from '../tape/tape.ts'
import { fetchGame, useShows, type Round, type Show } from './data.ts'

const VIDEOS = 'video/*,.mkv,.ts,.m2ts,.flv'

/** Matches from the rack that are in this recording, and the games in it that aren't on the rack. */
export function useMatches(tape: Tape | null): { rounds: { show: Show; round: Round }[]; others: number[] } {
  const shows = useShows()
  if (!tape || shows.state === 'loading') return { rounds: [], others: [] }
  const found = tape.games.map((g) => g.match)
  const rounds = (shows.state === 'ready' ? shows.value : [])
    .flatMap((show) => show.rounds.map((round) => ({ show, round })))
    .filter(({ round }) => round.games.some((g) => found.includes(g.match)))
  const known = new Set(rounds.flatMap(({ round }) => round.games.map((g) => g.match)))
  return { rounds, others: found.filter((m) => !known.has(m)) }
}

export function OpenTape({ children }: { children?: React.ReactNode }) {
  const now = useTape()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const open = (file: File | undefined) => file && void openTape(file, fetchGame)
  const [fetching, setFetching] = useState(false)
  const sample = async () => {
    setFetching(true)
    const video = await fetch('./sample.mp4').then((r) => (r.ok ? r.blob() : null), () => null)
    setFetching(false)
    if (video) open(new File([video], 'Sample recording.mp4', { type: 'video/mp4' }))
  }
  const tape = now.state === 'ready' ? now.tape : null
  const { rounds, others } = useMatches(tape)
  const any = !!tape && tape.games.length + tape.unread.length > 0

  return (
    <div
      className={over ? 'drop over' : 'drop'}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        open(e.dataTransfer.files[0])
      }}
    >
      {now.state === 'reading' ? (
        <>
          <p>Looking for games in {now.name}</p>
          <progress value={now.done} aria-label="How far it has looked" />
          <button onClick={closeTape}>Stop</button>
        </>
      ) : (
        <>
          {!tape && children}
          {tape && !any && (
            <p>
              There's no game clock in {tape.file.name}. You can <a href="#/any?hand">line it up by hand</a>.
            </p>
          )}
          {tape && any && <p>In {tape.file.name}:</p>}
          {tape && any && (
            <ul className="found">
              {rounds.map(({ show, round }) => (
                <li key={`${show.id}/${round.id}`}>
                  <a className="button main" href={`#/shift/${show.id}/${round.id}`}>
                    {show.name}, {round.region} {round.stage.toLowerCase()}
                  </a>
                </li>
              ))}
              {others.length > 0 && (
                <li>
                  <a className="button main" href="#/tape">
                    {others.length === 1 ? `Match ${others[0]}` : `${others.length} other games`}
                  </a>
                </li>
              )}
              {tape.unread.map((u) => (
                <li key={u.looks[0]!.at}>
                  <NumberFor game={u} />
                </li>
              ))}
            </ul>
          )}
          {now.state === 'failed' && (
            <p className="bad" role="alert">
              {now.why}
            </p>
          )}
          <button className={tape ? '' : 'main'} onClick={() => input.current?.click()}>
            {tape ? 'Open another' : 'Open a recording'}
          </button>
          {!tape && (
            <p>
              Don't have one here?{' '}
              <button className="link" onClick={sample} disabled={fetching}>
                {fetching ? 'Getting the sample' : 'Try the sample'}
              </button>
            </p>
          )}
        </>
      )}
      <input
        ref={input}
        type="file"
        accept={VIDEOS}
        hidden
        onChange={(e) => {
          open(e.target.files?.[0])
          e.target.value = ''
        }}
      />
    </div>
  )
}

/** The clock could be read but the match number couldn't, so it has to be typed. */
function NumberFor({ game: unread }: { game: Unread }) {
  const [bad, setBad] = useState('')
  const id = `n-${Math.round(unread.looks[0]!.at)}`
  const add = async (form: FormData) => {
    const match = Number(String(form.get('match')).replace(/\D/g, ''))
    try {
      const looks = unread.looks as Parameters<typeof startOf>[1]
      const start = startOf(await fetchGame(match), looks, looks.at(-1)!.at)
      if (start === null) return setBad(`Match ${match} doesn't fit the clock in this video.`)
      placeGame({ match, start }, unread)
    } catch (e) {
      setBad((e as Error).message)
    }
  }
  return (
    <form className="field" action={add}>
      <label htmlFor={id}>There's a game at {clock(unread.looks[0]!.at)}, but its number is too blurry. Type it:</label>
      <div className="row">
        <input id={id} name="match" inputMode="numeric" placeholder="155670384" required />
        <button>Add</button>
      </div>
      {bad && (
        <p className="bad" role="alert">
          {bad}
        </p>
      )}
    </form>
  )
}
