/** The front page: a rack of time cards, one per match. Pick a card, clock in. */
import { useState } from 'react'
import { useShows, type Round, type Show } from './data.ts'
import { doneBy, useNow, wallClock } from './now.ts'
import { useSeen } from './seen.ts'

const day = new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const TEN = 600

export function Rack() {
  const shows = useShows()
  const seen = useSeen()
  const now = useNow()
  const [names, setNames] = useState(false)

  return (
    <main className="home">
      <section className="hero">
        <div>
          <h1>Any Night Shift match in about ten minutes</h1>
          <p>
            Every fight that mattered, on the show's own video, with a line on what you skipped. Nobody tells you who won until you've
            seen it.
          </p>
        </div>
        <div className="card na punch" aria-hidden="true">
          <table>
            <tbody>
              <tr>
                <th>In</th>
                <td className="stamp">{wallClock(now)}</td>
              </tr>
              <tr>
                <th>Out</th>
                <td className="stamp">{doneBy(now, TEN)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {shows.state === 'loading' && <p className="note">Getting the shows.</p>}
      {shows.state === 'failed' && (
        <p className="note" role="alert">
          The list of shows didn't load. Reload the page to try again.
        </p>
      )}
      {shows.state === 'ready' && (
        <>
          <div className="rackbar">
            <p>Pick a card. Finals only name the team that was already through, so the challenger match stays a surprise.</p>
            <label>
              <input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} />
              <span>Show every team</span>
            </label>
          </div>
          {shows.value.map((s) => (
            <section className="shift" key={s.id} aria-labelledby={`shift-${s.id}`}>
              <h2 id={`shift-${s.id}`}>
                {s.name} <time dateTime={s.date}>{day.format(new Date(`${s.date}T00:00:00Z`))}</time>
              </h2>
              <ul className="slots">
                {s.rounds.map((r) => (
                  <li key={r.id}>
                    <Slot show={s} round={r} named={names || knows(s, r, seen)} seen={seen} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </main>
  )
}

/** You can know who's in the finals once you've seen the match that decided it, or started the finals. */
function knows(s: Show, r: Round, seen: ReadonlySet<number>): boolean {
  if (r.stage !== 'Finals' || !r.holder) return true
  const before = s.rounds.find((x) => x.region === r.region && x.stage === 'Challenger')
  return !before || before.games.every((g) => seen.has(g.match)) || r.games.some((g) => seen.has(g.match))
}

function Slot({ show, round: r, named, seen }: { show: Show; round: Round; named: boolean; seen: ReadonlySet<number> }) {
  const watched = r.games.every((g) => seen.has(g.match))
  const [a, b] = named || !r.holder ? r.teams : [r.holder, 'the challenger']
  return (
    <a className="slot" href={`#/shift/${show.id}/${r.id}`}>
      <span className={`card ${r.region.toLowerCase()}`}>
        <span className="where">
          {r.region} {r.stage.toLowerCase()}
        </span>
        <span className="who">
          {a} <i>v</i> {b}
        </span>
        {watched && <span className="hole">Seen</span>}
      </span>
    </a>
  )
}
