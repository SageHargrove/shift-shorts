/**
 * The few words around the clips: what a clip is, how it turned out, and what was skipped between two of them.
 * Everything here is meant to be read in a second.
 */
import { spree, type Part } from './cut.ts'
import { isBare, type Building, type Death, type Fall, type Game, type MidBoss, type Side } from './game.ts'

export type Names = readonly [string, string]

export const clock = (t: number) => {
  const s = Math.floor(Math.abs(t))
  return `${t < 0 && s ? '-' : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** A place in something hours long, the way Twitch writes it: "4:55:38". */
export const inHours = (t: number) => (t < 3600 ? clock(t) : `${Math.floor(t / 3600)}:${clock((t % 3600) + 3600).slice(-5)}`)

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

/** Kills by each side. */
function kills(game: Game, deaths: Death[]): [number, number] {
  const out: [number, number] = [0, 0]
  for (const d of deaths) out[game.players.find((p) => p.slot === d.who)?.side ? 0 : 1]++
  return out
}

/** "Shiv killed Rem" */
function kill(game: Game, d: Death): string {
  const hero = (slot: number) => game.players.find((p) => p.slot === slot)?.hero
  return hero(d.by) ? `${hero(d.by)} killed ${hero(d.who)}` : `${hero(d.who)} died`
}

/** Who was ahead on souls at time `t`, from the last count before it. Null when the count is too old to trust. */
export function leadAt(game: Game, t: number): { side: Side; by: number } | null {
  const last = [...game.lead].reverse().find((x) => x.t <= t)
  if (!last || t - last.t > 240) return null
  return { side: last.by >= 0 ? 0 : 1, by: Math.abs(last.by) }
}

export interface Between {
  /** "2 min later" */
  when: string
  /** The biggest thing that happened, and who's ahead now. */
  facts: string[]
}

/** What happened between second `from` and second `to`. `from` is 0 before the first clip. */
export function between(game: Game, from: number, to: number, names: Names): Between {
  const within = <T extends { t: number }>(xs: T[]) => xs.filter((x) => x.t > from && x.t < to)
  const facts = [...stolen(within(game.bosses), names), ...taken(within(game.falls), within(game.bosses), names)]

  const died = within(game.deaths)
  const [a, b] = kills(game, died)
  const ahead = a >= b ? 0 : 1
  if (died.length === 1) facts.push(kill(game, died[0]!))
  else if (a === b && a) facts.push(`${count(a, 'kill')} each`)
  else if (died.length) facts.push(`${names[ahead]} got ${count(Math.max(a, b), 'kill')}${Math.min(a, b) ? ` to ${Math.min(a, b)}` : ''}`)

  const gap = to - from
  const when = from === 0 ? `${clock(to)} in` : gap < 40 ? 'Right after' : `${Math.max(1, Math.round(gap / 60))} min later`
  const lead = gap > 60 ? leadAt(game, to) : null
  if (!lead) return { when, facts: facts.slice(0, 2) }
  const most = facts.slice(0, 1)
  if (lead.by < 2000) return { when, facts: [...most, 'Souls even'] }
  const leader = names[lead.side]
  const up = `up ${Math.round(lead.by / 1000)}k`
  // "Cloud9 took a walker, up 5k" reads better than naming them twice.
  return { when, facts: most[0]?.startsWith(`${leader} `) ? [`${most[0]}, ${up}`] : [...most, `${leader} ${up}`] }
}

/** What a clip is, without saying who came out ahead. */
export function neutral(game: Game, p: Part): string {
  const n = p.deaths.length
  const facts = [
    ...(p.end ? ['The end'] : []),
    ...(n && p.deaths[0] === game.deaths[0] ? ['First blood'] : []),
    ...(n && !(n === 1 && p.deaths[0] === game.deaths[0]) ? [count(n, 'kill')] : []),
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
  if (p.deaths.length === 1) facts.push(`${p.deaths[0] === game.deaths[0] ? 'First blood, ' : ''}${kill(game, p.deaths[0]!)}`)
  else if (fight && a === b) facts.push(`Even, ${score}`)
  else if (fight && !(p.end && first === game.winner)) facts.push(`${names[first]} ${score}${loot && ` plus ${loot}`}`)

  facts.push(...stolen(p.bosses, names))
  const best = spree(p.deaths)
  const hero = game.players.find((x) => x.slot === best.by)?.hero
  if (hero && best.kills >= 3) facts.push(`${hero} got ${best.kills}`)
  if (!p.end && !loot) facts.push(...taken(p.falls, p.bosses, names))
  return facts.slice(0, 2).join('. ') || neutral(game, p)
}
