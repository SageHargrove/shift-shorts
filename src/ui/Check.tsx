/** Asks for one look at the clock, when it's only a guess where a game starts in the video. */
import { useState } from 'react'
import type { Game } from '../core/game.ts'
import { parseClock } from '../core/link.ts'

interface Props {
  game: Game
  onPause: () => void
  /** What the clock says at this moment of the video. */
  onSay: (t: number) => void
}

export function Check({ game, onPause, onSay }: Props) {
  const [text, setText] = useState('')
  const said = parseClock(text)
  const bad = text && said === null ? 'Type it like 7:15.' : said !== null && said > game.length ? 'This game was over by then.' : ''
  return (
    <form
      className="check"
      onSubmit={(e) => {
        e.preventDefault()
        if (said !== null && !bad) onSay(said)
      }}
    >
      <label htmlFor="clock-says">What does the game clock say on the video?</label>
      <input id="clock-says" value={text} placeholder="7:15" autoComplete="off" onFocus={onPause} onChange={(e) => setText(e.target.value)} aria-describedby="clock-note" />
      <button className="main">Set</button>
      <p id="clock-note" className={bad ? 'bad' : ''} role={bad ? 'alert' : undefined}>
        {bad || 'Once for each game, so clips start on the right second.'}
      </p>
    </form>
  )
}
