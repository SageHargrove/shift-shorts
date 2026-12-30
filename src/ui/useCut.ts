/** Plays the picked clips one after another, and everything you can do to that with the buttons, the bar and the list. */
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import type { Clip } from '../core/clips.ts'
import { reach } from '../core/clips.ts'
import { clockAt, sinceStart, type Game } from '../core/game.ts'
import { clipAt, follow, lengthOf, step, stops, stretches } from '../core/playback.ts'
import type { Player } from './player.ts'
import { useTicker } from './ticker.ts'

/** How much of a clip you see again after moving its end. */
const LAST_BIT = 2

/** How long a jump may take before it's asked for again, in milliseconds. */
const PATIENCE = 5000

/** How late a player can still say that it was paused before a jump, in milliseconds. */
const LATE = 1000

/** `off` while something else is moving the player around. */
export function useCut(game: Game | null, clips: Clip[], start: number, player: Player, onEnd: () => void, off = false) {
  const clock = useTicker()
  const [started, setStarted] = useState(false)
  const [done, setDone] = useState(false)
  /** The clip that is playing, or the last one touched. */
  const [current, setCurrent] = useState<string | null>(null)
  /** Only the current clip plays, and it stops at its end. */
  const [alone, setAlone] = useState(false)
  /** Everything before this second has been shown, so its results are no secret. */
  const [reached, setReached] = useState(-Infinity)

  const cut = useMemo(() => (game ? stops(game, clips, start) : []), [game, clips, start])
  const clip = clips.find((c) => c.id === current) ?? null
  const list = useMemo(() => (alone && game && clip ? stretches(game, clip, start) : cut), [alone, game, clip, start, cut])
  const at = useRef(0)
  /** Where the last jump was going and where from, until the video gets there. */
  const landing = useRef<{ from: number; to: number; until: number; tries: number } | null>(null)
  const dragging = useRef(false)
  /** Whether it should be playing, whatever the video is still busy with. */
  const going = useRef(false)
  /** When it was last told to play. */
  const asked = useRef(0)
  const playing = player.state === 'playing' && !off

  useEffect(() => {
    if (playing) {
      going.current = true
      setStarted(true)
      return
    }
    // A pause from before the last jump can come in late. That one doesn't count.
    if (player.state === 'paused' && !dragging.current && Date.now() > asked.current + LATE) going.current = false
  }, [player.state, playing])

  const videoAt = (t: number) => Math.max(0, start + sinceStart(game!, t))
  const placeIn = (stretch: typeof cut, video: number) => stretch.findIndex((s) => video >= s.from - 0.1 && video < s.to)

  const expect = (to: number) => (landing.current = { from: player.time(), to, until: Date.now() + PATIENCE, tries: 2 })

  function jump(t: number, play = true) {
    const to = videoAt(t)
    expect(to)
    clock.set(t)
    setDone(false)
    if (play) {
      going.current = true
      asked.current = Date.now()
      setStarted(true)
      player.play(to)
    } else player.show(to)
  }

  const tick = useEffectEvent(() => {
    if (!game || dragging.current || done) return
    const video = player.time()
    const aim = landing.current
    if (aim) {
      // Wait for the jump to land before judging where we are. It can have played on a little by the time we look.
      const landed = video > aim.to - 3 && video < aim.to + (aim.from > aim.to ? 3 : 30)
      if (!landed && Date.now() < aim.until) return
      if (!landed && aim.tries) {
        // The player missed it, and it's still in the last game or somewhere else.
        landing.current = { ...aim, from: video, until: Date.now() + PATIENCE, tries: aim.tries - 1 }
        return player.play(aim.to)
      }
      landing.current = null
    }
    const t = clockAt(game, video - start)
    clock.set(t)
    const over = clips.reduce((x, c) => (c.to <= t + 0.3 ? Math.max(x, c.to) : x), -Infinity)
    if (over > reached) setReached(over)
    const here = alone ? null : clipAt(clips, t)
    if (here && here.id !== current) setCurrent(here.id)

    const move = follow(list, at.current, video)
    at.current = move.at
    if ('done' in move || t > reach(game)[1]) {
      going.current = false
      player.pause()
      if (!alone && 'done' in move) {
        setReached(clips.findLast((c) => c.on)?.to ?? t)
        setDone(true)
        onEnd()
      }
    } else if ('seek' in move) {
      expect(move.seek)
      player.play(move.seek)
    }
  })
  useEffect(() => {
    if (!playing) return
    const timer = setInterval(tick, 50)
    return () => clearInterval(timer)
  }, [playing])

  /** Plays from the start of a clip. A picked one goes on into the next, and any other plays alone. */
  function open(c: Clip, only = !c.on) {
    setCurrent(c.id)
    setAlone(only)
    at.current = only ? 0 : placeIn(cut, videoAt(c.from))
    jump(c.from)
  }

  return {
    clock,
    started,
    done,
    clip,
    alone,
    reached,
    playing,
    length: lengthOf(cut),
    open,
    /** It's playing, or it would be if the video was there yet. */
    wanted: () => playing || going.current,

    toggle() {
      if (playing) {
        going.current = false
        return player.pause()
      }
      const first = clips.find((c) => c.on)
      if (done || !started) return first ? open(first) : jump(0)
      // At the end of a clip that played alone, go on with the next pick.
      const video = player.time()
      const last = list.at(-1)
      const next = alone && last && video > last.to - 0.3 ? step(clips, clock.get(), 1) : null
      if (next) return open(next)
      setAlone(false)
      at.current = placeIn(cut, video)
      player.resume()
    },

    step(by: 1 | -1) {
      const to = step(clips, clock.get(), by)
      if (to) open(to)
    },

    /** The bar was dragged to a second of the game. */
    scrub(t: number, settled: boolean) {
      dragging.current = !settled
      setAlone(false)
      setDone(false)
      const here = clipAt(clips, t)
      if (here) setCurrent(here.id)
      clock.set(t)
      if (!settled) return player.show(videoAt(t), true)
      at.current = placeIn(cut, videoAt(t))
      jump(t, going.current || !started)
    },

    /** An edge of a clip was moved: show the picture there, or play it if it was playing. */
    moved(c: { id: string; from: number; to: number }, edge: 'from' | 'to', settled: boolean) {
      dragging.current = !settled
      setCurrent(c.id)
      setAlone(true)
      setDone(false)
      at.current = 0
      const spot = edge === 'from' ? c.from : c.to - 0.05
      if (!settled) {
        clock.set(spot)
        player.show(videoAt(spot), true)
      } else if (going.current) jump(edge === 'from' ? c.from : Math.max(c.from, c.to - LAST_BIT))
      else jump(spot, false)
    },

    /** Works on another clip without playing it. */
    choose: setCurrent,

    /** The picture at the start of a clip, without playing it. `begins` is where the game starts, when that has just changed. */
    show(c: Clip, begins = start) {
      setCurrent(c.id)
      clock.set(c.from)
      player.show(Math.max(0, begins + sinceStart(game!, c.from)))
    },

    /** Starts over, for another game. */
    reset() {
      going.current = false
      landing.current = null
      at.current = 0
      setCurrent(null)
      setAlone(false)
      setStarted(false)
      setDone(false)
      setReached(-Infinity)
      clock.set(0)
    },
  }
}

export type CutPlayer = ReturnType<typeof useCut>
