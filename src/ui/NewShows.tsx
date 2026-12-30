/** Shows that aren't on the list yet, the one that's on right now too, straight from Night Shift's channel. */
import { useEffect, useState } from 'react'
import { inMatches, type Played } from '../core/found.ts'
import { long } from '../core/story.ts'
import type { Account } from '../twitch/account.ts'
import { broadcastsOf, type Broadcast } from '../twitch/broadcasts.ts'
import { gamesDuring, type Show } from './data.ts'

const CHANNEL = 'deadlocknightshift'
/** Broadcasts to look into. Anything older has been put on the list, or never will be. */
const NEWEST = 4

const day = new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric', year: 'numeric' })

/** "Deadlock Night Shift #70 | EU Finals - A vs B" without who's in it. */
export const showName = (title: string) => title.split('|')[0]!.replace(/^\s*deadlock\s+/i, '').trim() || 'Night Shift'

interface Found {
  broadcast: Broadcast
  matches: Played[][]
}

async function look(account: Account, shows: Show[]): Promise<Found[]> {
  const known = new Set(shows.flatMap((s) => s.rounds.flatMap((r) => r.games.map((g) => g.twitch?.video))))
  const last = Math.max(...shows.map((s) => Date.parse(s.date) / 1000))
  const fresh = (await broadcastsOf(account, CHANNEL)).slice(0, NEWEST).filter((b) => !known.has(b.video) && b.began > last)
  const found = await Promise.all(fresh.map(async (broadcast) => ({ broadcast, matches: inMatches(await gamesDuring(broadcast.began, broadcast.began + broadcast.length)) })))
  return found.filter((f) => f.broadcast.live || f.matches.length)
}

export function NewShows({ account, shows }: { account: Account; shows: Show[] }) {
  const [found, setFound] = useState<Found[]>([])
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    let gone = false
    // Without an answer the list below is still there, and it's asked again in a minute.
    look(account, shows).then((f) => !gone && setFound(f), () => {})
    const timer = setTimeout(() => setTurn((t) => t + 1), 60_000)
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [account, shows, turn])
  return found.map(({ broadcast: b, matches }) => (
    <section className="shift" key={b.video} aria-labelledby={`shift-${b.video}`}>
      <h2 id={`shift-${b.video}`}>
        {showName(b.title)} {b.live ? <span className="live">Live now</span> : <time dateTime={new Date(b.began * 1000).toISOString()}>{day.format(b.began * 1000)}</time>}
      </h2>
      {matches.length ? (
        <ul className="slots">
          {matches.map(([first, ...more]) => (
            <li key={first!.match}>
              <a className="slot new" href={`#/twitch/${b.video}/${first!.match}`}>
                <span className="where">{more.length ? `${more.length + 1} games` : long(first!.length)}</span>
                <span className="who">
                  {first!.names[0]} <i>v</i> {first!.names[1]}
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="note">A game shows up here a few minutes after it ends.</p>
      )}
    </section>
  ))
}
