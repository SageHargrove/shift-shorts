import { useEffect, useMemo, useState } from 'react'
import { inAll } from '../core/eyes.ts'
import { fromLink, SIDE_NAMES } from '../core/link.ts'
import { wake } from '../tape/folder.ts'
import { openTape, useTape } from '../tape/tape.ts'
import { useAccount } from '../twitch/account.ts'
import { broadcastAt } from '../twitch/broadcasts.ts'
import { Any } from './Any.tsx'
import { fetchGame, useLoad, useShows } from './data.ts'
import { itsMe } from './eyes.ts'
import { FromFolder } from './Folder.tsx'
import { Hotkeys } from './Hotkeys.tsx'
import { Icon } from './Icon.tsx'
import { Match, type Showing } from './Match.tsx'
import { useMatches } from './OpenTape.tsx'
import { Rack } from './Rack.tsx'
import { Recording } from './Recording.tsx'
import { TOUCH } from './touch.ts'
import { Twitch } from './Twitch.tsx'

function useHash(): string {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => {
      setHash(location.hash)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return hash
}

/** A recording can be dropped anywhere on the page. */
function useDrop() {
  useEffect(() => {
    const over = (e: DragEvent) => e.preventDefault()
    const drop = (e: DragEvent) => {
      const file = e.dataTransfer?.files[0]
      if (e.defaultPrevented) return
      e.preventDefault()
      if (file) void openTape(file, fetchGame)
    }
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [])
}

export function App() {
  const hash = useHash()
  useDrop()
  useEffect(() => void wake(fetchGame, false), [])
  return (
    <>
      <nav>
        <Back hash={hash} />
        <a className="mark" href="#/">
          Short Shifts
        </a>
        <a href="#/recording" aria-current={hash.startsWith('#/recording') ? 'page' : undefined}>
          From a recording
        </a>
        <a href="#/any" aria-current={/^#\/(any|twitch)/.test(hash) ? 'page' : undefined}>
          Any other match
        </a>
        <TapeName />
        {!TOUCH && /^#\/(shift|watch|tape|recorded|twitch\/v\d+\/\d)/.test(hash) && <Hotkeys />}
      </nav>
      <Page hash={hash} />
      <footer>
        <p>
          Videos: <a href="https://www.youtube.com/@DeadlockNightShift">Night Shift on YouTube</a>. Match data:{' '}
          <a href="https://deadlock-api.com">deadlock-api.com</a>. Fan project, not affiliated with Night Shift or Valve.{' '}
          <a href="https://github.com/SageHargrove/short-shifts">Code on GitHub</a>
        </p>
      </footer>
    </>
  )
}

/** The list a page was opened from. The front page is the only one without. */
let list: string | null = null
function Back({ hash }: { hash: string }) {
  const [, broadcast, match] = /^#\/twitch(\/v\d+)?(\/\d+)?/.exec(hash) ?? []
  const isMatch = !!match || /^#\/(shift|watch|tape|recorded)/.test(hash)
  if (!isMatch) list = hash
  if (/^#?\/?$/.test(hash)) return null
  const up = isMatch ? (list ?? (match ? `#/twitch${broadcast}` : '#/')) : broadcast ? '#/twitch' : hash.startsWith('#/twitch') ? '#/any' : '#/'
  return (
    <a className="back" href={up}>
      <Icon name="back" />
      Back
    </a>
  )
}

/** Which recording is open, so it's never a mystery where the picture comes from. */
function TapeName() {
  const now = useTape()
  if (now.state === 'none') return null
  const name = now.state === 'ready' ? now.tape.file.name : now.name
  return (
    <a className="tape" href="#/recording">
      {now.state === 'reading' ? `Reading ${name}, ${Math.round(now.done * 100)}%` : now.state === 'failed' ? `Couldn't open ${name}` : name}
    </a>
  )
}

function Page({ hash }: { hash: string }) {
  const [, page, a, b] = /^#\/(\w+)(?:\/([\w-]+)\/([\w-]+))?/.exec(hash) ?? []
  const link = useMemo(() => (page === 'watch' ? fromLink(hash) : null), [page, hash])
  if (page === 'shift' && a && b) return <FromShift show={a} round={b} key={`${a}/${b}`} />
  if (page === 'recording') return <Recording hash={hash} />
  if (page === 'any') return <Any />
  if (page === 'twitch') return <Twitch hash={hash} />
  if (page === 'tape') return <FromTape />
  if (page === 'recorded') return <FromFolder match={Number(hash.split('/')[2])} key={hash} />
  if (link) {
    if (!link.games.length) return <Lost what="This link is broken." />
    const [x, y] = link.games[0]!.names
    return <Match key={hash} show={{ title: link.title || `${x} v ${y}`, games: link.games }} />
  }
  return <Rack />
}

function FromShift({ show, round }: { show: string; round: string }) {
  const shows = useShows()
  if (shows.state === 'loading') return <main className="lost">Loading the match.</main>
  if (shows.state === 'failed') return <Lost what="The shows didn't load." />
  const s = shows.value.find((x) => x.id === show)
  const r = s?.rounds.find((x) => x.id === round)
  if (!s || !r) return <Lost what="No match here." />
  const showing: Showing = {
    title: `${s.name}, ${r.region} ${r.stage.toLowerCase()}`,
    region: r.region,
    bestOf: r.bestOf,
    ...(r.holder && { holder: r.holder }),
    games: r.games,
  }
  return <OnBoth show={showing} key={`${show}/${round}`} />
}

/**
 * Clips are cut from Twitch, so whoever is signed in there watches it there too and hears what they'll get. Everyone
 * else, and once Twitch has deleted the broadcast, gets the show's own upload on YouTube.
 */
function OnBoth({ show }: { show: Showing }) {
  const who = useAccount()
  const account = who.state === 'in' ? who.account : null
  const videos = [...new Set(show.games.flatMap((g) => (g.twitch ? [g.twitch.video] : [])))]
  const there = useLoad(account && videos.length ? `${account.id} ${videos.join()}` : null, () => Promise.all(videos.map((v) => broadcastAt(account!, v).catch(() => null))))
  const found = account && there.state === 'ready' ? there.value : null
  const showing = useMemo(
    (): Showing => ({
      ...show,
      games: show.games.map((g) => {
        const on = g.twitch && found?.find((b) => b?.video === g.twitch!.video)
        return on ? { ...g, ...g.twitch!, lasting: { video: g.video, start: g.start }, muted: on.muted } : g
      }),
    }),
    [show.title, found], // eslint-disable-line react-hooks/exhaustive-deps
  )
  if (who.state === 'checking' || (account && videos.length && there.state === 'loading')) return <main className="lost">Loading the match.</main>
  return <Match show={showing} />
}

/** The games in the open recording that aren't on the rack. */
function FromTape() {
  const now = useTape()
  const tape = now.state === 'ready' ? now.tape : null
  const { others } = useMatches(tape)
  const known = others.filter((m) => m > 0)
  useLoad(known.length ? known.join() : null, async () => {
    const me = inAll(await Promise.all(known.map((m) => fetchGame(m))))
    if (me) itsMe(me)
  })
  if (!tape || !others.length) {
    return <Lost what="The recording isn't open anymore." to="#/recording" then="Open it again" />
  }
  const games = tape.games.filter((g) => others.includes(g.match)).map((g) => ({ ...g, video: '', names: SIDE_NAMES }))
  return <Match key={others.join()} show={{ title: tape.file.name.replace(/\.\w+$/, ''), games, unnamed: true }} />
}

function Lost({ what, to = '#/', then = 'All shows' }: { what: string; to?: string; then?: string }) {
  return (
    <main className="lost">
      <p>{what}</p>
      <p>
        <a href={to}>{then}</a>
      </p>
    </main>
  )
}
