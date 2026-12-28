/**
 * Builds what the front page needs: public/shows.json and one small file per game.
 *
 *   npm run library
 *
 * tools/shows.json is the list kept by hand: which video a match is in, and the second its clock starts. The same for the
 * show's own broadcast on Twitch, where clips can be cut from. `pauses` is how long each pause really was, timed on the
 * clock in the video, because the match record only has whole seconds.
 * Match records come from deadlock-api.com and are kept in .records, so a second run is instant.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { best, seconds } from '../src/core/cut.ts'
import { readGame, type Game, type MatchRecord } from '../src/core/game.ts'
import type { Place } from '../src/core/link.ts'
import type { Round, Show } from '../src/ui/data.ts'

interface Listed {
  id: string
  name: string
  date: string
  rounds: {
    region: Round['region']
    stage: Round['stage']
    video: string
    games: { match: number; start: number; left: string; right: string; video?: string; twitch?: Place; pauses?: number[] }[]
  }[]
}

const root = new URL('..', import.meta.url)
const at = (path: string) => new URL(path, root)
const listed = JSON.parse(readFileSync(at('tools/shows.json'), 'utf8')) as Listed[]
mkdirSync(at('.records'), { recursive: true })
rmSync(at('public/games'), { recursive: true, force: true })
mkdirSync(at('public/games'), { recursive: true })

async function record(match: number): Promise<MatchRecord> {
  const file = at(`.records/${match}.json`)
  if (!existsSync(file)) {
    const r = await fetch(`https://api.deadlock-api.com/v1/matches/${match}/metadata`)
    if (!r.ok) throw new Error(`match ${match}: the service answered ${r.status}`)
    writeFileSync(file, await r.text())
  }
  return JSON.parse(readFileSync(file, 'utf8')) as MatchRecord
}

/** Each player's team in the last show they were in, to put names on games that aren't listed here yet. */
const teamOf: Record<string, { date: string; team: string }> = {}

const problems: string[] = []
const shows: Show[] = []
let games = 0
let minutes = 0
for (const s of listed) {
  const rounds: Round[] = []
  for (const r of s.rounds) {
    for (const g of r.games) {
      let game: Game
      try {
        const raw = await record(g.match)
        game = readGame(raw)
        g.pauses?.forEach((d, i) => {
          const pause = game.pauses[i]
          if (pause && Math.abs(d - pause.d) <= 1) pause.d = d
          else problems.push(`${s.name}: pause ${i + 1} of game ${g.match} can't be ${d} s`)
        })
        for (const p of raw.match_info.players) {
          const known = p.account_id && teamOf[p.account_id]
          if (p.account_id && (!known || known.date <= s.date)) teamOf[p.account_id] = { date: s.date, team: p.team === 1 ? g.right : g.left }
        }
      } catch (e) {
        problems.push(`${s.name}: ${(e as Error).message}`)
        continue
      }
      writeFileSync(at(`public/games/${g.match}.json`), JSON.stringify(game))
      games++
      minutes += seconds(best(game, 10)) / 60
    }
    const first = r.games[0]!
    // Teams keep one order for the whole match, even when they swap sides.
    const teams: [string, string] = [first.left, first.right]
    for (const g of r.games) {
      if (!teams.includes(g.left) || !teams.includes(g.right)) problems.push(`${s.name} ${r.region} ${r.stage}: game ${g.match} has other teams`)
    }
    const challenger = s.rounds.find((x) => x.region === r.region && x.stage === 'Challenger')?.games[0]
    const holder = r.stage === 'Finals' && challenger ? teams.filter((t) => t !== challenger.left && t !== challenger.right) : []
    if (holder.length === 1 && teams[1] === holder[0]) teams.reverse()
    rounds.push({
      id: `${r.region}-${r.stage}`.toLowerCase(),
      region: r.region,
      stage: r.stage,
      bestOf: r.stage === 'Finals' ? 3 : 1,
      ...(holder.length === 1 && { holder: holder[0]! }),
      teams,
      games: r.games.map((g) => ({ match: g.match, video: g.video ?? r.video, start: g.start, names: [g.left, g.right], ...(g.twitch && { twitch: g.twitch }) })),
    })
  }
  shows.push({ id: s.id, name: s.name, date: s.date, rounds })
}
writeFileSync(at('public/shows.json'), JSON.stringify({ shows }))
writeFileSync(at('public/teams.json'), JSON.stringify(Object.fromEntries(Object.entries(teamOf).map(([id, { team }]) => [id, team]))))

const size = readdirSync(at('public/games')).length
console.log(`${shows.length} shows, ${size} games, ${(minutes / Math.max(1, games)).toFixed(1)} minutes for the best 10 of a game, on average`)
for (const p of problems) console.log(`  problem: ${p}`)
process.exitCode = problems.length ? 1 : 0
