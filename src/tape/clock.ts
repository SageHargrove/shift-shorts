/**
 * Reads the game clock and the match number off the show's picture, so nobody has to line a recording up by hand.
 *
 * Both sit in the same spot on every show: the clock in the dark box between the two scores, and the match number in
 * small print in the bottom right corner. The digits below are averages of real ones off the show, stored row by row as
 * brightness, A (dark) to P (bright). A digit on screen is whichever of these it looks most like.
 */

import type { Spot } from './corner.ts'

/** Every spot below is on a screen this size. Other sizes are scaled to it first. */
export const SCREEN = { width: 1920, height: 1080 }

export const CLOCK: Spot = { x: 936, y: 74, width: 48, height: 23 }
export const NUMBER: Spot = { x: 1850, y: 1040, width: 70, height: 23 }

/**
 * Where the clock can be: on Night Shift's picture, or on a player's own screen. It's the same print there, only bigger and
 * higher up. `size` is how much bigger, and the spot is on a screen that was made smaller by that much.
 */
export const FACES: { spot: Spot; size: number }[] = [
  { spot: CLOCK, size: 1 },
  { spot: { ...CLOCK, x: 624.3, y: 7.4 }, size: 1.48 },
]

/** Two columns to a pixel. The clock's digits are 11 rows high and the number's 10. */
const CLOCK_ROWS = 11
const CLOCK_TOP = 6
const CLOCK_DIGITS = [
  'AAAABAAAAAAAAAAAABBBAAAAADHJMMMMLIFCBABBAABFJLMNNNNNMNNKHDBBCBBHMMMLJFBFKLLNNICDCFILNNNHBAABCHMNMJGEBEIKMNMHBAAABHMMLJHEBFJLNNMHBAABCHMNNKHECFJLMNMIDBBDGJMNNJEDECBHMMMMMLLLLLMMMGBBECABCHMNNNNNNNMGBAABAAAAAAABCDEDCBBBBBBA',
  'AAAAAAAAAAAAAAAAAAAAAAAAAAABEHJLLIDAAABBAAABCFILMNNNNJDAAABEBAADJNNNMLMMMJDAABCFBBADILKKLLMMMJDAACEHBAAAAAADJMMMMJDAABDFAAAAAAADJMMMMJDAABCEAAAAAAADKMMMMKDAABEGBBADKNONMLLLLMOONKGGBAADKNNNOOOOOOOOOLFDAAAAAAAAAAAAAAAAAAAA',
  'AAAAAAAAAAAAAAAAAAAAAAABCEHLMMMLKIFBAAAAABEIKNNNNNNMMMMMICAAABGLNNJECCFJLMNNJFDBBCEIGCAAAADHKMNNICBDAAAAAAABEIKMMMMKGBBEBAAABCGLMMMNLIFBAABDBBEJLNNMLLHCBAAAABCFGKMMMMMMMMMMNOOPKFDCGJLMNNNNNNNNOOOOKECCAAAAAAAAAAAAAAAAAAAA',
  'AAAAAAAAAAAAAAAAAAAAAAAAABDHMMNMMLJFBAAAAAACEJOONNONMLLMNHBABABHNOOICBBFKLMNNHBBDBAABAABDEGIKLMMMGBCCBAAAABHMNONMMLGBAABBBAAAABEIJJLMMLNOICBBFJMOLHEAAABDIMNNKHFCCEIMNMMLKKLMMLMNIEDCBACFJNOOONNNOOKHDBBAAAAAAABCDFEECAAAAAA',
  'AAAAAAAAAAAAAAAAAABAAAAAAAAABEHIKKKIFCAABAAAAAACEIMNNNMKIEAACBAAABBHMNNMLMMKIEBBCBAABHNONIEIMMLJHEBCBABGLNMKHDBHNNLJGDBCBDGKMMLKJJKLLLLLLKKGCEHLOOONNNNMLLLMMNNIDCABBBBBBBCHLMMKIEBCDBAAAAAAAABHOONLHEBBAAAAAAAAAAAAAAAAAAAA',
  'AAAAAAAAAAAAAAAAAAAAAACGIIIIJJJJJJJJHCABAADKNNMMMMMMMMNNKEBCAADKMLKIGGGGGGGHFCBDCCEJMMKFEHIIHFDBAABBCDGKMMMNNMMMLMLKHCAABBCGIJHDBBDHJLMMKEBBCDFIJIGCAABCFJMMKGECCBDKNNMMLLLMMMMNKDBCCBBDGKMMMMMMMMJEBBBBAAAAAABCDDDCCBAAAAAA',
  'AAAAAAAAAAAAAABAAABBAAAABCEHKMNMMKIDAABBAABEILNONNNNNNNNMFBACBCINONLJFDCDHKNOMJECFILNNMGDFGHHGFECBBCCGKLMMMNOOOONNNNNJFDDHJLLMLLJEAACGKMNNLFEHJKMNNIEBAAACFKNOMGFCCJONMMMKKJJLNNNLJFEBABDIMNOOOOOONNKFBCAABBBAAABDFEDCAAAAAA',
  'AAAAAAAAAAAAAAAAAAAABEHIIIIJJJJJJIIKIDAACGKMONNNNNNNNNNOLEAACFIKKKJKKJIJKMMMJDAACBAAAAAABEILNMJDAABCBACGJKLLLMNMLMKHEBABCBDJMNNNMLLMNNMJGDBACBAAABEKNNMJGDBAAAAACBABCGJLNNKFCBAAAABCDBAADILNPPLFBAAAAABCBAAAAAAAABBAABBAAAAA',
  'AAAAAAAAAAAAAAAAAAAAAAAABEIJLLLLLKIEBAAAAACGLMMNNOONNNMNMGBABDFJMNMHBAABCGKMNHCBABDIMMMMLIGHJLNNMGBBAAADHJLLLMNMMMMHBAAACCCGLMMMMLLMMMLMNIDBFIKMNMLGBAACEHLMMLIEFGIKMMMLKJIIJKMMMIEDECBFJMNOOOOOOONLHEBBAAAAAAABCDEDCBAAAAAA',
  'AAAAAAAAAAAAAAAAAAAABAAACHKLMMMMLJGCAAAAAAELONMMMNNNNNNNKDAADILLMMJDAABDGLNNMKGCDILNMJGCAAAADKNMLNKDDEHKMNNMLKKNNMLLMNKECBCFHJLNONMKKLLLMMJDCBDILLIDAAAADKNMMMJDDBDKNNMMLKKLMMNNKEBBCBABEKNNNNNOOOLGCBABAAAAAAABCEDCBAAAAAAA',
]
const COLON = 'AAAAAAAAAAAAAAAAAAAAAAABBAAAAACCEILLIDBACDGLOOLFCCCCEILLJDBCEBAAAAAABDFCBEFFEBBEDEGMOOLFCCCEHMOOLGCCAAAAAAAAAA'
/** The middle of each character, in pixels from the left of the crop, for 7:15 and for 17:15. */
const SPOTS = [
  [13.5, 19.9, 26.25, 35.3],
  [9.0, 17.5, 24.0, 30.4, 39.3],
]

const NUMBER_ROWS = 10
const NUMBER_TOP = 7
const NUMBER_DIGITS = [
  'FFFFFFFFFFFFFFGJMNOONLJGEFGHMNNMLLMNMKHGGHNJECAACHLMKGDELGBBBCDHLMKHDFLGBBCDDHLMKHEGMIDCCDEINNLHFGNNMLLLNOOKGFFGJLOOPPOMIFCEGHEDDDDCCCDDEEEE',
  'CCCCCCCCFKLKHEGKMOOLHFHLFLMJFCDHFLMIECEIFLMJGEFIFLNKGEDEGMOLHFFHHOPLIHJLCBBAAAAA',
  'EEEEEEEEEEEEEEJLNOONMLJGFFHJKLLKKKMMMKIHIJBBAAACFJMKHEDDBBBBBDHKLIECCEBBBDFJMLIDBBEFCCFJMMKFCBBDFFGKNONMKKKJJIIJOPPOOOOPPPNKJKCBBBBAAAABBBCC',
  'EEEEEEEEEEEEEEGILMNNNNMKHFEFIKMMKJJKLMLJHHDBBAAABDIKKHFFCCDGJLLMLIEBCECCEHKLKKLKIGFFDBBBBAADHKLKGFHIKLLLLMNNLIFGKNOPPONMJGDCEGDCCBBBBBCCDDDD',
  'DDDDEEEEEEEEDEIMNKGFFGFDDEFHKNMHEIMMJFCEGJMMJDCINMIDBCEGMJEABHMLHDACFHMKIHJLMMKIGFGHNNMNNNNNMLJHGHCCCCEJMMJFCDFIDCCCFKPOKFCDGIDDDDDCCCCCCCCC',
  'FFFEEEEEEEEFFFGIMNMMMMNMKIGGGJMNMLLLLKIHGHFILJFBAAAABBDFFILMKJJJJHFEFGFHKKKJJKLLKJGGDCCBBABDHKLJGFHIKLLMMNNMKHFGKNPPONMKIFCDFHDDDCCCCCDDEEEE',
  'EEEEEEEEEFFFFEEEEHJLMMLIFEGJGJMOOONMJGDEGKLNMJEBAAAABCFHLMKKLMMLJHEDFILKHEDEHKMKGEGILJEBABFILLHFFFMNMKKLMONKGEFIILNOPPOMIECDHKDDCCCCCCCDDDDD',
  'EEEEEEEEEEEEEEMNMMMMMMMLKHFGLMLLKKLMMJGFFICBAABFJLKFBCEHCCCDEIMLIDACGICCDGKMMHBABEHICCEIMNKFBCDFHHDGKNOKGDCDEFHJEKOPNHCCEEFGHJEEDDDDDEEEFEED',
  'EEEEEEEEEEEEFFJLMNOOMKGEEEGINNLKKLMMLIEEHKLIDAAEJLLHDEILKLLKLLMJEBBEIJJLKKLMMKIGFGJKLICAADILMLJJKLMLJJJKNNMJEDEFMOOPPPNKFDCDEFDCCCCCCCDDEEEE',
  'EEEEEEEEEEEEEEGJLNNNNLIGEEFILNNLLLLMNLIFGJLLGCAADHKLIFDELLIFEEGJLLIFDDILMMMMMMNMHDBCBBBBCEIMMKFBBDHKLMNOOMIECDGJLPPOLIFDCCDFJMDDCCCDDDEEEEED',
]
/** The middle of the last digit is always about here. The rest runs left from it. */
const NUMBER_END = [56.0, 60.0] as const
/** From the middle of a digit to where the next one starts, and from there to the middle of the next one, in pixels. */
const AFTER = [3.4, 1.34, 2.91, 3.46, 3.02, 3.41, 3.25, 3.11, 2.69, 3.42]
const BEFORE = [3.91, 1.76, 3.07, 2.51, 3.8, 2.65, 3.66, 2.94, 3.84, 3.33]

/** How well a digit has to match. 1 is perfect, and real ones score 0.8 to 0.99. */
const GOOD = 0.72
/** An 8 can pass for a 3 at this size, so the number comes back as a few guesses, likeliest first. */
const GUESSES = 10

interface Picture {
  data: Float32Array
  width: number
  height: number
}

interface Pattern {
  data: Float32Array
  width: number
}

/** A stored digit with no brightness or contrast of its own, ready to compare. */
function unpack(text: string, rows: number): Pattern {
  const data = Float32Array.from(text, (c) => c.charCodeAt(0) - 65)
  const mean = data.reduce((a, b) => a + b, 0) / data.length
  const size = Math.sqrt(data.reduce((a, b) => a + (b - mean) ** 2, 0))
  return { data: data.map((x) => (x - mean) / size), width: data.length / rows }
}

const clockDigits = CLOCK_DIGITS.map((t) => unpack(t, CLOCK_ROWS))
const colon = unpack(COLON, CLOCK_ROWS)
const numberDigits = NUMBER_DIGITS.map((t) => unpack(t, NUMBER_ROWS))

/** Twice as wide, smoothed: digits sit between pixels, so half-pixel steps line up better. */
function double({ data, width, height }: Picture): Picture {
  const out = new Float32Array(width * 2 * height)
  for (let i = 0; i < width * 2; i++) {
    const x = Math.min(width - 1.001, Math.max(0, (i + 0.5) / 2 - 0.5))
    const k = Math.floor(x)
    for (let y = 0; y < height; y++) out[y * width * 2 + i] = data[y * width + k]! * (1 - x + k) + data[y * width + k + 1]! * (x - k)
  }
  return { data: out, width: width * 2, height }
}

/** How well a pattern fits with its top left corner at (left, top), from -1 to 1. */
function fit(pic: Picture, p: Pattern, left: number, top: number): number {
  const rows = p.data.length / p.width
  if (left < 0 || top < 0 || left + p.width > pic.width || top + rows > pic.height) return -1
  let sum = 0
  let squares = 0
  let match = 0
  for (let y = 0; y < rows; y++) {
    const row = (top + y) * pic.width + left
    for (let x = 0; x < p.width; x++) {
      const v = pic.data[row + x]!
      sum += v
      squares += v * v
      match += v * p.data[y * p.width + x]!
    }
  }
  // The pattern adds up to nothing, so the picture's own brightness drops out of `match` by itself.
  const spread = Math.sqrt(Math.max(0, squares - (sum * sum) / p.data.length))
  return match / (spread + 1e-3)
}

/** The best fit within a few steps of a spot. */
function near(pic: Picture, p: Pattern, middle: number): number {
  const left = Math.round(middle * 2 - p.width / 2 - 1e-6)
  let best = -1
  for (let x = left - 3; x <= left + 3; x++) for (let y = CLOCK_TOP - 2; y <= CLOCK_TOP + 2; y++) best = Math.max(best, fit(pic, p, x, y))
  return best
}

export interface Reading {
  seconds: number
  /** How well it fits. */
  score: number
}

/** What the clock in this crop says, or null when nothing fits at least `good`. */
export function seeClock(crop: Float32Array, good = GOOD): Reading | null {
  const pic = double({ data: crop, width: CLOCK.width, height: CLOCK.height })
  let seen: Reading | null = null
  for (const spots of SPOTS) {
    const digits: number[] = []
    const scores: number[] = []
    spots.forEach((middle, i) => {
      if (i === spots.length - 3) scores.push(near(pic, colon, middle))
      else {
        const all = clockDigits.map((p) => near(pic, p, middle))
        const best = Math.max(...all)
        scores.push(best)
        digits.push(all.indexOf(best))
      }
    })
    const score = scores.reduce((a, b) => a + b, 0) / scores.length
    const [ten, one] = [digits.at(-2)!, digits.at(-1)!]
    const minutes = Number(digits.slice(0, -2).join(''))
    if (score > (seen?.score ?? good) && Math.min(...scores) > good - 0.15 && ten < 6) seen = { seconds: minutes * 60 + ten * 10 + one, score }
  }
  return seen
}

export const clearest = (all: (Reading | null)[]) => all.reduce((a, b) => (b && b.score > (a?.score ?? 0) ? b : a), null)

/** Seconds on the clock in this crop, or null when there is no clock to read. */
export const readClock = (crop: Float32Array): number | null => seeClock(crop)?.seconds ?? null

/** Takes the slow changes in brightness out, so only fine detail like print is left. */
function flatten(data: Float32Array, width: number, height: number): Float32Array {
  const sums = new Float64Array((width + 1) * (height + 1))
  const at = (x: number, y: number) => sums[y * (width + 1) + x]!
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) sums[(y + 1) * (width + 1) + x + 1] = data[y * width + x]! + at(x, y + 1) + at(x + 1, y) - at(x, y)
  return data.map((v, i) => {
    const [x, y] = [i % width, Math.floor(i / width)]
    const [x0, x1] = [Math.max(0, x - 6), Math.min(width, x + 7)]
    const [y0, y1] = [Math.max(0, y - 4), Math.min(height, y + 5)]
    return v - (at(x1, y1) - at(x0, y1) - at(x1, y0) + at(x0, y0)) / ((x1 - x0) * (y1 - y0))
  })
}

interface Run {
  score: number
  /** Digit and column, left to right. */
  path: { c: number; x: number }[]
}

/**
 * The match number in these crops, all from one game: the likeliest reading first, then the next best ones. It is tiny,
 * so it is read off an average of many frames. The number stays put while everything behind it moves.
 */
export function readNumber(crops: Float32Array[]): number[] {
  if (!crops.length) return []
  const { width, height } = NUMBER
  const mean = new Float32Array(width * height)
  for (const crop of crops) flatten(crop, width, height).forEach((v, i) => (mean[i]! += v / crops.length))
  const pic = double({ data: mean, width, height })

  let best: { run: Run; fits: number[][] } | null = null
  for (const top of [NUMBER_TOP - 1, NUMBER_TOP, NUMBER_TOP + 1]) {
    // How well each digit fits with its middle at each column.
    const fits = numberDigits.map((p) => Array.from({ length: pic.width }, (_, x) => fit(pic, p, x - Math.floor(p.width / 2), top)))
    // Wide digits count for more, or an 8 loses to two skinny 1s.
    const worth = (c: number, x: number) => (fits[c]![x]! - 0.55) * (AFTER[c]! + BEFORE[c]!)

    // Right to left: the best run of digits that starts with digit c in column x.
    let runs = new Map<number, Run>()
    for (let c = 0; c < 10; c++)
      for (let x = NUMBER_END[0] * 2; x <= NUMBER_END[1] * 2; x++)
        if (fits[c]![x]! > 0.5) runs.set(c * 1000 + x, { score: worth(c, x), path: [{ c, x }] })
    for (let digits = 2; digits <= 10 && runs.size; digits++) {
      const longer = new Map<number, Run>()
      for (const run of runs.values()) {
        const { c, x } = run.path[0]!
        for (let p = 0; p < 10; p++) {
          const middle = x - 2 * (AFTER[p]! + BEFORE[c]!)
          for (let y = Math.max(7, Math.round(middle - 1.5)); y <= Math.round(middle + 1.5); y++) {
            const score = run.score + worth(p, y)
            if (fits[p]![y]! > 0.5 && score > (longer.get(p * 1000 + y)?.score ?? -99)) longer.set(p * 1000 + y, { score, path: [{ c: p, x: y }, ...run.path] })
          }
        }
      }
      runs = longer
      for (const run of runs.values()) if (digits >= 8 && (!best || run.score > best.run.score)) best = { run, fits }
    }
  }
  if (!best) return []

  // What else each digit could be, and how much worse that would fit.
  const options = best.run.path.map(({ x }) => {
    const scores = best.fits.map((f) => Math.max(...f.slice(Math.max(0, x - 1), x + 2)))
    const order = scores.map((_, c) => c).sort((a, b) => scores[b]! - scores[a]!)
    return order.map((c) => ({ c, cost: scores[order[0]!]! - scores[c]! }))
  })
  const out: number[] = []
  const seen = new Set<string>()
  const line = [{ cost: 0, pick: options.map(() => 0) }]
  while (line.length && out.length < GUESSES) {
    line.sort((a, b) => a.cost - b.cost)
    const { cost, pick } = line.shift()!
    if (seen.has(pick.join())) continue
    seen.add(pick.join())
    out.push(Number(pick.map((k, i) => options[i]![k]!.c).join('')))
    pick.forEach((k, i) => {
      if (k < 2) line.push({ cost: cost + options[i]![k + 1]!.cost - options[i]![k]!.cost, pick: pick.with(i, k + 1) })
    })
  }
  return out
}
