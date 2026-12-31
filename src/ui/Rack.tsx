/** The front page: every match of every show. */
import { useTape } from '../tape/tape.ts'
import { signIn, signOut, useAccount } from '../twitch/account.ts'
import { NewShows } from './NewShows.tsx'
import { useShows, type Round, type Show } from './data.ts'
import { ConnectFolder, Recordings } from './Folder.tsx'
import { useSeen, useSwitch } from './kept.ts'
import { OpenTape } from './OpenTape.tsx'

const day = new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

export function Rack() {
  const shows = useShows()
  const seen = useSeen()
  const tape = useTape()
  const who = useAccount()
  const [spoilers, setSpoilers] = useSwitch('spoilers')

  return (
    <main className="home">
      <section className="hero">
        <div>
          <h1>Night Shift, clipped</h1>
          <p>Pick fights, trim them, save the clips.</p>
        </div>
        {/* Only once a recording is open or was dropped here. */}
        {tape.state !== 'none' && (
          <div className="panel">
            <OpenTape alone />
          </div>
        )}
      </section>

      {shows.state === 'loading' && <p className="note">Loading the shows.</p>}
      {shows.state === 'failed' && (
        <p className="note" role="alert">
          The shows didn't load. Reload the page to try again.
        </p>
      )}
      {shows.state === 'ready' && (
        <>
          <div className="rackbar">
            <label>
              <input type="checkbox" checked={spoilers} onChange={(e) => setSpoilers(e.target.checked)} />
              <span>Show spoilers</span>
            </label>
            <div className="staff">
              <ConnectFolder />
              <Staff />
            </div>
          </div>
          <Recordings />
          {who.state === 'in' && <NewShows account={who.account} shows={shows.value} />}
          {shows.value.map((s) => (
            <section className="shift" key={s.id} aria-labelledby={`shift-${s.id}`}>
              <h2 id={`shift-${s.id}`}>
                {s.name} <time dateTime={s.date}>{day.format(new Date(`${s.date}T00:00:00Z`))}</time>
              </h2>
              <ul className="slots">
                {s.rounds.map((r) => (
                  <li key={r.id}>
                    <Slot show={s} round={r} named={spoilers || knows(s, r, seen)} seen={seen} />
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

/** Signed in, you see the shows that are new or on right now, and can save clips. */
function Staff() {
  const who = useAccount()
  if (who.state === 'checking') return null
  return who.state === 'in' ? (
    <p>
      Signed in as {who.account.login}.{' '}
      <button className="link" onClick={() => signOut()}>
        Sign out
      </button>
    </p>
  ) : (
    <>
      <button onClick={signIn}>Sign in with Twitch</button>
      {who.why && (
        <p className="bad" role="alert">
          {who.why}
        </p>
      )}
    </>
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
    <a className={`slot ${r.region.toLowerCase()}`} href={`#/shift/${show.id}/${r.id}`}>
      <span className="where">
        {r.region} {r.stage.toLowerCase()}
      </span>
      <span className="who">
        {a} <i>v</i> {b}
      </span>
      {watched && <span className="hole">Seen</span>}
    </a>
  )
}
