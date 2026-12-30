/** Opens a recording of the show from this computer, and lists the matches in it. */
import { useRef, useState } from 'react'
import { clock } from '../core/story.ts'
import type { Unread } from '../tape/find.ts'
import { byClock, startOf } from '../tape/find.ts'
import { useFolder } from '../tape/folder.ts'
import { closeTape, openTape, placeByHand, placeGame, useTape, type Tape } from '../tape/tape.ts'
import { ConnectFolder } from './Folder.tsx'
import { fetchGame, holdBare, useShows, type Round, type Show } from './data.ts'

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
  const asleep = useFolder().state === 'asleep'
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
              No game clock found in {tape.file.name}. <a href="#/any?hand">Line it up by hand</a>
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
                    {others.length > 1 ? `${others.length} other games` : others[0]! > 0 ? `Match ${others[0]}` : `The game at ${clock(-others[0]!)}`}
                  </a>
                </li>
              )}
              {tape.unread.map(
                (u) =>
                  !u.byHand && (
                    <li key={u.looks[0]!.at}>
                      <NumberFor game={u} />
                    </li>
                  ),
              )}
            </ul>
          )}
          {now.state === 'failed' && (
            <p className="bad" role="alert">
              {now.why}
            </p>
          )}
          <div className="row">
            {asleep && <ConnectFolder />}
            <button className={tape || asleep ? '' : 'main'} onClick={() => input.current?.click()}>
              {tape ? 'Open another' : 'Open a recording'}
            </button>
            {!asleep && <ConnectFolder />}
          </div>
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

/** The clock could be read but there's no record for the match number, so someone has to check it or wait. */
function NumberFor({ game: unread }: { game: Unread }) {
  const [bad, setBad] = useState('')
  const id = `n-${Math.round(unread.looks[0]!.at)}`
  const add = async (form: FormData) => {
    const match = Number(String(form.get('match')).replace(/\D/g, ''))
    try {
      const start = startOf(await fetchGame(match), unread.looks, unread.looks.at(-1)!.at)
      if (start === null) return setBad(`Match ${match} doesn't fit the clock in this video.`)
      placeGame({ match, start }, unread)
    } catch (e) {
      setBad((e as Error).message)
    }
  }
  /** A game without a number goes by the second it was first seen at, as a negative number. */
  const byHand = () => {
    const { game, start } = byClock(unread.guess ?? -Math.round(unread.looks[0]!.at), unread.looks)
    holdBare(game)
    placeByHand({ match: game.id, start }, unread)
  }
  return (
    <form className="field" action={add}>
      <label htmlFor={id}>
        Game at {clock(unread.looks[0]!.at)}. {unread.guess ? 'No record yet, checking every minute. Is this its number?' : 'Type its match number.'}
      </label>
      <div className="row">
        <input id={id} name="match" inputMode="numeric" defaultValue={unread.guess} placeholder="155670384" required />
        <button>Look it up</button>
      </div>
      {bad && (
        <p className="bad" role="alert">
          {bad}
        </p>
      )}
      <p>
        <button type="button" className="link" onClick={byHand}>
          Or cut it by hand
        </button>
      </p>
    </form>
  )
}
