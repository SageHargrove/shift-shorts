import { useEffect } from 'react'
import { sliceAt, type Slice } from '../core/slices.ts'
import type { Player } from './player.ts'
import { useTick, type Ticker } from './ticker.ts'

interface Props {
  ticker: Ticker
  slices: Slice[]
  /** What the slider says, from 0 to 100. */
  volume: number
  player: Player
}

/** Sets the player's volume, and turns it up or down for slices that are louder or quieter in the clip. A player stops at 100. */
export function Loudness({ ticker, slices, volume, player }: Props) {
  const loud = sliceAt(slices, useTick(ticker))?.loud ?? 1
  const set = player.volume
  useEffect(() => set(Math.min(100, Math.round(volume * loud))), [volume, loud, player.ready]) // eslint-disable-line
  return null
}
