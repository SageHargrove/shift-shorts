/** The list on the right: every fight in the game. Tick the ones you want, press one to watch it. */
import { useEffect, useMemo, useRef } from 'react'
import { pickAll, pickBest, pickNone, secondsOf, type Clip, type Edits } from '../core/clips.ts'
import { bySize } from '../core/cut.ts'
import { hasEyes } from '../core/eyes.ts'
import { isBare, type Game } from '../core/game.ts'
import { clock, long, wonBy, type Names } from '../core/story.ts'
import { pickHero } from './eyes.ts'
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
  /** Who got each kill is no secret anymore. */
  known: (c: Clip) => boolean
  /** Part of it has no sound on Twitch. */
  muted: (c: Clip) => boolean
  onOpen: (c: Clip) => void
  length: number
  children: React.ReactNode
}

export function Fights({ show, index, onGame, names, onNames, game, edits, onEdit, clips, current, label, known, muted, onOpen, length, children }: Props) {
  const [spoilers, setSpoilers] = useSwitch('spoilers')
  const [biggest, setBiggest] = useSwitch('biggest')
  const rows = useMemo(() => (biggest ? [...clips].sort((a, b) => bySize(a.part, b.part)) : clips), [clips, biggest])
  const picked = clips.filter((c) => c.on).length

  // Which of the quick picks is on right now, if any.
  const quick = useMemo(() => {
    if (!game || !edits) return []
    const same = (e: Edits) => e.on.length === edits.on.length && e.on.every((id) => edits.on.includes(id))
    const all = pickAll(game, edits)
    return [
      { name: 'Best 5', to: pickBest(game, 5, edits) },
      { name: 'Best 10', to: pickBest(game, 10, edits) },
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
  // The teams stand right under it, so a title that is only their names would say them twice.
  const twice = names.every((n) => show.title.includes(n)) && show.title.includes(' v ')
  return (
    <section className="panel fights" aria-label="Fights">
      <header>
        <h1 className={twice ? 'unseen' : undefined}>{show.title}</h1>
        {games > 1 && (
          <div className="seg games" role="group" aria-label="Game">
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

      {game && hasEyes(game) && (
        <label className="hero-pick">
          <span>Your hero</span>
          <select value={game.eyes ?? ''} onChange={(e) => pickHero(game, Number(e.target.value) || null)}>
            <option value="">All fights</option>
            {game.players.map((p) => (
              <option key={p.slot} value={p.slot}>
                {p.hero}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="picks">
        <div className="seg quick" role="group" aria-label="Pick for me">
          {quick.map((q) => (
            <button key={q.name} aria-pressed={q.now} onClick={() => onEdit(() => q.to)}>
              {q.name}
            </button>
          ))}
        </div>
        <div>
          <label>
            <input type="checkbox" checked={biggest} onChange={(e) => setBiggest(e.target.checked)} />
            <span>Biggest first</span>
          </label>
          <label>
            <input type="checkbox" checked={spoilers} onChange={(e) => setSpoilers(e.target.checked)} />
            <span>Show spoilers</span>
          </label>
        </div>
      </div>

      {game && isBare(game) && <p className="wait">No record of this match yet. Press New clip to cut by hand.</p>}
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
              <span>
                {label(c)}
                {muted(c) && <small className="muted">Muted</small>}
              </span>
              {game && <Kills game={game} clip={c} known={known(c)} />}
              <span className="long">{long(Math.round(secondsOf(c)))}</span>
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

/** One mark for each kill, so a big fight looks big. They get the color of the side once that's no secret. */
const Kills = ({ game, clip, known }: { game: Game; clip: Clip; known: boolean }) => (
  <span className="kills" aria-hidden="true">
    {clip.part.deaths.map((d) => (
      <i key={`${d.t}-${d.who}`} className={known ? (wonBy(game, d) ? 'right' : 'left') : undefined} />
    ))}
  </span>
)
