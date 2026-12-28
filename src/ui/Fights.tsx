/** The card on the right: every fight in the game. Tick the ones you want, press one to watch it. */
import { useEffect, useMemo, useRef } from 'react'
import { pickAll, pickBest, pickNone, type Clip, type Edits } from '../core/clips.ts'
import { isBare, type Game } from '../core/game.ts'
import { clock, long, type Names } from '../core/story.ts'
import { useSwitch } from './kept.ts'
import type { Showing } from './Match.tsx'

interface Props {
  show: Showing
  index: number
  /** Null when that game was never played. */
  onGame: (index: number) => void
  names: Names
  /** Left out when the names can't be changed. */
  onNames?: (names: Names) => void
  game: Game | null
  edits: Edits | null
  onEdit: (change: (e: Edits) => Edits) => void
  clips: Clip[]
  current: string | null
  label: (c: Clip) => string
  onOpen: (c: Clip) => void
  length: number
  children: React.ReactNode
}

export function Fights({ show, index, onGame, names, onNames, game, edits, onEdit, clips, current, label, onOpen, length, children }: Props) {
  const [spoilers, setSpoilers] = useSwitch('spoilers')
  const [biggest, setBiggest] = useSwitch('biggest')
  const rows = useMemo(() => (biggest ? [...clips].sort((a, b) => b.part.points - a.part.points || a.from - b.from) : clips), [clips, biggest])
  const picked = clips.filter((c) => c.on).length

  // Which of the quick picks is on right now, if any.
  const quick = useMemo(() => {
    if (!game || !edits) return []
    const same = (e: Edits) => e.on.length === edits.on.length && e.on.every((id) => edits.on.includes(id))
    const all = pickAll(game, edits)
    return [
      { name: '5 min', to: pickBest(game, 5, edits) },
      { name: '10 min', to: pickBest(game, 10, edits) },
      { name: 'All', to: all },
      { name: 'None', to: pickNone(edits) },
    ].map((q) => ({ ...q, now: same(q.to) && (q.to === all || !same(all)) }))
  }, [game, edits])

  // Keep the playing fight in sight, without moving the page.
  const list = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const row = list.current?.querySelector<HTMLElement>('.now')
    if (!list.current || !row) return
    const [top, bottom] = [row.offsetTop - 8, row.offsetTop + row.offsetHeight + 8 - list.current.clientHeight]
    if (list.current.scrollTop > top) list.current.scrollTop = top
    else if (list.current.scrollTop < bottom) list.current.scrollTop = bottom
  }, [current, biggest])

  const games = show.bestOf ?? show.games.length
  return (
    <section className={`card fights ${show.region?.toLowerCase() ?? 'any'}`} aria-label="Fights">
      <header>
        <h1>{show.title}</h1>
        {games > 1 && (
          <div className="games" role="group" aria-label="Game">
            {Array.from({ length: games }, (_, i) => (
              <button key={i} aria-pressed={i === index} onClick={() => onGame(i)}>
                Game {i + 1}
              </button>
            ))}
          </div>
        )}
      </header>
      <dl className="teams">
        {([0, 1] as const).map((side) => (
          <div key={side} className={side ? 'right' : 'left'}>
            <dt>
              {onNames ? (
                <input
                  value={names[side]}
                  aria-label={side ? 'Team on the right' : 'Team on the left'}
                  maxLength={40}
                  onChange={(e) => onNames(side ? [names[0], e.target.value] : [e.target.value, names[1]])}
                />
              ) : (
                names[side]
              )}
            </dt>
            <dd>{game?.players.filter((p) => p.side === side).map((p) => p.hero).join(', ')}</dd>
          </div>
        ))}
      </dl>

      <div className="picks">
        <div className="quick" role="group" aria-label="Pick for me">
          {quick.map((q) => (
            <button key={q.name} aria-pressed={q.now} onClick={() => onEdit(() => q.to)}>
              <span>
                {/^\d/.test(q.name) && <span className="best">Best </span>}
                {q.name}
              </span>
            </button>
          ))}
        </div>
        <label>
          <input type="checkbox" checked={biggest} onChange={(e) => setBiggest(e.target.checked)} />
          <span>Biggest first</span>
        </label>
        <label>
          <input type="checkbox" checked={spoilers} onChange={(e) => setSpoilers(e.target.checked)} />
          <span>Show spoilers</span>
        </label>
      </div>

      {game && isBare(game) && <p className="wait">There's no record of this match yet, so the fights aren't listed. Until they show up here, make clips with New clip.</p>}
      <ol className="rows" ref={list}>
        {rows.map((c) => (
          <li key={c.id} className={`${c.on ? 'on' : ''}${c.id === current ? ' now' : ''}`}>
            <input
              type="checkbox"
              checked={c.on}
              disabled={c.missing}
              aria-label={`Keep ${clock(c.from)}, ${label(c)}`}
              onChange={(e) => {
                const { checked } = e.target
                onEdit((x) => ({ ...x, on: checked ? [...x.on, c.id] : x.on.filter((id) => id !== c.id) }))
              }}
            />
            <button onClick={() => onOpen(c)} disabled={c.missing} title={c.missing ? 'Not in this recording' : undefined} aria-current={c.id === current || undefined}>
              <span className="stamp">{clock(c.from)}</span>
              <span>{label(c)}</span>
              <span className="long">{long(Math.round(c.to - c.from))}</span>
            </button>
          </li>
        ))}
      </ol>

      <footer>
        <p>
          <b>{picked}</b> picked, <b>{long(length)}</b>
        </p>
        {children}
      </footer>
    </section>
  )
}
