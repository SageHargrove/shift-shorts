import { useEffect, useMemo, useState } from 'react'
import { fromLink, SIDE_NAMES } from '../core/link.ts'
import { openTape, useTape } from '../tape/tape.ts'
import { Any } from './Any.tsx'
import { fetchGame, useShows } from './data.ts'
import { Hotkeys } from './Hotkeys.tsx'
import { Match, type Showing } from './Match.tsx'
import { useMatches } from './OpenTape.tsx'
import { Rack } from './Rack.tsx'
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
  return (
    <>
      <nav>
        <a className="mark" href="#/">
          Shift Shorts
        </a>
        <a href="#/any" aria-current={hash.startsWith('#/any') ? 'page' : undefined}>
          Any other match
        </a>
        <a href="#/twitch" aria-current={hash.startsWith('#/twitch') ? 'page' : undefined}>
          From Twitch
        </a>
        <TapeName />
        {!TOUCH && /^#\/(shift|watch|tape|twitch\/v\d+\/\d)/.test(hash) && <Hotkeys />}
      </nav>
      <Page hash={hash} />
      <footer>
        <p>
          Videos: <a href="https://www.youtube.com/@DeadlockNightShift">Night Shift on YouTube</a>. Match data:{' '}
          <a href="https://deadlock-api.com">deadlock-api.com</a>. Fan project, not affiliated with Night Shift or Valve.{' '}
          <a href="https://github.com/SageHargrove/shift-shorts">Code on GitHub</a>
        </p>
      </footer>
    </>
  )
}

/** Which recording is open, so it's never a mystery where the picture comes from. */
function TapeName() {
  const now = useTape()
  if (now.state === 'none') return null
  const name = now.state === 'ready' ? now.tape.file.name : now.name
  return (
    <a className="tape" href="#/any">
      {now.state === 'reading' ? `Reading ${name}, ${Math.round(now.done * 100)}%` : now.state === 'failed' ? `Couldn't open ${name}` : name}
    </a>
  )
}

function Page({ hash }: { hash: string }) {
  const [, page, a, b] = /^#\/(\w+)(?:\/([\w-]+)\/([\w-]+))?/.exec(hash) ?? []
  const link = useMemo(() => (page === 'watch' ? fromLink(hash) : null), [page, hash])
  if (page === 'shift' && a && b) return <FromShift show={a} round={b} key={`${a}/${b}`} />
  if (page === 'any') return <Any hash={hash} />
  if (page === 'twitch') return <Twitch hash={hash} />
  if (page === 'tape') return <FromTape />
  if (link) {
    if (!link.games.length) return <Lost what="That link is missing its match or its video." />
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
  if (!s || !r) return <Lost what="There's no match here." />
  const showing: Showing = {
    title: `${s.name}, ${r.region} ${r.stage.toLowerCase()}`,
    region: r.region,
    bestOf: r.bestOf,
    ...(r.holder && { holder: r.holder }),
    games: r.games,
  }
  return <Match show={showing} />
}

/** The games in the open recording that aren't on the rack. */
function FromTape() {
  const now = useTape()
  const tape = now.state === 'ready' ? now.tape : null
  const { others } = useMatches(tape)
  if (!tape || !others.length) {
    return <Lost what="The recording isn't open anymore." to="#/any" then="Open it again" />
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
