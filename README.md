# Feed

A replacement for YouTube that helps me watch **less**: every morning it shows a handful of videos I haven't seen, only from the channels in `channels.json`. No search, no recommendations, no AI. A daily minute budget, set by how busy my calendar is, decides how much I can watch, and when it runs out the feed closes until tomorrow.

Live at https://eganbauersfeld.github.io/video-feed/ (installable as an app).

## How it works

Every day at about 5am Denver time, the **Refresh feed** GitHub Action runs `scripts/build.mjs`:

1. **Calendar.** Reads my private Google Calendar iCal feed(s) and counts the hours booked between 8am and 10pm. Under 2 hours is a **free** day (75 min), 2–5 hours is **normal** (30 min), and 5+ hours is **busy** (20 min). From Jan 3, 2027 the budget tapers down to floors of 30 / 20 / 15. Only the day type and event count are published; event titles and times never leave the Action.
2. **Weather.** Today's forecast from Open-Meteo for the location set in `config.mjs`.
3. **Uploads.** Reads the newest uploads of every channel in `channels.json` into `cache/uploads.json`. The back catalog is fetched once, over the first few days.
4. **Hard filters.** Drops Shorts (3:00 or less, or tagged #shorts), livestreams, premieres and VODs, and anything that can't be embedded.
5. **Never repeats.** Drops everything in `seen.json` (every video ever put in the feed) and in my watch history.
6. **Picks 12.** Uploads from the last 30 days come first, newest first. Quiet days fill up with older videos, preferring ones above their channel's median views. Max 2 per channel.
7. **Nudge.** Picks one "do this instead" suggestion from `nudges.json`, matched to the weather, my location and my biggest free block of time. The same suggestion never repeats within 30 days.
8. Commits `feed.json` and the state files, and GitHub Pages serves the page.

### API units per day

This is the free YouTube Data API. No paid API is used.

| Step | Units |
|---|---|
| Newest uploads: 1 page per channel | ~55 |
| Duration and views of those videos, 50 per call | ~50 |
| Check that the final picks still play | 1–2 |
| **Normal day** | **~110** |
| Back catalog, first few days only | up to ~385 |

Hard-capped at 500 in `config.mjs`. The free quota is 10,000.

### Add or remove a channel

Edit `channels.json`: one line per channel with `name`, `id` and an optional `label` shown on its cards. To find an ID, open the channel on YouTube, then **More → Share channel → Copy channel ID**. The next daily run picks it up.

**Hide this channel** on a card does the removal for you: it opens a prefilled GitHub issue, and submitting it runs `hide-channel.yml`, which edits `channels.json` and closes the issue. Only issues from the repo owner count.

### The page

- **Start of the day:** pick 20, 30, 60 or 75 minutes. The calendar's suggestion is highlighted. Once you pick, it's locked until midnight. The choice is saved on each device separately.
- **Top:** the nudge, then the minute meter. It turns amber at 80% and red at 100%. It counts only seconds actually played (YouTube IFrame API), stored on each device per local date, and resets at midnight.
- **At 100%:** the current video can finish, then every other pick greys out and the nudge becomes the main message. There's no override.
- **Seen it** and **Not interested** both remove a video without playing it, for good. Playing one marks it seen too.
- **Watching:** a pick opens on its own view with a youtube-nocookie embed. Related videos are off, autoplay is off, and the title links and end screen are covered. Nothing on the page links out to youtube.com.

### Phone and computer stats

The bottom of the page shows time watched today and over the last 7 days, split into phone and computer. Computer time includes YouTube itself, from the [YouTube Wait](https://github.com/eganbauersfeld/youtube-wait) extension. Phone time is Feed only. It doesn't change the daily limit. The same numbers pop up once on each device the first time you open Feed each day, and again when the day's total reaches 1h 30m.

The numbers are shared through `stats-api/`, a small Vercel function with a private store. It holds a random device ID, phone or computer, and seconds per date, and nothing about what was watched. Each device needs the sync code (`https://.../api/stats#code`) pasted in once. To deploy your own, create a Vercel project from `stats-api/`, connect a private Blob store, and set `STATS_CODE` to a long random string.

## Files

| File | What it is |
|---|---|
| `config.mjs` | Every tunable number: budgets, taper, location, unit cap, picks per day |
| `channels.json` | The only channels the feed reads |
| `nudges.json` | "Do this instead" ideas |
| `feed.json` | Today's feed (what the page reads) |
| `seen.json` | Every video ever served, so nothing repeats |
| `history/watched-hashes.json` | Keyed hashes of my Takeout watch history (see below) |
| `stats.js`, `stats-api/` | Phone and computer stats, and the function that shares them |
| `cache/uploads.json`, `nudges-seen.json` | What the pipeline caches |

## Setup (Windows)

### 1. YouTube API key → `YT_API_KEY` (already done)

1. Go to https://console.cloud.google.com and create a project, e.g. "video-feed".
2. Open **APIs & Services → Library**, search for **YouTube Data API v3**, and click **Enable**.
3. Open **APIs & Services → Credentials → Create credentials → API key**.
4. Click the new key and, under **API restrictions**, choose **Restrict key → YouTube Data API v3**. Save.

### 2. Google Calendar → `GCAL_ICS_URL`

1. Open https://calendar.google.com on a computer and click the **gear → Settings**.
2. In the left sidebar under **Settings for my calendars**, click a calendar you want counted.
3. Scroll to **Integrate calendar** and copy **Secret address in iCal format** (it ends in `basic.ics`).
4. Repeat for each calendar and join the addresses with commas, no spaces.

Treat these like passwords: anyone with the address can read that calendar. If one leaks, use **Reset** on the same settings page.

### 3. Add the secrets

In PowerShell, run each command and paste the value when asked. Input is hidden.

```powershell
gh secret set GCAL_ICS_URL --repo eganbauersfeld/video-feed
```

Or use the website: repo **Settings → Secrets and variables → Actions → New repository secret**.

**Pages** is already on (**Settings → Pages → Deploy from a branch → main / root**).

### 4. Install the app

- **iPhone:** open the site in Safari, tap **Share → Add to Home Screen → Add**.
- **Brave on Windows:** open the site, then click the install icon at the right end of the address bar, or **Menu → Install Feed** (sometimes under **Save, share and cast**).

### 5. Watch history

So nothing I've already seen gets picked:

1. Go to https://takeout.google.com and click **Deselect all**. Tick **YouTube and YouTube Music**.
2. Under **All YouTube data included**, keep only **history**. Under **Multiple formats**, set History to **JSON**.
3. Export, unzip, and copy `watch-history.json` into `history/`. It's gitignored and never committed.
4. Run `npm run import-history`. If there's no key yet, it creates one in `.local/history-salt` and prints a command to save it as the `HISTORY_SALT` secret.
5. Commit `history/watched-hashes.json`. Re-export every few months and repeat steps 3–5.

The repo is public, so the raw history never goes in it. Only keyed hashes do, and they can't be checked against video IDs without the secret. While `HISTORY_SALT` isn't set, the feed plays safe and only uses videos uploaded after the export.

## Later (not built yet)

- One shared daily limit across devices (the limit is per device; only the stats are combined)
