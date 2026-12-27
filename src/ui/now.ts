import { useEffect, useState } from 'react'

/** The time, kept fresh to the minute. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

const format = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
export const wallClock = (d: Date) => format.format(d)
export const doneBy = (now: Date, seconds: number) => wallClock(new Date(now.getTime() + seconds * 1000))
