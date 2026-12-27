import { useEffect, useState } from 'react'
import { fromLink } from '../core/link.ts'
import { useShows } from './data.ts'
import { Maker } from './Maker.tsx'
import { Rack } from './Rack.tsx'
import { Watch, type Showing } from './Watch.tsx'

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

export function App() {
  const hash = useHash()
  return (
    <>
      <nav>
        <a className="mark" href="#/">
          Shift Shorts
        </a>
        <a href="#/any" aria-current={hash.startsWith('#/any') ? 'page' : undefined}>
          Any match
        </a>
      </nav>
      <Page hash={hash} />
      <footer>
        <p>
          Videos play from the <a href="https://www.youtube.com/@DeadlockNightShift">Deadlock Night Shift</a> channel, so the views and ads
          count for the show. Match records come from <a href="https://deadlock-api.com">deadlock-api.com</a>.
        </p>
        <p>
          A fan project for the Night Shift Hackathon. Not affiliated with Night Shift or Valve.{' '}
          <a href="https://github.com/SageHargrove/shift-shorts">Source on GitHub</a>
        </p>
      </footer>
    </>
  )
}

function Page({ hash }: { hash: string }) {
  const [, page, a, b] = /^#\/(\w+)(?:\/([\w-]+)\/([\w-]+))?/.exec(hash) ?? []
  if (page === 'shift' && a && b) return <FromShift show={a} round={b} key={`${a}/${b}`} />
  if (page === 'any') return <Maker />
  if (page === 'watch') {
    const games = fromLink(hash)
    if (!games.length) return <Lost what="That link is missing its match or its video." />
    const [x, y] = games[0]!.names
    return <Watch key={hash} show={{ title: `${x} v ${y}`, games }} />
  }
  return <Rack />
}

function FromShift({ show, round }: { show: string; round: string }) {
  const shows = useShows()
  if (shows.state === 'loading') return <main className="lost">Getting the match.</main>
  if (shows.state === 'failed') return <Lost what="The list of shows didn't load." />
  const s = shows.value.find((x) => x.id === show)
  const r = s?.rounds.find((x) => x.id === round)
  if (!s || !r) return <Lost what="There's no card with that number." />
  const showing: Showing = {
    title: `${s.name}, ${r.region} ${r.stage.toLowerCase()}`,
    region: r.region,
    bestOf: r.bestOf,
    ...(r.holder && { holder: r.holder }),
    games: r.games,
  }
  return <Watch show={showing} />
}

function Lost({ what }: { what: string }) {
  return (
    <main className="lost">
      <p>{what}</p>
      <p>
        <a href="#/">Back to the rack</a>
      </p>
    </main>
  )
}
