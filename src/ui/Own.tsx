/** Somebody's own channel: say once who's playing, and his games in the broadcast are listed. */
import { useEffect, useState } from 'react'
import { inHours, long } from '../core/story.ts'
import type { Broadcast } from '../twitch/broadcasts.ts'
import { findPeople, gamesOf, useLoad, type Person } from './data.ts'
import { itsMe } from './eyes.ts'
import { useKept } from './kept.ts'

export function OwnGames({ broadcast }: { broadcast: Broadcast }) {
  // Kept as "number name", for each channel on its own.
  const [who, setWho] = useKept(`who:${broadcast.channel}`, '')
  const [, id, name] = /^(\d+) (.*)$/.exec(who) ?? []
  const [from, to] = [broadcast.began, broadcast.began + broadcast.length]
  useEffect(() => void (id && itsMe(Number(id))), [id])
  const games = useLoad(id ? `${id} ${from} ${to}` : null, () => gamesOf(Number(id), from, to))
  const ask = <Ask name={broadcast.name} {...{ from, to }} onPick={(p) => setWho(`${p.id} ${p.name}`)} />
  if (!id) return ask
  if (games.state === 'loading') return <p>Looking for his games.</p>
  if (games.state === 'failed') {
    return (
      <p className="bad" role="alert">
        {games.why}
      </p>
    )
  }
  if (!games.value.length) {
    return (
      <>
        <p>{name} didn't play in this broadcast.</p>
        {ask}
      </>
    )
  }
  return (
    <>
      <p>
        Games by {name}.{' '}
        <button className="link" onClick={() => setWho('')}>
          Someone else
        </button>
      </p>
      <ul className="list">
        {games.value.map((g) => (
          <li key={g.match}>
            <a href={`#/twitch/${broadcast.video}/${g.match}`}>
              <b>
                {g.hero}, {g.won ? 'won' : 'lost'}
              </b>
              <small>
                {inHours(Math.max(0, g.played - broadcast.began))}, {long(g.length)}
              </small>
            </a>
          </li>
        ))}
      </ul>
    </>
  )
}

function Ask({ name, from, to, onPick }: { name: string; from: number; to: number; onPick: (person: Person) => void }) {
  const [asked, setAsked] = useState(name)
  const found = useLoad(`${asked} ${from} ${to}`, () => findPeople(asked, from, to))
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
          <input id="player" name="player" defaultValue={asked} key={asked} placeholder="Name on Steam" autoComplete="off" />
          <button>Find</button>
        </div>
      </form>
      {found.state === 'loading' && <p>Looking for {asked}.</p>}
      {found.state === 'failed' && (
        <p className="bad" role="alert">
          {found.why}
        </p>
      )}
      {found.state === 'ready' && !found.value.length && <p>Nobody called {asked} played in this broadcast. Use the name on Steam.</p>}
      {found.state === 'ready' && (
        <ul className="list people">
          {found.value.map((p) => (
            <li key={p.id}>
              <button onClick={() => onPick(p)}>
                <img src={p.picture} alt="" width={36} height={36} />
                <b>{p.name}</b>
                <small>{p.games === 1 ? '1 game' : `${p.games} games`} in this broadcast</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
