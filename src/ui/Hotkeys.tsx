const KEYS: [keys: string[], does: string][] = [
  [['Space'], 'Play or pause'],
  [['←'], 'Previous fight'],
  [['→'], 'Next fight'],
  [[','], 'Back 1 second'],
  [['.'], 'Forward 1 second'],
  [['<'], 'Back 0.1 seconds'],
  [['>'], 'Forward 0.1 seconds'],
  [['I'], 'Start the clip here'],
  [['O'], 'End the clip here'],
  [['S'], 'Split'],
  [['Del'], 'Cut part, or put it back'],
  [['J'], 'Merge'],
  [['Q'], 'Cut before here'],
  [['W'], 'Cut after here'],
  [['↑'], 'Previous split'],
  [['↓'], 'Next split'],
  [['+'], 'Zoom in'],
  [['−'], 'Zoom out'],
  [['Z'], 'Zoom to fit'],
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
            <div key={does}>
              <dt>
                {keys.map((k) => (
                  <kbd key={k} className={/[←→↑↓]/.test(k) ? 'arrow' : /[,.]/.test(k) ? 'dot' : undefined}>
                    {k}
                  </kbd>
                ))}
              </dt>
              <dd>{does}</dd>
            </div>
          ))}
        </dl>
      </div>
    </>
  )
}
