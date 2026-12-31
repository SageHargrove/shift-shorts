/** What's in the folder clips are saved in. A page can't open a window of the computer's own, so it's shown right here. */
import { useEffect, useState } from 'react'

const when = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

interface Props {
  name: string
  files: File[]
  /** The one that's playing. */
  now: File | null
  onPick: (file: File) => void
  onBack: () => void
}

export function Shelf({ name, files, now, onPick, onBack }: Props) {
  return (
    <section className="shelf" aria-labelledby="shelf-name">
      <header>
        <h3 id="shelf-name">{name}</h3>
        <button type="button" onClick={onBack}>
          Back to clips
        </button>
      </header>
      {!files.length && <p>No clips in here yet.</p>}
      <ul>
        {files.map((f) => (
          <li key={f.name}>
            <button type="button" aria-pressed={f === now} onClick={() => onPick(f)}>
              <span>{f.name.replace(/\.\w+$/, '')}</span>
              <small>{when.format(f.lastModified)}</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Watch({ file }: { file: File }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const made = URL.createObjectURL(file)
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [file])
  return <div className="screen">{url && <video className="video" src={url} controls autoPlay playsInline aria-label={file.name} />}</div>
}
