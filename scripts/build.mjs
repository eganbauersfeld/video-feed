// Daily pipeline. Runs in GitHub Actions around 5am Denver time.
// Secrets: YT_API_KEY, GCAL_ICS_URL (optional, comma-separated), HISTORY_SALT (watch history).
// Without YT_API_KEY it builds from the cache only. Never logs calendar details.
import cfg from "../config.mjs";
import { readJson, writeJson } from "./lib/store.mjs";
import { createYouTube, QuotaExceeded } from "./lib/youtube.mjs";
import { localDate } from "./lib/time.mjs";
import { bookedToday } from "./lib/calendar.mjs";
import { todayWeather } from "./lib/weather.mjs";
import { dayTypeFor, budgetFor } from "./lib/budget.mjs";
import { checkChannels } from "./lib/channels.mjs";
import { refreshUploads, eligible } from "./lib/uploads.mjs";
import { selectPicks, toFeedPick } from "./lib/select.mjs";
import { loadSeenChecker } from "./lib/history.mjs";
import { pickNudge, targetSlot, nudgeLines } from "./lib/nudges.mjs";

const log = (...a) => console.log(...a);
const cacheOnly = process.argv.includes("--cache-only");
if (!process.env.YT_API_KEY && !cacheOnly) throw new Error("Missing YT_API_KEY (or pass --cache-only)");

const now = Date.now();
const today = localDate(new Date(now), cfg.timezone);
log(`Building feed for ${today} (location: ${cfg.location})`);

// a) Calendar -> day type and budget
const urls = (process.env.GCAL_ICS_URL || "").split(",").map((s) => s.trim()).filter(Boolean);
let cal = { ok: false, hours: 0, eventCount: null, gaps: [] };
if (urls.length) cal = await bookedToday(urls, today, cfg);
else log("No GCAL_ICS_URL set; assuming a normal day");
const dayType = cal.ok ? dayTypeFor(cal.hours, cfg) : "normal";
const budgetMinutes = budgetFor(dayType, today, cfg);
log(`Day: ${dayType}, budget ${budgetMinutes} min`);

// b) Weather
let weather = null;
try { weather = await todayWeather(cfg, today); } catch (e) { log(`Weather unavailable: ${e.message}`); }

// c) Uploads of the channels in channels.json, and nothing else
const channels = checkChannels(await readJson("channels.json"));
const cache = await readJson("cache/uploads.json", {});
const yt = cacheOnly ? null : createYouTube(process.env.YT_API_KEY, cfg.youtube.dailyUnitCap);
if (yt) await refreshUploads({ yt, cfg, channels, cache, now, log });

// d) Pick unseen videos, then make sure each one still plays
const seen = await readJson("seen.json", {});
const isSeen = await loadSeenChecker(seen, process.env.HISTORY_SALT, log);
let picks = selectPicks({ channels, cache, isSeen, now, cfg });
for (let tries = 0; yt && picks.length && tries < 3; tries++) {
  try {
    const ok = new Set((await yt.videos(picks.map((p) => p.videoId))).filter((v) => eligible(v, cfg)).map((v) => v.id));
    const gone = picks.filter((p) => !ok.has(p.videoId));
    if (!gone.length) break;
    for (const p of gone) delete cache[p.channel.id].videos[p.videoId];
    picks = selectPicks({ channels, cache, isSeen, now, cfg });
  } catch (e) {
    if (!(e instanceof QuotaExceeded)) throw e;
    log(`Quota: ${e.message}`);
    break;
  }
}
const all = Object.values(cache);
log(`Cache: ${all.reduce((n, c) => n + Object.keys(c.videos).length, 0)} videos, ${all.filter((c) => c.done).length}/${channels.length} back catalogs complete`);
if (yt) log(`YouTube units used: ${yt.used}`);

// e) Nudge. A rebuild on the same day keeps that day's nudge.
const nudgesSeen = await readJson("nudges-seen.json", { history: [], cycle: [] });
const nudges = await readJson("nudges.json");
const { slot, freeMinutes } = targetSlot({ gaps: cal.ok ? cal.gaps : [], dayType, tz: cfg.timezone });
const already = nudgesSeen.history.findLast((h) => h.date === today)?.id;
const nudge = nudges.find((n) => n.id === already) ||
  pickNudge(nudges, nudgesSeen, { today, weather, location: cfg.location, freeMinutes, slot }, cfg);
log(`Nudge: ${nudge ? nudge.id : "none eligible"} (${slot})`);

for (const p of picks) seen[p.videoId] = today;
await writeJson("cache/uploads.json", cache, { compact: true });
await writeJson("nudges-seen.json", nudgesSeen);
await writeJson("seen.json", seen, { compact: true });
await writeJson("feed.json", {
  date: today,
  generatedAt: new Date().toISOString(),
  dayType,
  eventCount: cal.ok ? cal.eventCount : null,
  budgetMinutes,
  weather,
  nudge: nudge && {
    id: nudge.id, minutes: nudge.minutes,
    lines: nudgeLines(nudge, Math.max(1, Math.round(budgetMinutes * 0.2)), weather, today),
  },
  picks: picks.map((p) => toFeedPick(p, now)),
});
log(`Feed for ${today}: ${picks.length} picks (${picks.filter((p) => !p.older).length} new) for a ${budgetMinutes}-min ${dayType} day`);
