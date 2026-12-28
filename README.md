# Shift Shorts

Every fight in a Deadlock Night Shift match, in a list. Tick the ones you want, trim them, save them as clips.

https://sagehargrove.github.io/shift-shorts/

![A Night Shift match: the video with a bar of every fight under it, the clip being trimmed, and the list of fights on the right](docs/match.jpg)

## Making clips

Open the show's recording. It reads the game clock and the match number off the screen, so it knows which game it's looking at and where the fights are. Tick what you want, drag the ends to trim, press Save. You get MP4s, wide or tall.

No recording? If you own the channel or edit for it, sign in under "From Twitch". It finds the games in the broadcast by itself and Twitch cuts the clips, even while the show is still on.

It all runs in the browser. Nothing gets uploaded and there's nothing to install. "Try the sample" on the front page opens a drawn recording if you don't have one.

You can also just watch. Shows on the front page play from Night Shift's YouTube and jump from pick to pick. Copy link shares your picks.

## How it finds the fights

Every match has a public record of who died and when. Deaths within 18 seconds of each other are one fight. Bigger fights, one-sided fights, full wipes and mid bosses score higher, and "Best 10 min" takes the best ones until the time is full.

Night Shift cuts highlights of its finals by hand, so I checked against seven of those videos (32 games):

| | Deaths in their highlights that it also picked | Length per game |
|---|---|---|
| Best 10 min | 95% | 9.6 min |
| Best 5 min | 68% | 5.1 min |
| Their own cut | | 6.1 min |

`npm run highlights` prints these numbers.

## How it reads a recording

It looks at one picture every four seconds and compares the digits with stored ones. The match number is tiny, so it averages many pictures first and then checks the number against the match record. If it still can't tell, you type it in.

## How it works with Twitch

It asks the match service for games the show's teams played during the broadcast, and works out where they are from when they began. You type in what the game clock says once, so it's right to the second. Then Twitch makes the clips through [its own API](https://dev.twitch.tv/docs/api/reference/clips/) and the page trims them.

Twitch clips can't be longer than a minute, so a long fight is put together from a few of them. They stay on the channel's clips page. The pass Twitch gives out stays in the tab and is gone when you close it.

If you host this somewhere else, make your own app at [dev.twitch.tv/console](https://dev.twitch.tv/console) and put its client ID in `src/twitch/account.ts`.

## Running it

Needs Node 22.12 or newer.

```sh
npm install
npm run dev
npm test
```

To add a show, put its videos and start times in `tools/shows.json` and run `npm run library`.

| Folder | What's in it |
|---|---|
| `src/core` | Fights, picks, trims, links, wording. No browser code. |
| `src/tape` | Reading a recording and saving clips |
| `src/twitch` | Signing in, broadcasts, and clips made by Twitch |
| `src/ui` | The pages |
| `tools` | The list of shows, and the check against the show's highlights |

## Notes

- Saving needs Chrome or Edge.
- It can't open a recording OBS is still writing. Turn on Automatic File Splitting in OBS and set a key for "Split Recording File". Then you can open game 1 while game 2 is on.
- The fights come from the public match record. For private games that's usually out 2 to 10 minutes after the end. Until then you can cut by hand, and the fights fill in by themselves.
- Match records: [deadlock-api.com](https://deadlock-api.com). Video: [Mediabunny](https://mediabunny.dev) (MPL-2.0). Older match numbers: [dlns-stats](https://github.com/Jonesyboy07/dlns-stats-site) and [aleon143's list](https://github.com/aleon143/deadlock-night-shift) (both MIT).
- Claude helped write the code and polish the interface. No generated art.
- Made for the [Night Shift Hackathon](https://hackathon.dlns.gg). Not affiliated with Night Shift or Valve. MIT license, so Night Shift can use it, change it or host it.
