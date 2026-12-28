/**
 * How close the best fights come to what the show's own editors pick.
 *
 *   npm run highlights
 *
 * tools/highlights.json says which parts of each game are in the show's finals highlights on YouTube, as seconds on
 * the game clock. They were read off the clock in those videos every two to four seconds.
 */
import { readFileSync } from 'node:fs'
import { best, seconds } from '../src/core/cut.ts'
import type { Game } from '../src/core/game.ts'

interface Highlights {
  show: string
  video: string
  games: { match: number; shown: [number, number][] }[]
}

const read = <T>(path: string) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')) as T
const games = read<Highlights[]>('tools/highlights.json').flatMap((h) =>
  h.games.map(({ match, shown }) => ({ game: read<Game>(`public/games/${match}.json`), shown })),
)
const within = (t: number, parts: [number, number][]) => parts.some(([from, to]) => t >= from && t <= to)
const minutes = (total: number) => (total / 60 / games.length).toFixed(1)
const percent = (part: number, whole: number) => `${Math.round((100 * part) / whole)}%`

const theirs = games.reduce((sum, g) => sum + g.shown.reduce((n, [from, to]) => n + to - from, 0), 0)
console.log(`The show's highlights of ${games.length} games run ${minutes(theirs)} minutes a game.`)

for (const count of [5, 10]) {
  let [picked, kept, left, extra, ours] = [0, 0, 0, 0, 0]
  for (const { game, shown } of games) {
    const parts = best(game, count)
    ours += seconds(parts)
    for (const d of game.deaths) {
      const mine = Number(within(d.t, parts.map((p) => [p.from, p.to])))
      if (within(d.t, shown)) {
        picked++
        kept += mine
      } else {
        left++
        extra += mine
      }
    }
  }
  console.log(
    `The best ${count} run ${minutes(ours)} minutes. They have ${percent(kept, picked)} of the ${picked} deaths the show picked, ` +
      `and ${percent(extra, left)} of the ${left} it left out.`,
  )
}
