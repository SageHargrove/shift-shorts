# Shift Shorts

**Any Deadlock Night Shift match in about ten minutes, on the show's own video, without spoilers.**

Watch it: https://sagehargrove.github.io/shift-shorts/

![Night Shift #68 playing in Shift Shorts, next to a time card with a stamped row for every fight so far](docs/watch.jpg)

A Night Shift broadcast runs for hours. Shift Shorts plays the fights that mattered and skips the rest. Between two parts it tells you what you missed, like "Six minutes later. Cloud9 took a walker and two guardians. Cloud9 led by about 6k souls." Nothing on the page says who won until you've seen it.

It plays the show's real YouTube video, so the views and the ads still count for Night Shift.

## What you can do with it

- **Catch up.** Pick a match from the rack and clock in. Choose 5 minutes, 10 minutes, or every fight.
- **Cut any other match.** Paste a YouTube link and a match number, look at the game clock once, and you get a link you can post. No account, and nothing to install.
- **Edit a recap.** "Cut list for editors" saves the time of every part in the video as a spreadsheet, with who stood out and what happened.

## How it picks

Every Deadlock match has a public record: who died and when, which buildings fell, who took the mid boss. Shift Shorts turns that into a cut.

1. Deaths within 18 seconds of each other are one fight. A fight gets points for its size, for how one-sided it was, for one player getting several kills in 20 seconds, and for a full team wipe.
2. Mid bosses get points too. A stolen Rejuvenator gets a lot.
3. The ending and the biggest fight always make it. The rest go in by points for the time they take, until the time is used up.
4. It never skips more than seven minutes if something in them was worth a look.

On all 534 Night Shift games with a public record, the ten minute cut kept 99% of the fights with five or more deaths, start to finish. The games were 32 minutes long on average.

## Checked against the show's own editors

Night Shift cuts highlights of its finals by hand, so there's an answer key. I read the game clock off those videos for seven shows, 32 games in all, and set the rules above to match what the editors picked.

Of the 880 deaths in their highlights, the ten minute cut has 95% and the five minute cut has 68%. Theirs run about six minutes a game, so the ten minute cut also has things they left out. `npm run highlights` shows the numbers.

## Lining up the video

The match record runs on game time and the video doesn't, so each game needs one number: the second in the video where the game clock starts. Pauses are in the record, so they're handled.

For the matches on the rack, that number was read off the clock on the broadcast at three to seven points in every game. All of them agreed to within two seconds, pauses included.

## Run it

You need Node 22.12 or newer.

```sh
npm install
npm run dev
```

`npm test` runs the tests. To add a show, put its videos and start times in `tools/shows.json` and run `npm run library`.

## Good to know

- Built for the [Night Shift Hackathon](https://hackathon.dlns.gg). It isn't affiliated with Night Shift or Valve.
- Match records come from [deadlock-api.com](https://deadlock-api.com). Match numbers for older shows were found with [dlns-stats](https://github.com/Jonesyboy07/dlns-stats-site) and [aleon143's match list](https://github.com/aleon143/deadlock-night-shift) (both MIT).
- An AI assistant (Claude) helped write the code and polish the interface. There's no generated art in it.
- MIT license. Night Shift is welcome to use it, change it, or host it.
