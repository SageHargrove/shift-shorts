/** The recordings folder: connecting it, and the games in it that aren't on the front page yet. */
import { useMemo } from 'react'
import { inAll } from '../core/eyes.ts'
import { inMatches, type Played } from '../core/found.ts'
import { SIDE_NAMES } from '../core/link.ts'
import { long } from '../core/story.ts'
import { canConnect, connect, disconnect, useFolder, wake, type FolderState } from '../tape/folder.ts'
import { fetchGame, gamesDuring, useLoad, useShows } from './data.ts'
import { itsMe } from './eyes.ts'
import { Match } from './Match.tsx'

/** A button until there's a folder, then what's going on in it. */
export function ConnectFolder() {
  const now = useFolder()
  if (!canConnect) return null
  if (now.state === 'none') return <button onClick={() => void connect(fetchGame)}>Connect recordings folder</button>
  if (now.state === 'asleep') {
    return (
      <button className="main" onClick={() => void wake(fetchGame, true)}>
        Open the {now.name} folder
      </button>
    )
  }
  return (
    <p className="watching">
      {now.looking ? (
        `Looking in ${now.looking.name}, ${Math.round(now.looking.done * 100)}%.`
      ) : (
        <>
          Watching <b>{now.name}</b>.
        </>
      )}{' '}
      <button className="link" onClick={() => void disconnect()}>
        Disconnect
      </button>
      {now.unreadable && (
        <span className="bad" role="alert">
          {now.unreadable.count === 1 ? "1 recording couldn't be read." : `${now.unreadable.count} recordings couldn't be read.`} {now.unreadable.why}
        </span>
      )}
    </p>
  )
}

/** Games in the folder that aren't on our list, with the teams, in matches. Null while it's finding out. */
function useNew(folder: FolderState): Played[][] | null {
  const shows = useShows()
  const found = folder.state === 'open' ? folder.recordings.flatMap((r) => r.games.map((g) => g.match)) : []
  const listed = new Set(shows.state === 'ready' ? shows.value.flatMap((s) => s.rounds.flatMap((r) => r.games.map((g) => g.match))) : [])
  const others = [...new Set(found)].filter((m) => m > 0 && !listed.has(m)).sort((a, b) => a - b)
  const loaded = useLoad(shows.state !== 'loading' && others.length ? others.join() : null, async () => {
    const games = await Promise.all(others.map((m) => fetchGame(m)))
    const me = inAll(games)
    if (me) itsMe(me)
    const begun = games.map((g) => g.played)
    // The names are only nice to have.
    const known = await gamesDuring(Math.min(...begun) - 60, Math.max(...begun) + 60).catch(() => [])
    const all = games.map((g): Played => known.find((k) => k.match === g.id) ?? { match: g.id, played: g.played, length: g.length, names: SIDE_NAMES })
    return inMatches(all.sort((a, b) => a.played - b.played)).reverse()
  })
  return !others.length ? [] : loaded.state === 'ready' ? loaded.value : null
}

const day = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
const isNamed = (g: Played) => !SIDE_NAMES.some((n) => g.names.includes(n))

/** The newest ones go on top of the front page. */
export function Recordings() {
  const folder = useFolder()
  const matches = useNew(folder)
  if (folder.state !== 'open' || !matches?.length) return null
  return (
    <section className="shift" aria-labelledby="your-recordings">
      <h2 id="your-recordings">Your recordings</h2>
      <ul className="slots">
        {matches.map((m) => (
          <li key={m[0]!.match}>
            <a className="slot new" href={`#/recorded/${m[0]!.match}`}>
              <span className="where">
                {day.format(m[0]!.played * 1000)}, {m.length > 1 ? `${m.length} games` : long(m[0]!.length)}
              </span>
              <span className="who">
                {isNamed(m[0]!) ? (
                  <>
                    {m[0]!.names[0]} <i>v</i> {m[0]!.names[1]}
                  </>
                ) : (
                  `Match ${m[0]!.match}`
                )}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** One match from the folder. */
export function FromFolder({ match }: { match: number }) {
  const folder = useFolder()
  const matches = useNew(folder)
  const games = matches?.find((m) => m.some((g) => g.match === match))
  const show = useMemo(
    () => games && { title: isNamed(games[0]!) ? games[0]!.names.join(' v ') : `Match ${games[0]!.match}`, games: games.map((g) => ({ match: g.match, names: g.names, video: '', start: 0 })), unnamed: !isNamed(games[0]!) },
    [games?.map((g) => g.match).join()], // eslint-disable-line react-hooks/exhaustive-deps
  )
  if (show) return <Match show={show} />
  return (
    <main className="lost">
      <p>{folder.state === 'open' ? (matches && !folder.looking ? "This match isn't in your recordings anymore." : 'Looking through your recordings.') : 'This match is in your recordings.'}</p>
      {folder.state !== 'open' && <ConnectFolder />}
      <p>
        <a href="#/">All shows</a>
      </p>
    </main>
  )
}
