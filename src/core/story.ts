/**
 * The few words around the clips: what a clip is, how it turned out, and what was skipped between two of them.
 * Everything here is meant to be read in a second.
 */
import { spree, type Part } from './cut.ts'
import type { Building, Death, Fall, Game, MidBoss, Side } from './game.ts'

export type Names = readonly [string, string]

export const clock = (t: number) => {
  const s = Math.floor(Math.abs(t))
  return `${t < 0 && s ? '-' : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** 9:36.4 */
export const exact = (t: number) => `${clock(t)}.${Math.floor((Math.abs(t) % 1) * 10 + 1e-6)}`

/** How long something is: "18 s", or "2:05" from a minute on. */
export const long = (s: number) => (s < 59.95 ? `${Math.round(s * 10) / 10} s` : clock(s))

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const list = (parts: string[]) => (parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`)

const WORTH_SAYING: Building[] = ['shrine', 'base guardian', 'walker', 'guardian']

/** "a walker and 2 guardians", for what one side lost. */
const buildings = (falls: Fall[], side: Side) =>
  list(
    WORTH_SAYING.flatMap((what) => {
      const n = falls.filter((f) => f.side === side && f.what === what).length
      return n ? [n === 1 ? `a ${what}` : count(n, what)] : []
    }),
  )

/** "Cloud9 took a walker", "Both took a guardian" */
function taken(falls: Fall[], names: Names): string[] {
  const [lost0, lost1] = [buildings(falls, 0), buildings(falls, 1)]
  if (lost0 && lost0 === lost1) return [`Both took ${lost0}`]
  return [...(lost1 ? [`${names[0]} took ${lost1}`] : []), ...(lost0 ? [`${names[1]} took ${lost0}`] : [])]
}

const midBoss = (b: MidBoss, names: Names) => `${names[b.claimed]} ${b.killed === b.claimed ? 'took' : 'stole'} mid boss`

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
  /** Up to three things, most important first. */
  facts: string[]
}

/** What happened between second `from` and second `to`. `from` is 0 before the first clip. */
export function between(game: Game, from: number, to: number, names: Names): Between {
  const within = <T extends { t: number }>(xs: T[]) => xs.filter((x) => x.t > from && x.t < to)
  const facts = [...within(game.bosses).map((b) => midBoss(b, names)), ...taken(within(game.falls), names)]

  const died = within(game.deaths)
  const [a, b] = kills(game, died)
  const ahead = a >= b ? 0 : 1
  if (died.length === 1) facts.push(kill(game, died[0]!))
  else if (a === b && a) facts.push(`${count(a, 'kill')} each`)
  else if (died.length) facts.push(`${names[ahead]} got ${count(Math.max(a, b), 'kill')}${Math.min(a, b) ? ` to ${Math.min(a, b)}` : ''}`)

  const lead = leadAt(game, to)
  if (lead && to - from > 60) facts.push(lead.by < 2000 ? 'Souls even' : `${names[lead.side]} up ${Math.round(lead.by / 1000)}k`)

  const gap = to - from
  return {
    when: from === 0 ? `${clock(to)} in` : gap < 40 ? 'Right after' : `${Math.max(1, Math.round(gap / 60))} min later`,
    facts: facts.length > 3 ? [...facts.slice(0, 2), facts.at(-1)!] : facts,
  }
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

/** How a clip turned out. Falls back on `neutral` when nothing in it was won or lost. */
export function outcome(game: Game, p: Part, names: Names): string {
  const facts: string[] = []
  if (p.end) facts.push(`${names[game.winner]} won`)

  const [a, b] = kills(game, p.deaths)
  if (p.deaths.length === 1) facts.push(`${p.deaths[0] === game.deaths[0] ? 'First blood, ' : ''}${kill(game, p.deaths[0]!)}`)
  else if (p.deaths.length) facts.push(a === b ? `Even, ${a} for ${b}` : `${names[a > b ? 0 : 1]} ${Math.max(a, b)} for ${Math.min(a, b)}`)

  const best = spree(p.deaths)
  const hero = game.players.find((x) => x.slot === best.by)?.hero
  if (hero && best.kills >= 3) facts.push(`${hero} got ${best.kills}`)

  facts.push(...p.bosses.map((x) => midBoss(x, names)))
  if (!p.end) facts.push(...taken(p.falls, names))
  return facts.length ? facts.slice(0, 3).join('. ') : neutral(game, p)
}
