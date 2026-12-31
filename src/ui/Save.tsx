/** The window where clips become MP4 files. They're cut from what you were watching: a recording, or the broadcast on Twitch. */
import { useEffect, useRef } from 'react'
import type { Clip } from '../core/clips.ts'
import type { Game } from '../core/game.ts'
import { isTwitch } from '../core/link.ts'
import { saving } from '../later.ts'
import { useRecorded } from '../tape/recorded.ts'
import { canWatch } from '../tape/screen.ts'
import { useTape } from '../tape/tape.ts'
import { useAccount } from '../twitch/account.ts'
import type { Showing } from './Match.tsx'
import { OpenTape } from './OpenTape.tsx'
import { onTwitch } from './places.ts'
import { SaveOptions } from './SaveOptions.tsx'
import { SignIn } from './Twitch.tsx'

export interface Saving {
  show: Showing
  index: number
  game: Game
  clips: Clip[]
  /** Only this one clip, so there's nothing to choose from. */
  one: boolean
  /** What to call a clip without a title of its own. */
  plain: (c: Clip) => string
  onTitle: (id: string, title: string) => void
}

interface Props extends Saving {
  onClose: () => void
  /** Reads the game clock off the screen, then comes back here. */
  onSync: () => void
}

export function Save({ onClose, onSync, ...what }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
    // Loaded by the time you press Save. If it can't be, that's when it says so.
    saving().catch(() => {})
  }, [])
  const who = useAccount()
  const entry = what.show.games[what.index]!
  const place = onTwitch(entry)
  const tape = useRecorded(what.game.id)
  const source = tape ?? (place && who.state === 'in' ? who.account : null)
  return (
    <dialog ref={dialog} className="save" onClose={onClose} aria-labelledby="save-title">
      <header>
        <h2 id="save-title">{what.one ? 'Save this clip' : 'Save clips'}</h2>
        <button onClick={() => dialog.current?.close()}>Close</button>
      </header>
      {source ? (
        <SaveOptions key={tape ? 'file' : 'twitch'} source={source} {...what} />
      ) : (
        <section className="missing">
          {!place && !isTwitch(entry.video) ? (
            <NoVideo match={what.game.id} />
          ) : who.state !== 'in' ? (
            <>
              <p>Sign in as the channel or one of its editors.</p>
              <SignIn why={who.state === 'out' ? who.why : undefined} />
              <p>
                You can also <a href="#/recording">save from a recording</a>.
              </p>
            </>
          ) : canWatch ? (
            <>
              <p>Sync this game first. Your browser will ask to share this tab.</p>
              <button className="main" onClick={onSync}>
                Sync
              </button>
            </>
          ) : (
            <p>Set the game clock under the video first.</p>
          )}
        </section>
      )}
    </dialog>
  )
}

/** It's only on YouTube, and nothing can be saved from there. */
function NoVideo({ match }: { match: number }) {
  const now = useTape()
  return (
    <>
      <p>You can't save from YouTube. Open a recording of this match.</p>
      {now.state === 'ready' && (
        <p className="bad" role="alert">
          This game isn't in {now.tape.file.name}. If it should be, <a href={`#/recording?match=${match}`}>sync it by hand</a>.
        </p>
      )}
      <OpenTape />
    </>
  )
}
