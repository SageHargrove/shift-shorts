import { Fragment } from 'react'

const KEYS: [keys: string[], does: string][] = [
  [['Space'], 'Play or pause'],
  [['←'], 'Previous fight'],
  [['→'], 'Next fight'],
  [[','], 'Back 1 second'],
  [['.'], 'Forward 1 second'],
  [['I'], 'Start the clip here'],
  [['O'], 'End the clip here'],
  [['N'], 'New clip'],
  [['M'], 'Sound on or off'],
  [['F'], 'Full screen'],
  [['Ctrl', 'Z'], 'Undo'],
  [['Ctrl', 'Y'], 'Redo'],
]

/** Opens over the list of fights, so it never covers the video. */
export function Hotkeys() {
  return (
    <>
      <button className="hotkeys" popoverTarget="hotkeys">
        Hotkeys
      </button>
      <div id="hotkeys" popover="auto" role="dialog" aria-label="Hotkeys">
        <dl>
          {KEYS.map(([keys, does]) => (
            <Fragment key={does}>
              <dt>
                {keys.map((k) => (
                  <kbd key={k} className={/[←→]/.test(k) ? 'arrow' : /[,.]/.test(k) ? 'dot' : undefined}>
                    {k}
                  </kbd>
                ))}
              </dt>
              <dd>{does}</dd>
            </Fragment>
          ))}
        </dl>
      </div>
    </>
  )
}
