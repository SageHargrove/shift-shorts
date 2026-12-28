/** Somebody's own channel: say once who's playing, and his games in the broadcast are listed. */
import { useEffect, useState } from 'react'
import type { Own } from '../core/found.ts'
import { inHours, long } from '../core/story.ts'
import type { Broadcast } from '../twitch/broadcasts.ts'
import { findPeople, gamesOf, useLoad, type Person } from './data.ts'
import { useKept } from './kept.ts'

export function OwnGames({ broadcast }: { broadcast: Broadcast }) {
  // Kept as "number name", for each channel on its own.
  const [who, setWho] = useKept(`player:${broadcast.channel}`, '')
  const [, id, name] = /^(\d+) (.*)$/.exec(who) ?? []
  if (!id) return <Ask name={broadcast.name} onPick={(p) => setWho(`${p.id} ${p.name}`)} />
  return (
    <>
      <p>
        Games by {name}.{' '}
        <button className="link" onClick={() => setWho('')}>
          Someone else
        </button>
      </p>
      <Games key={id} player={Number(id)} name={name!} broadcast={broadcast} />
    </>
  )
}

function Ask({ name, onPick }: { name: string; onPick: (person: Person) => void }) {
  const [asked, setAsked] = useState(name)
  const found = useLoad(asked, () => findPeople(asked))
  return (
    <>
      <form
        className="field"
        action={(form) => {
          const text = String(form.get('player')).trim()
          if (text) setAsked(text)
        }}
      >
        <label htmlFor="player">Who's playing?</label>
        <div className="row">
          <input id="player" name="player" defaultValue={asked} placeholder="Name on Steam" autoComplete="off" />
          <button>Find</button>
        </div>
      </form>
      {found.state === 'failed' && (
        <p className="bad" role="alert">
          {found.why}
        </p>
      )}
      {found.state === 'ready' && !found.value.length && <p>Nobody called {asked} played lately. Use the name on Steam.</p>}
      {found.state === 'ready' && (
        <ul className="list people">
          {found.value.map((p) => (
            <li key={p.id}>
              <button onClick={() => onPick(p)}>
                <img src={p.picture} alt="" width={36} height={36} />
                <b>{p.name}</b>
                <small>{p.lately} games this month</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function Games({ player, name, broadcast }: { player: number; name: string; broadcast: Broadcast }) {
  const [games, setGames] = useState<Own[] | null>(null)
  const [why, setWhy] = useState('')
  useEffect(() => {
    let gone = false
    gamesOf(player, broadcast.began, broadcast.began + broadcast.length).then(
      (all) => !gone && (setGames(all), setWhy('')),
      (e: Error) => !gone && setWhy(e.message),
    )
    return () => {
      gone = true
    }
  }, [player, broadcast])
  if (why) {
    return (
      <p className="bad" role="alert">
        {why}
      </p>
    )
  }
  if (!games) return <p>Looking for his games.</p>
  if (!games.length) return <p>No public record of {name} playing during this one. A match number works too.</p>
  return (
    <ul className="list">
      {games.map((g) => (
        <li key={g.match}>
          <a href={`#/twitch/${broadcast.video}/${g.match}`}>
            <b>
              {g.hero}, {g.won ? 'won' : 'lost'}
            </b>
            <small>
              {inHours(g.played - broadcast.began)}, {long(g.length)}
            </small>
          </a>
        </li>
      ))}
    </ul>
  )
}
