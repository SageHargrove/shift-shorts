/** The window where clips become MP4 files, cut from the broadcast on Twitch or from a recording. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Clip } from '../core/clips.ts'
import type { Game } from '../core/game.ts'
import { isTwitch } from '../core/link.ts'
import { saving } from '../later.ts'
import { canWatch } from '../tape/screen.ts'
import { useFolder } from '../tape/folder.ts'
import { useRecorded } from '../tape/recorded.ts'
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

/** Where the picture comes from. */
type From = 'twitch' | 'file'

export function Save({ onClose, onSync, ...what }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
    // Loaded by the time you press Save. If it can't be, that's when it says so.
    saving().catch(() => {})
  }, [])
  const now = useTape()
  const folder = useFolder()
  const who = useAccount()
  const { game } = what
  const entry = what.show.games[what.index]!
  const place = onTwitch(entry)
  const online = !!place || isTwitch(entry.video)
  const tape = useRecorded(game.id)
  const account = place && who.state === 'in' ? who.account : null
  const [chosen, setChosen] = useState<From | null>(null)
  /** Whoever opened a recording and isn't signed in wants to cut from that, even if this game turns out not to be in it. The same goes for a folder that has to be opened again. */
  const from = chosen ?? (tape || !online || folder.state === 'asleep' || (now.state === 'ready' && who.state !== 'in') ? 'file' : 'twitch')
  const source = from === 'file' ? tape : account
  const choices: { to: From; name: string }[] = [
    { to: 'twitch', name: 'Twitch' },
    { to: 'file', name: 'Recording' },
  ]

  let words: ReactNode
  if (from === 'file') {
    words = (
      <>
        {!online && !tape && <p>YouTube videos can't be saved. Open a recording of it.</p>}
        {online && <p>{tape ? `${tape.file.name}. Nothing lands on the channel.` : 'A video file on your computer. Nothing lands on the channel.'}</p>}
        {!tape && now.state === 'ready' && (
          <p className="bad" role="alert">
            This game isn't in {now.tape.file.name}. If it should be, <a href={`#/any?match=${game.id}`}>sync it by hand</a>.
          </p>
        )}
        {!tape && folder.state === 'open' && <p>{folder.looking ? 'Still looking through your recordings.' : `This game isn't in the ${folder.name} folder.`}</p>}
        {!tape && <OpenTape />}
      </>
    )
  } else if (who.state !== 'in') {
    words = (
      <>
        <p>Works live. Only for the channel and its editors.</p>
        <SignIn why={who.state === 'out' ? who.why : undefined} />
      </>
    )
  } else if (!place) {
    words = canWatch ? (
      <>
        <p>This game isn't synced yet. Your browser asks to share this tab.</p>
        <button className="main" onClick={onSync}>
          Sync
        </button>
      </>
    ) : (
      <p>Set the game clock under the video first.</p>
    )
  } else {
    words = <p>The clips land on the channel too.</p>
  }

  return (
    <dialog ref={dialog} className="save" onClose={onClose} aria-labelledby="save-title">
      <header>
        <h2 id="save-title">{what.one ? 'Save this clip' : 'Save clips'}</h2>
        <button onClick={() => dialog.current?.close()}>Close</button>
      </header>
      <section className="cut-from">
        {online && <h3 id="save-from">Cut from</h3>}
        {online && (
          <div className="seg" role="group" aria-labelledby="save-from">
            {choices.map(({ to, name }) => (
              <button key={to} aria-pressed={from === to} onClick={() => setChosen(to)}>
                {name}
              </button>
            ))}
          </div>
        )}
        {words}
      </section>
      {source && <SaveOptions key={from} source={source} {...what} />}
    </dialog>
  )
}
