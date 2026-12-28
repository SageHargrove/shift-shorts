# Shift Shorts

**Night Shift, just the fights.** Every fight in a match, in a list. Tick the ones you want, trim them, then watch them back to back, share a link, or save them as clips.

Try it: https://sagehargrove.github.io/shift-shorts/

![A Night Shift match in Shift Shorts: the video with a bar that shows every fight, the clip being trimmed under it, and the list of fights on the right](docs/match.jpg)

## Clips right after a game

1. **Open the recording.** It finds the games in it by itself, by reading the clock and the match number off the screen.
2. **Tick the fights you want.** Make each one longer or shorter by dragging its ends, or make your own clip of anything else.
3. **Save.** One MP4 each, or all in one video. Wide, or tall like the show's own shorts.

The recording never leaves your computer. All of it happens in the browser, so there's nothing to install.

No recording at hand? Press "Try the sample" on the front page. It's a drawing, not footage, with the real clock, match number and kills of one game.

## Everything else

- **Watch a match in 10 minutes.** Shows on the front page play from Night Shift's own YouTube videos, so the views still count for the show. Between two fights it says what you skipped.
- **Share your cut.** The link holds your picks and trims.
- **No spoilers.** The list says how big a fight was, not who won it, until you've watched it or ticked "Show spoilers".
- **Any other match.** A recording, or a YouTube link and one look at the clock.

## How it knows where the fights are

Every Deadlock match has a public record of who died and when. Deaths within 18 seconds of each other are one fight. Bigger fights, one-sided fights, a player on a roll, full wipes and mid bosses score higher, and "Best 10 min" fills the time with the best of them.

Night Shift cuts highlights of its finals by hand, so there's an answer key. I read the clock off seven of those videos (32 games) and compared:

| | Deaths in the show's highlights that it also picked | Length a game |
|---|---|---|
| Best 10 min | 95% | 9.6 min |
| Best 5 min | 68% | 5.1 min |
| The show's own cut | | 6.1 min |

`npm run highlights` prints these numbers. On all 534 Night Shift games with a public record, the 10 minute cut kept 99% of the fights with five or more deaths.

## How it finds games in a recording

It looks at one picture every four seconds and reads two spots that never move on the show: the game clock and the match number. Each digit is compared with a stored picture of that digit. The match number is tiny, so it's averaged over many pictures first, then checked against the public record. If it can't be read, you type it in.

A recording of almost three hours takes less than a minute.

## Run it

You need Node 22.12 or newer.

```sh
npm install
npm run dev
npm test
```

To add a show to the front page, put its videos and start times in `tools/shows.json` and run `npm run library`.

| Folder | What's in it |
|---|---|
| `src/core` | Fights, picks, trims, links, wording. No browser code. |
| `src/tape` | Reading a recording and saving clips. |
| `src/ui` | The pages. |
| `tools` | Building the list of shows, and the check against the show's highlights. |

## Good to know

- Save clips in Chrome or Edge. Other browsers may not be able to make MP4 files.
- Open a finished recording, not one OBS is still writing. With Automatic File Splitting on, OBS has a "Split Recording File" hotkey: press it after a game and open that part while the show goes on.
- It needs the public record of the match. For public matches that's up about 3 minutes after the game. The show plays in private lobbies, and I haven't been able to time one of those live.
- Built for the [Night Shift Hackathon](https://hackathon.dlns.gg). Not affiliated with Night Shift or Valve.
- Match records come from [deadlock-api.com](https://deadlock-api.com). Video reading and writing by [Mediabunny](https://mediabunny.dev) (MPL-2.0). Match numbers for older shows were found with [dlns-stats](https://github.com/Jonesyboy07/dlns-stats-site) and [aleon143's match list](https://github.com/aleon143/deadlock-night-shift) (both MIT).
- An AI assistant (Claude) helped write the code and polish the interface. No generated art.
- MIT license. Night Shift is welcome to use it, change it, or host it.
