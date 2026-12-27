/** The time card: one row per part, stamped as it plays. Rows ahead stay blank, and their number says nothing. */
import type { Part } from '../core/cut.ts'
import type { Game } from '../core/game.ts'
import { clock, outcome, type Names } from '../core/story.ts'
import type { Showing } from './Watch.tsx'

const ROWS = 12

interface Props {
  show: Showing
  number: number
  names: Names
  game: Game | null
  parts: Part[]
  reached: number
  current: number
  done: boolean
  onPick: (part: number) => void
}

export function Card({ show, number, names, game, parts, reached, current, done, onPick }: Props) {
  const shown = parts.slice(0, reached + 1)
  const blank = Math.max(2, ROWS - shown.length)
  return (
    <section className={`card ${show.region?.toLowerCase() ?? 'any'}`} aria-label="Time card">
      <header>
        <h1>{show.title}</h1>
        <p>
          Game {number}
          {show.bestOf === 3 && ', best of three'}
        </p>
      </header>
      <dl className="teams">
        {([0, 1] as const).map((side) => (
          <div key={side} className={side ? 'right' : 'left'}>
            <dt>{names[side]}</dt>
            <dd>{game?.players.filter((p) => p.side === side).map((p) => p.hero).join(', ')}</dd>
          </div>
        ))}
      </dl>
      <table>
        <thead>
          <tr>
            <th scope="col">In</th>
            <th scope="col">Out</th>
            <th scope="col">What happened</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((p, i) => {
            const over = done || i < reached
            return (
              <tr key={`${p.from}-${p.to}`} className={i === current ? 'now' : undefined}>
                <td>
                  <button onClick={() => onPick(i)} aria-label={`Play from ${clock(p.from)}`}>
                    <span className="stamp">{clock(p.from)}</span>
                  </button>
                </td>
                <td>{over && <span className="stamp">{clock(p.to)}</span>}</td>
                <td>{over && game ? outcome(game, p, names) : i === current ? 'Playing' : ''}</td>
              </tr>
            )
          })}
          {Array.from({ length: blank }, (_, i) => (
            <tr key={`blank-${i}`} aria-hidden="true">
              <td />
              <td />
              <td />
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
