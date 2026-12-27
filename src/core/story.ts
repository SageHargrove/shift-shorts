/**
 * The short lines around the cut: what you missed between two parts, and how a fight ended.
 *
 * A line only ever talks about something you have already passed, so reading it never spoils the next part.
 */
import { fights, spree, type Part } from './cut.ts'
import type { Building, Death, Fall, Game, Side } from './game.ts'

export type Names = readonly [string, string]

const COUNT = ['no', 'a', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const many = (n: number, one: string) => (n === 1 ? `a ${one}` : `${COUNT[n] ?? n} ${one}s`)

export const clock = (t: number) => `${Math.floor(Math.max(0, t) / 60)}:${String(Math.floor(Math.max(0, t) % 60)).padStart(2, '0')}`

function list(parts: string[]): string {
  if (parts.length < 2) return parts[0] ?? ''
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

const WORTH_SAYING: Building[] = ['shrine', 'base guardian', 'walker', 'guardian']

/** "a walker and two guardians", for what one side lost. */
function buildings(falls: Fall[], side: Side): string {
  return list(
    WORTH_SAYING.flatMap((what) => {
      const n = falls.filter((f) => f.side === side && f.what === what).length
      return n ? [many(n, what)] : []
    }),
  )
}

/** "Cloud9 took a walker.", "Each side took a guardian." */
function taken(falls: Fall[], names: Names): string[] {
  const [lost0, lost1] = [buildings(falls, 0), buildings(falls, 1)]
  if (lost0 && lost0 === lost1) return [`Each side took ${lost0}.`]
  return [...(lost1 ? [`${names[0]} took ${lost1}.`] : []), ...(lost0 ? [`${names[1]} took ${lost0}.`] : [])]
}

const owned = (name: string) => (/s$/i.test(name) ? `${name}'` : `${name}'s`)

/** "Cloud9's Shiv killed Rem." */
function kill(game: Game, d: Death, names: Names): string {
  const who = game.players.find((p) => p.slot === d.who)
  const by = game.players.find((p) => p.slot === d.by)
  if (!who) return ''
  return by ? `${owned(names[by.side])} ${by.hero} killed ${who.hero}.` : `${owned(names[who.side])} ${who.hero} died.`
}

function later(seconds: number): string {
  if (seconds < 40) return 'Moments later'
  if (seconds < 90) return 'A minute later'
  const minutes = Math.round(seconds / 60)
  return `${(COUNT[minutes] ?? String(minutes)).replace(/^\w/, (c) => c.toUpperCase())} minutes later`
}

/** Who was ahead on souls at time `t`, from the last count before it. Null when the count is too old to trust. */
export function leadAt(game: Game, t: number): { side: Side; by: number } | null {
  const last = [...game.lead].reverse().find((x) => x.t <= t)
  if (!last || t - last.t > 240) return null
  return { side: last.by >= 0 ? 0 : 1, by: Math.abs(last.by) }
}

export interface Between {
  /** "Three minutes later" */
  when: string
  /** Up to three short facts, most important first. */
  facts: string[]
}

/** What happened between the end of one part and the start of the next. `from` is 0 before the first part. */
export function between(game: Game, from: number, next: Part, names: Names): Between {
  const within = <T extends { t: number }>(xs: T[]) => xs.filter((x) => x.t > from && x.t < next.from)
  const facts: string[] = []

  for (const b of within(game.bosses)) {
    facts.push(
      b.killed === b.claimed
        ? `${names[b.claimed]} took the mid boss.`
        : `${names[b.killed]} killed the mid boss, but ${names[b.claimed]} stole the Rejuvenator.`,
    )
  }

  facts.push(...taken(within(game.falls), names))

  const down: [number, number] = [0, 0]
  const sideOf = new Map(game.players.map((p) => [p.slot, p.side]))
  const died = within(game.deaths)
  for (const d of died) down[sideOf.get(d.who) ?? 0]++
  const [k0, k1] = [down[1], down[0]]
  if (k0 + k1 === 1) facts.push(kill(game, died[0]!, names))
  else if (k0 + k1 > 1) {
    if (k0 === k1) facts.push(`${k0} kills each.`)
    else if (Math.min(k0, k1) === 0) facts.push(`${names[k0 > k1 ? 0 : 1]} got ${Math.max(k0, k1)} kills.`)
    else facts.push(`${names[k0 > k1 ? 0 : 1]} got ${Math.max(k0, k1)} kills to ${Math.min(k0, k1)}.`)
  }

  const lead = leadAt(game, next.from)
  if (lead && next.from - from > 60) {
    facts.push(
      lead.by < 2000 ? 'Souls were about even.' : `${names[lead.side]} led by about ${Math.round(lead.by / 1000)}k souls.`,
    )
  }

  return {
    when: from === 0 ? `${clock(next.from)} into the game` : later(next.from - from),
    facts: facts.length > 3 ? [...facts.slice(0, 2), facts[facts.length - 1]!] : facts,
  }
}

/** How a part turned out, for after it has played. */
export function outcome(game: Game, p: Part, names: Names): string {
  const facts: string[] = []
  if (p.end) facts.push(`${names[game.winner]} won the game.`)

  const inPart = fights(game).filter((f) => f.deaths.some((d) => d.t >= p.from && d.t <= p.to))
  if (inPart.length) {
    const down: [number, number] = [0, 0]
    for (const f of inPart) {
      down[0] += f.down[0]
      down[1] += f.down[1]
    }
    const [k0, k1] = [down[1], down[0]]
    const only = k0 + k1 === 1 ? inPart[0]!.deaths[0]! : null
    if (only) facts.push(`${only === game.deaths[0] ? 'First blood. ' : ''}${kill(game, only, names)}`)
    else if (k0 === k1) facts.push(`Even trade, ${k0} for ${k1}.`)
    else facts.push(`${names[k0 > k1 ? 0 : 1]} won it ${Math.max(k0, k1)} for ${Math.min(k0, k1)}.`)

    const best = spree(inPart.flatMap((f) => f.deaths))
    const hero = game.players.find((x) => x.slot === best.by)?.hero
    if (hero && best.kills >= 3) facts.push(`${hero} got ${best.kills} in 20 seconds.`)
  }

  for (const b of p.bosses) {
    facts.push(
      b.killed === b.claimed
        ? `${names[b.claimed]} took the mid boss.`
        : `${names[b.claimed]} stole the Rejuvenator.`,
    )
  }

  if (!p.end) facts.push(...taken(p.falls, names))
  return facts.slice(0, 3).join(' ')
}
