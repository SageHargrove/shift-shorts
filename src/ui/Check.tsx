/** Asks for the game clock, when it's only a guess where a game starts in the video. It can be read off the screen or typed. */
import { useState } from 'react'
import type { Game } from '../core/game.ts'
import { parseClock } from '../core/link.ts'
import { canWatch } from '../tape/screen.ts'

interface Props {
  game: Game
  /** Reading it off the screen didn't work. */
  failed: boolean
  onRead: () => void
  onPause: () => void
  /** What the clock says at this moment of the video. */
  onSay: (t: number) => void
}

export function Check({ game, failed, onRead, onPause, onSay }: Props) {
  const [text, setText] = useState('')
  const said = parseClock(text)
  const bad = text && said === null ? 'Type it like 7:15.' : said !== null && said > game.length ? 'This game ended before that.' : failed && !text ? 'No game clock found. Type it in.' : ''
  return (
    <form
      className="check"
      onSubmit={(e) => {
        e.preventDefault()
        if (said !== null && !bad) onSay(said)
      }}
    >
      {canWatch && (
        <button type="button" className="main" onClick={onRead}>
          Sync
        </button>
      )}
      {canWatch && <p>Your browser will ask to share this tab.</p>}
      <label htmlFor="clock-says">{canWatch ? 'Or type the game clock' : 'Game clock on the video'}</label>
      <input id="clock-says" value={text} placeholder="7:15" autoComplete="off" onFocus={onPause} onChange={(e) => setText(e.target.value)} aria-describedby="clock-note" />
      <button className={canWatch ? '' : 'main'}>Set</button>
      <p id="clock-note" className={bad ? 'bad' : ''} role={bad ? 'alert' : undefined}>
        {bad || (canWatch ? '' : 'You only do this once per game.')}
      </p>
    </form>
  )
}

/** What's under the big picture while the clock is being read. */
export const Readbar = ({ onStop }: { onStop: () => void }) => (
  <div className="readbar">
    <p role="status">Syncing</p>
    <button type="button" onClick={onStop}>
      Stop
    </button>
  </div>
)
