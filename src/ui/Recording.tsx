/** Matches from your own video files: a folder of them, or just one. */
import { useTape } from '../tape/tape.ts'
import { LineUp } from './Any.tsx'
import { Recordings } from './Folder.tsx'
import { OpenTape } from './OpenTape.tsx'

export function Recording({ hash }: { hash: string }) {
  const tape = useTape()
  const byHand = /[?&](hand|match=(\d*))/.exec(hash)
  const file = byHand && tape.state === 'ready' ? tape.tape.url : null
  return (
    <main className="any">
      <h1>From a recording</h1>
      {file ? (
        <LineUp file={file} match={byHand?.[2] ?? ''} />
      ) : (
        <>
          <section>
            <OpenTape>
              <p>Nothing gets uploaded.</p>
            </OpenTape>
          </section>
          <Recordings />
        </>
      )}
    </main>
  )
}
