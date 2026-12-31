/** Loads the list of shows, and one game at a time. */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { readGame, type Game, type MatchRecord } from '../core/game.ts'
import { byName, named, ownDuring, ranDuring, type HistoryLine, type Listed, type Own, type Played } from '../core/found.ts'
import type { Entry } from '../core/link.ts'

export type Region = 'EU' | 'NA' | 'APAC'

export interface Round {
  id: string
  region: Region
  stage: 'Challenger' | 'Finals'
  bestOf: 1 | 3
  /** The team that was already through. In the finals the other name is a spoiler until you've seen the challenger match. */
  holder?: string
  teams: [string, string]
  games: Entry[]
}

export interface Show {
  id: string
  name: string
  /** YYYY-MM-DD */
  date: string
  rounds: Round[]
}

export type Loaded<T> = { state: 'loading' } | { state: 'ready'; value: T } | { state: 'failed'; why: string }

async function json<T>(url: string): Promise<T> {
  const r = await fetch(url)
  if (!r.ok) throw new Error(String(r.status))
  return (await r.json()) as T
}

export function useLoad<T>(key: string | null, load: () => Promise<T>): Loaded<T> {
  const [held, setHeld] = useState<{ key: string | null; got: Loaded<T> }>({ key: null, got: { state: 'loading' } })
  useEffect(() => {
    if (key === null) return
    let gone = false
    load().then(
      (value) => !gone && setHeld({ key, got: { state: 'ready', value } }),
      (e: Error) => !gone && setHeld({ key, got: { state: 'failed', why: e.message } }),
    )
    return () => {
      gone = true
    }
    // `load` is rebuilt on every render, and `key` says when it means something new.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return held.key === key ? held.got : { state: 'loading' }
}

let shows: Promise<Show[]> | undefined
export const useShows = () => useLoad('shows', () => (shows ??= json<{ shows: Show[] }>('./shows.json').then((x) => x.shows)))

const games = new Map<number, Promise<Game>>()

/** Games nobody has a record of yet, as far as their clock goes. The real thing takes their place once it's out. */
const bare = new Map<number, Game>()
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((f) => f())
export function holdBare(game: Game): void {
  bare.set(game.id, game)
  changed()
}

/**
 * Shows on the list come with the site. Any other match is fetched from the public match service. When the service
 * doesn't have it yet it can ask Steam, but only twice an hour for each of us, so a `guess` leaves Steam out of it.
 */
export function fetchGame(match: number, guess = false): Promise<Game> {
  const held = bare.get(match)
  if (held && !guess) return Promise.resolve(held)
  let g = games.get(match)
  if (!g) {
    g = json<Game>(`./games/${match}.json`)
      .catch(() => json<MatchRecord>(`https://api.deadlock-api.com/v1/matches/${match}/metadata${guess ? '?disable_steam=true' : ''}`).then(readGame))
      .catch((e: Error) => {
        games.delete(match)
        throw new Error(
          /^(400|404|429)$/.test(e.message)
            ? `There's no public record of match ${match} yet. Check the number, or try again in a few minutes.`
            : "The match data site isn't answering. Try again in a minute.",
        )
      })
    games.set(match, g)
    if (held) void g.then(() => bare.delete(match) && changed(), () => {})
  }
  return g
}

let teams: Promise<Record<string, string>> | undefined

/** No game goes on for longer than this, in seconds. */
const LONGEST = 2 * 3600

/** The private games that players from past shows were in between two moments, oldest first. */
export async function gamesDuring(from: number, to: number): Promise<Played[]> {
  const teamOf = await (teams ??= json<Record<string, string>>('./teams.json'))
  const q = new URLSearchParams({
    match_mode: 'private_lobby',
    include_info: 'true',
    include_player_info: 'true',
    min_unix_timestamp: String(Math.floor(from - LONGEST)),
    max_unix_timestamp: String(Math.ceil(to)),
    account_ids: Object.keys(teamOf).join(','),
  })
  const found = await json<Listed[]>(`https://api.deadlock-api.com/v1/matches/metadata?${q}`).catch((e: Error) => {
    if (e.message === '404') return []
    throw new Error("The match data site isn't answering. Try again in a minute.")
  })
  return found
    .map((m) => named(m, teamOf))
    .filter((g) => ranDuring(g, from, to))
    .sort((a, b) => a.played - b.played)
}

export interface Person {
  id: number
  name: string
  picture: string
  /** How many games of his are in the broadcast. */
  games: number
}

const orNone = <T,>(e: Error): T[] => {
  if (e.message === '404') return []
  throw new Error("The match data site isn't answering. Try again in a minute.")
}

/** What one person played between two moments. */
export const gamesOf = async (player: number, from: number, to: number): Promise<Own[]> =>
  ownDuring(await json<HistoryLine[]>(`https://api.deadlock-api.com/v1/players/${player}/match-history`).catch(orNone<HistoryLine>), from, to)

/** How many people with a name like that are looked at. */
const LOOK_AT = 10

/**
 * People on Steam with a name like this one who played between two moments, the closest names first. The service puts
 * whoever plays the most first and is generous about names, so asking for "snairdl" lists ten people called "snail".
 */
export async function findPeople(name: string, from: number, to: number): Promise<Person[]> {
  const found = await json<{ account_id: number; personaname: string; avatarmedium: string }[]>(
    `https://api.deadlock-api.com/v1/players/steam-search?${new URLSearchParams({ search_query: name, limit: '100' })}`,
  ).catch(orNone<never>)
  const closest = byName(name, found, (p) => p.personaname).slice(0, LOOK_AT)
  const people = await Promise.all(
    closest.map(async (p): Promise<Person> => ({ id: p.account_id, name: p.personaname, picture: p.avatarmedium, games: (await gamesOf(p.account_id, from, to)).length })),
  )
  return people.filter((p) => p.games > 0)
}

export function useGame(match: number | null): Loaded<Game> {
  const waiting = useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    () => match !== null && bare.has(match),
  )
  return useLoad(match === null ? null : `${match}${waiting ? ' by its clock' : ''}`, () => fetchGame(match!))
}
