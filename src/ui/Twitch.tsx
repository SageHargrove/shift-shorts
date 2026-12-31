/** A show straight from its broadcast on Twitch, while it's still on too: pick the broadcast, then the match. */
import { useEffect, useMemo, useState } from 'react'
import { inMatches, ranDuring, type Played } from '../core/found.ts'
import { SIDE_NAMES, type Entry } from '../core/link.ts'
import { inHours, long } from '../core/story.ts'
import { signIn, signOut, useAccount, type Account } from '../twitch/account.ts'
import { broadcastAt, broadcastsOf, type Broadcast } from '../twitch/broadcasts.ts'
import { fetchGame, gamesDuring, useLoad, useShows } from './data.ts'
import { useKept } from './kept.ts'
import { Match } from './Match.tsx'
import { OwnGames } from './Own.tsx'
import { placeOf } from './places.ts'

/**
 * Seconds from when a match starts to when its clock starts and that reaches the stream. In a private lobby it was 112 to 129
 * in 54 of 60 games, and up to 174 in the rest. Everywhere else the wait is shorter: 55 to 66 in four games.
 */
const UNTIL_CLOCK = { lobby: 122, public: 61 }

/** On its own channel a broadcast is the show. On anyone else's it's somebody playing. */
const isShow = (b: Broadcast) => b.name.toLowerCase() === 'deadlocknightshift'

const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export function Twitch({ hash }: { hash: string }) {
  const who = useAccount()
  const [, video, match] = /^#\/twitch\/(v\d+)(?:\/(\d+))?/.exec(hash) ?? []
  if (who.state === 'checking') return <main className="lost">Checking with Twitch.</main>
  if (who.state === 'out') {
    return (
      <main className="broadcasts">
        <h1>Cut from Twitch</h1>
        <p>Works live. Only for the channel and its editors.</p>
        <SignIn why={who.why} />
      </main>
    )
  }
  const { account } = who
  if (video && match) return <OneMatch key={`${video}/${match}`} {...{ account, video }} match={Number(match)} />
  if (video) return <Matches key={video} {...{ account, video }} />
  return <Channel account={account} />
}

export function SignIn({ why }: { why?: string }) {
  return (
    <>
      <p>
        <button className="main" onClick={signIn}>
          Sign in with Twitch
        </button>
      </p>
      {why && (
        <p className="bad" role="alert">
          {why}
        </p>
      )}
    </>
  )
}

function Channel({ account }: { account: Account }) {
  const [channel, setChannel] = useKept('channel', account.login)
  const found = useLoad(channel, () => broadcastsOf(account, channel))
  return (
    <main className="broadcasts">
      <h1>From Twitch</h1>
      <form
        className="field"
        action={(form) => {
          const name = String(form.get('channel')).trim().toLowerCase().replace(/^.*twitch\.tv\//, '').replace(/\W.*$/, '')
          if (name) setChannel(name)
        }}
      >
        <label htmlFor="channel">Channel</label>
        <div className="row">
          <input id="channel" name="channel" defaultValue={channel} autoComplete="off" />
          <button>Show</button>
        </div>
      </form>
      {found.state === 'loading' && <p>Loading the broadcasts.</p>}
      {found.state === 'failed' && (
        <p className="bad" role="alert">
          {found.why}
        </p>
      )}
      {found.state === 'ready' && !found.value.length && <p>No saved broadcasts. Turn on Store past broadcasts in Twitch's settings.</p>}
      {found.state === 'ready' && (
        <ul className="list">
          {found.value.map((b) => (
            <li key={b.video}>
              <a href={`#/twitch/${b.video}`}>
                <b>{b.title}</b>
                <small>
                  {b.live ? 'Live now' : day.format(b.began * 1000)}, {inHours(b.length)}
                </small>
              </a>
            </li>
          ))}
        </ul>
      )}
      <p>
        Signed in as {account.login}.{' '}
        <button className="link" onClick={() => signOut()}>
          Sign out
        </button>
      </p>
    </main>
  )
}

/** The broadcast and the games in it. Looks again every minute while it's live. */
function useBroadcast(account: Account, video: string) {
  const [turn, setTurn] = useState(0)
  const [held, setHeld] = useState<{ broadcast: Broadcast; games: Played[] } | null>(null)
  const [why, setWhy] = useState('')
  useEffect(() => {
    let gone = false
    broadcastAt(account, video)
      .then(async (broadcast) => ({ broadcast, games: isShow(broadcast) ? await gamesDuring(broadcast.began, broadcast.began + broadcast.length) : [] }))
      .then(
        (all) => !gone && (setHeld(all), setWhy('')),
        (e: Error) => !gone && setWhy(e.message),
      )
    return () => {
      gone = true
    }
  }, [account, video, turn])
  const live = held?.broadcast.live
  useEffect(() => {
    if (!live) return
    const timer = setInterval(() => setTurn((t) => t + 1), 60_000)
    return () => clearInterval(timer)
  }, [live])
  return { held, why }
}

function Matches({ account, video }: { account: Account; video: string }) {
  const { held, why } = useBroadcast(account, video)
  const matches = useMemo(() => inMatches(held?.games ?? []), [held])
  return (
    <main className="broadcasts">
      <h1>{held?.broadcast.title ?? 'From Twitch'}</h1>
      {!held && !why && <p>Looking for the games in it.</p>}
      {why && (
        <p className="bad" role="alert">
          {why}
        </p>
      )}
      {held && (
        <>
          {held.broadcast.live && <p>Live now. A game shows up here a few minutes after it ends.</p>}
          {isShow(held.broadcast) ? (
            <>
              {!matches.length && !held.broadcast.live && <p>No Night Shift games in this broadcast.</p>}
              <ul className="list">
                {matches.map(([first, ...more]) => (
                  <li key={first!.match}>
                    <a href={`#/twitch/${video}/${first!.match}`}>
                      <b>{first!.names.join(' v ')}</b>
                      <small>
                        {inHours(Math.max(0, first!.played - held.broadcast.began))}, {more.length ? `${more.length + 1} games` : long(first!.length)}
                      </small>
                    </a>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <OwnGames broadcast={held.broadcast} />
          )}
          <form
            className="field"
            action={(form) => {
              const match = String(form.get('match')).replace(/\D/g, '')
              if (match) location.hash = `/twitch/${video}/${match}`
            }}
          >
            <label htmlFor="other-match">Another match</label>
            <div className="row">
              <input id="other-match" name="match" inputMode="numeric" placeholder="Match number" autoComplete="off" />
              <button>Open</button>
            </div>
          </form>
        </>
      )}
    </main>
  )
}

function OneMatch({ account, video, match }: { account: Account; video: string; match: number }) {
  const { held, why } = useBroadcast(account, video)
  const shows = useShows()
  const listed = held && inMatches(held.games).find((games) => games.some((g) => g.match === match))
  // One typed in by hand has to be looked up first.
  const typed = useLoad(held && !listed ? String(match) : null, () => fetchGame(match))
  const games = useMemo((): Entry[] => {
    if (!held || shows.state === 'loading') return []
    const known = shows.state === 'ready' ? shows.value : []
    const { muted } = held.broadcast
    const place = (id: number, played: number, wait: number) => ({ muted, ...(placeOf(known, video, id) ?? { video, start: played - held.broadcast.began + wait, about: true as const }) })
    if (listed) return listed.map((g) => ({ match: g.match, names: g.names, ...place(g.match, g.played, UNTIL_CLOCK.lobby) }))
    return typed.state === 'ready' ? [{ match, names: SIDE_NAMES, ...place(match, typed.value.played, UNTIL_CLOCK[typed.value.lobby ? 'lobby' : 'public']) }] : []
  }, [held, listed, typed, match, video, shows])
  const elsewhere = held && typed.state === 'ready' && !ranDuring(typed.value, held.broadcast.began, held.broadcast.began + held.broadcast.length)
  const problem = why || (typed.state === 'failed' && typed.why) || (elsewhere && "That match isn't in this broadcast.") || (typed.state === 'ready' && typed.value.rounds && 'Street Brawl only works from a recording.')
  if (problem || !games.length) {
    return (
      <main className="lost">
        <p>{problem || 'Loading the match.'}</p>
        {problem && (
          <p>
            <a href={`#/twitch/${video}`}>Back to the broadcast</a>
          </p>
        )}
      </main>
    )
  }
  return <Match show={{ title: games[0]!.names.join(' v '), games, unnamed: !listed }} />
}
