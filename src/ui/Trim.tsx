/** The current clip up close: its ends, its title, and the tools to cut it up. */
import { reach, type Clip, type Edits } from '../core/clips.ts'
import { canLeaveOut, canSplit, splitsOf } from '../core/editing.ts'
import type { Game } from '../core/game.ts'
import { LOUDEST, sliceAt } from '../core/slices.ts'
import { exact } from '../core/story.ts'
import { Icon, type IconName } from './Icon.tsx'
import { letGo } from './letGo.ts'
import { useTick } from './ticker.ts'
import { Track } from './Track.tsx'
import { useClip } from './useClip.ts'
import type { CutPlayer } from './useCut.ts'
import type { Editing } from './useEdits.ts'
import { useKeys } from './useKeys.ts'
import { useView } from './useView.ts'

interface Props {
  game: Game
  edits: Edits
  onEdit: Editing['change']
  clip: Clip
  cut: CutPlayer
  /** What it's called without a title of its own. */
  otherwise: string
  onSave: () => void
  /** Who got each kill is no secret anymore. */
  known: boolean
  /** The keys work. */
  awake: boolean
}

/** Seconds shown on each side of the clip, so there is somewhere to drag to. */
const ROOM = 20

export function Trim({ game, edits, onEdit, clip, cut, otherwise, onSave, known, awake }: Props) {
  const t = useTick(cut.clock)
  const tools = useClip(game, edits, clip, onEdit, cut)
  const [first, last] = reach(game)
  const view = useView([Math.max(first, clip.from - ROOM), Math.min(last, clip.to + ROOM)], t)
  const splits = splitsOf(edits, clip)
  const slice = sliceAt(clip.slices, t)
  useKeys(
    {
      i: () => tools.moveEdge('from', t),
      o: () => tools.moveEdge('to', t),
      s: tools.split,
      'ctrl+b': tools.split,
      delete: tools.leaveOut,
      backspace: tools.leaveOut,
      j: tools.merge,
      q: () => tools.cutAway('before'),
      w: () => tools.cutAway('after'),
      arrowup: () => tools.hop(-1),
      arrowdown: () => tools.hop(1),
      '+': view.in,
      '=': view.in,
      '-': view.out,
      z: view.fit,
    },
    awake,
  )

  const nudge = (which: 'from' | 'to', by: number) => (
    <button onClick={() => tools.moveEdge(which, clip[which] + by)} aria-label={`${which === 'from' ? 'Start' : 'End'} a second ${by < 0 ? 'earlier' : 'later'}`}>
      {by < 0 ? '−1' : '+1'}
      <span>&nbsp;s</span>
    </button>
  )
  /** Everything about one end of the clip. */
  const end = (which: 'from' | 'to', name: string, key: string) => (
    <div role="group" aria-label={name} className={`end ${which}`}>
      <div className="stepper">
        {nudge(which, -1)}
        <b>{exact(clip[which])}</b>
        {nudge(which, 1)}
      </div>
      <button onClick={() => tools.moveEdge(which, t)} title={key}>
        {name} here
      </button>
    </div>
  )
  const tool = (name: string, icon: IconName, key: string, act: () => void, can: boolean) => (
    <button onClick={act} disabled={!can} title={slice || can ? key : 'Move into the clip first'} aria-label={name}>
      <Icon name={icon} size={18} />
      <span>{name}</span>
    </button>
  )
  const changed = clip.own || clip.moved.from || clip.moved.to || clip.slices.some((s) => s.off || s.loud !== 1) || splits.length > 0
  return (
    <section className="trim" aria-label="This clip">
      <div className="edges" onClick={letGo}>
        {end('from', 'Start', 'I')}
        <div className="middle">
          {changed && (
            <button className="reset" onClick={tools.reset} title={clip.own ? undefined : 'Undo the cuts'}>
              <Icon name={clip.own ? 'remove' : 'undo'} size={18} />
              <span>{clip.own ? 'Remove' : 'Reset'}</span>
            </button>
          )}
          <button onClick={tools.play}>
            <Icon name="play" size={18} />
            Play clip
          </button>
          <button onClick={onSave}>
            <Icon name="save" size={18} />
            Save clip
          </button>
        </div>
        {end('to', 'End', 'O')}
      </div>
      <div className="editor">
        <label className="title">
          Title
          <input value={clip.title} placeholder={otherwise} maxLength={60} onFocus={tools.stay} onChange={(e) => tools.entitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
        </label>
        <div className="toolbar" onClick={letGo} onPointerUp={letGo}>
          {tool('Split', 'split', 'S', tools.split, canSplit(clip, t))}
          {tool(slice?.off ? 'Put back' : 'Cut part', slice?.off ? 'undo' : 'remove', 'Delete', tools.leaveOut, !!slice?.off || canLeaveOut(clip, t))}
          {tool('Merge', 'merge', 'J', tools.merge, splits.length > 0)}
          <div className="loud" title="Volume of this part">
            <Icon name={slice?.loud === 0 ? 'silent' : 'sound'} size={18} />
            <input
              type="range"
              min={0}
              max={LOUDEST * 100}
              step={10}
              value={Math.round((slice?.loud ?? 1) * 100)}
              disabled={!slice || slice.off}
              onChange={(e) => tools.louder(Number(e.target.value) / 100)}
              aria-label="Volume of this part"
            />
            <output>{Math.round((slice?.loud ?? 1) * 100)}%</output>
          </div>
          <div className="zoom" role="group" aria-label="Zoom">
            <button onClick={view.out} disabled={view.all} title="−" aria-label="Zoom out">
              −
            </button>
            <button onClick={view.in} disabled={view.closest} title="+" aria-label="Zoom in">
              +
            </button>
          </div>
        </div>
      </div>
      <Track {...{ game, clip, splits, t, view, tools, known }} onScrub={cut.scrub} />
    </section>
  )
}
