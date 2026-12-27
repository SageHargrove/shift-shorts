/** The cut as a file an editor can use: the same parts, as times in the video. */
import { spans, spree, type Part } from './cut.ts'
import type { Game } from './game.ts'
import type { Entry } from './link.ts'
import { clock, outcome } from './story.ts'

/** 1:02:03.4 */
export function timecode(seconds: number): string {
  const t = Math.max(0, Math.round(seconds * 10) / 10)
  const [h, m, s] = [Math.floor(t / 3600), Math.floor((t % 3600) / 60), (t % 60).toFixed(1).padStart(4, '0')]
  return `${h}:${String(m).padStart(2, '0')}:${s}`
}

const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s)

/** One row per stretch of video, in order. Opens in any spreadsheet, and most editors import it as markers. */
export function cutList(game: Game, parts: Part[], entry: Entry): string {
  const rows = [['part', 'video in', 'video out', 'seconds', 'game clock', 'top player', 'what happened']]
  parts.forEach((p, i) => {
    const best = spree(p.deaths)
    const hero = best.kills > 1 ? game.players.find((x) => x.slot === best.by)?.hero : undefined
    for (const s of spans(game, p, entry.start)) {
      rows.push([
        String(i + 1),
        timecode(s.from),
        timecode(s.to),
        (s.to - s.from).toFixed(1),
        clock(p.from),
        hero ? `${hero} (${best.kills})` : '',
        outcome(game, p, entry.names),
      ])
    }
  })
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}
