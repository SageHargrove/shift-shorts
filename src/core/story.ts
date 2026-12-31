/**
 * The few words about a clip: what it is, and how it turned out. Everything here is meant to be read in a second.
 */
import { spree, type Part } from './cut.ts'
import { isBare, type Building, type Death, type Fall, type Game, type MidBoss, type Side } from './game.ts'

export type Names = readonly [string, string]

export const clock = (t: number) => {
  const s = Math.floor(Math.abs(t))
  return `${t < 0 && s ? '-' : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** A place in something hours long, the way Twitch writes it: "4:55:38". */
export const inHours = (t: number) => (t < 3600 ? clock(t) : `${Math.floor(t / 3600)}:${clock(t % 3600).padStart(5, '0')}`)

/** 9:36.4 */
export const exact = (t: number) => `${clock(t)}.${Math.floor((Math.abs(t) % 1) * 10 + 1e-6)}`

/** How long something is: "18 s", or "2:05" from a minute on. */
export const long = (s: number) => (s < 59.95 ? `${Math.round(s * 10) / 10} s` : clock(s))

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const list = (parts: string[]) => (parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`)

const WORTH_SAYING: Building[] = ['shrine', 'base guardian', 'walker', 'guardian']

/** What a side took: "mid boss", "a walker and 2 guardians". A mid boss that was stolen is a story of its own. */
function took(side: Side, falls: Fall[], bosses: MidBoss[] = []): string {
  const buildings = WORTH_SAYING.flatMap((what) => {
    const n = falls.filter((f) => f.side !== side && f.what === what).length
    return n ? [n === 1 ? `a ${what}` : count(n, what)] : []
  })
  return list([...(bosses.some((b) => b.claimed === side && b.killed === side) ? ['mid boss'] : []), ...buildings])
}

/** "Cloud9 took a walker", "Both took a guardian" */
function taken(falls: Fall[], bosses: MidBoss[], names: Names): string[] {
  const [a, b] = [took(0, falls, bosses), took(1, falls, bosses)]
  if (a && a === b) return [`Both took ${a}`]
  const said = [...(a ? [`${names[0]} took ${a}`] : []), ...(b ? [`${names[1]} took ${b}`] : [])]
  return said.sort((x, y) => Number(y.includes('mid boss')) - Number(x.includes('mid boss')))
}

const stolen = (bosses: MidBoss[], names: Names) => bosses.filter((b) => b.killed !== b.claimed).map((b) => `${names[b.claimed]} stole mid boss`)

/** The side that got a kill. */
export const wonBy = (game: Pick<Game, 'players'>, d: Death): Side => (game.players.find((p) => p.slot === d.who)?.side ? 0 : 1)

/** Kills by each side. */
function kills(game: Game, deaths: Death[]): [number, number] {
  const out: [number, number] = [0, 0]
  for (const d of deaths) out[wonBy(game, d)]++
  return out
}

/** "Shiv killed Rem" */
function kill(game: Game, d: Death): string {
  const hero = (slot: number) => game.players.find((p) => p.slot === slot)?.hero
  return hero(d.by) ? `${hero(d.by)} killed ${hero(d.who)}` : `${hero(d.who)} died`
}

const isFirst = (game: Game, d: Death | undefined) => d === (game.opener ?? game.deaths[0])

/** What a clip is, without saying who came out ahead. */
export function neutral(game: Game, p: Part): string {
  const n = p.deaths.length
  const facts = [
    ...(p.end ? ['The end'] : []),
    ...(n && isFirst(game, p.deaths[0]) ? ['First blood'] : []),
    ...(n && !(n === 1 && isFirst(game, p.deaths[0])) ? [count(n, 'kill')] : []),
    ...(p.bosses.length ? ['mid boss'] : []),
  ]
  const text = facts.join(', ') || 'Clip'
  return text[0]!.toUpperCase() + text.slice(1)
}

/** How a clip turned out, in two facts at most. Falls back on `neutral` when nothing in it was won or lost. */
export function outcome(game: Game, p: Part, names: Names): string {
  if (isBare(game)) return neutral(game, p)
  // Who came out ahead, and by how much.
  const [a, b] = kills(game, p.deaths)
  const first: Side = a > b ? 0 : 1
  const score = `${Math.max(a, b)} for ${Math.min(a, b)}`
  const fight = p.deaths.length > 1

  // "Cloud9 3 for 0 plus a walker" when the same side did both.
  const second: Side = first ? 0 : 1
  const loot = p.end || a === b || !fight || took(second, p.falls, p.bosses) ? '' : took(first, p.falls, p.bosses)

  const facts: string[] = []
  if (p.end) facts.push(`${names[game.winner]} won${fight && a !== b && first === game.winner ? `, ${score}` : ''}`)
  if (p.deaths.length === 1) facts.push(`${isFirst(game, p.deaths[0]) ? 'First blood, ' : ''}${kill(game, p.deaths[0]!)}`)
  else if (fight && a === b) facts.push(`Even, ${score}`)
  else if (fight && !(p.end && first === game.winner)) facts.push(`${names[first]} ${score}${loot && ` plus ${loot}`}`)

  facts.push(...stolen(p.bosses, names))
  const best = spree(p.deaths)
  const hero = game.players.find((x) => x.slot === best.by)?.hero
  if (hero && best.kills >= 3) facts.push(`${hero} got ${best.kills}`)
  if (!p.end && !loot) facts.push(...taken(p.falls, p.bosses, names))
  return facts.slice(0, 2).join('. ') || neutral(game, p)
}
