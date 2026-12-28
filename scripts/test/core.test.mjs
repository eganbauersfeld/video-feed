import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import cfg from "../../config.mjs";
import { budgetFor, dayTypeFor } from "../lib/budget.mjs";
import { zonedTime, localDate } from "../lib/time.mjs";
import { pickNudge, eligible, targetSlot } from "../lib/nudges.mjs";
import { checkChannels, formatChannels } from "../lib/channels.mjs";
import { refreshUploads, eligible as eligibleVideo } from "../lib/uploads.mjs";
import { selectPicks, toFeedPick } from "../lib/select.mjs";
import { seenChecker, hashId } from "../lib/history.mjs";
import { QuotaExceeded } from "../lib/youtube.mjs";
import { bookedToday } from "../lib/calendar.mjs";

test("day types", () => {
  assert.equal(dayTypeFor(1.9, cfg), "free");
  assert.equal(dayTypeFor(2, cfg), "normal");
  assert.equal(dayTypeFor(4.9, cfg), "normal");
  assert.equal(dayTypeFor(5, cfg), "busy");
});

test("budget holds before taper, then steps down to floors", () => {
  assert.equal(budgetFor("free", "2026-12-20", cfg), 75);
  assert.equal(budgetFor("free", "2027-01-03", cfg), 75);
  assert.equal(budgetFor("free", "2027-01-09", cfg), 75);
  assert.equal(budgetFor("free", "2027-01-10", cfg), 70);
  assert.equal(budgetFor("free", "2027-02-28", cfg), 35);
  assert.equal(budgetFor("free", "2028-01-01", cfg), 30);
  assert.equal(budgetFor("normal", "2027-01-17", cfg), 25);
  assert.equal(budgetFor("normal", "2027-06-01", cfg), 20);
  assert.equal(budgetFor("busy", "2027-01-31", cfg), 15);
  assert.equal(budgetFor("busy", "2028-01-01", cfg), 15);
});

test("timezone math", () => {
  assert.equal(zonedTime("2026-11-25", 8, "America/Denver").toISOString(), "2026-11-25T15:00:00.000Z");
  assert.equal(zonedTime("2026-07-01", 8, "America/Denver").toISOString(), "2026-07-01T14:00:00.000Z");
  assert.equal(localDate(new Date("2026-11-26T05:00:00Z"), "America/Denver"), "2026-11-25");
});

const N = [
  { id: "a", text: "A", tags: ["indoor"], minutes: 20, bestTime: "evening" },
  { id: "b", text: "B", tags: ["outdoor", "good-weather"], minutes: 30, bestTime: "afternoon" },
  { id: "c", text: "C", tags: ["outdoor", "loveland"], minutes: 30, bestTime: "afternoon" },
  { id: "d", text: "D", tags: ["indoor"], minutes: 90, bestTime: "afternoon" },
];

test("nudge eligibility: weather, location, free time", () => {
  const ids = (x) => x.map((n) => n.id).sort().join("");
  assert.equal(ids(eligible(N, { weather: { goodWeather: false }, location: "boulder", freeMinutes: null })), "ad");
  assert.equal(ids(eligible(N, { weather: { goodWeather: true }, location: "loveland", freeMinutes: 60 })), "abc");
});

test("nudges never repeat within 30 days and cycle through all", () => {
  const seen = { history: [], cycle: [] };
  const used = [];
  const base = { weather: { goodWeather: true }, location: "boulder", freeMinutes: null, slot: "afternoon" };
  for (let i = 0; i < 3; i++) {
    const today = `2026-12-0${i + 1}`;
    used.push(pickNudge(N, seen, { ...base, today }, cfg)?.id ?? null);
  }
  assert.deepEqual(used.slice(0, 3).sort(), ["a", "b", "d"]);
  // Day 4: everything eligible used within 30 days -> nothing.
  assert.equal(pickNudge(N, seen, { ...base, today: "2026-12-04" }, cfg), null);
  // 31 days after the first pick it comes back.
  assert.ok(pickNudge(N, seen, { ...base, today: "2027-01-01" }, cfg));
});

test("nudge slot from biggest free gap", () => {
  const start = zonedTime("2026-11-25", 13, "America/Denver").getTime();
  assert.equal(targetSlot({ gaps: [{ start, minutes: 180 }], dayType: "normal", tz: "America/Denver" }).slot, "afternoon");
  assert.equal(targetSlot({ gaps: [], dayType: "busy", tz: "America/Denver" }).slot, "night");
});

test("calendar: hours, overlaps, recurring, all-day and free events", async () => {
  const ics = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VTIMEZONE
TZID:America/Denver
BEGIN:STANDARD
DTSTART:19701101T020000
RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU
TZOFFSETFROM:-0600
TZOFFSETTO:-0700
END:STANDARD
BEGIN:DAYLIGHT
DTSTART:19700308T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU
TZOFFSETFROM:-0700
TZOFFSETTO:-0600
END:DAYLIGHT
END:VTIMEZONE
BEGIN:VEVENT
UID:1
DTSTART;TZID=America/Denver:20261125T090000
DTEND;TZID=America/Denver:20261125T110000
SUMMARY:Secret meeting
END:VEVENT
BEGIN:VEVENT
UID:2
DTSTART;TZID=America/Denver:20261125T100000
DTEND;TZID=America/Denver:20261125T120000
SUMMARY:Overlap
END:VEVENT
BEGIN:VEVENT
UID:3
DTSTART;TZID=America/Denver:20261102T140000
DTEND;TZID=America/Denver:20261102T150000
RRULE:FREQ=WEEKLY;BYDAY=WE
SUMMARY:Weekly class
END:VEVENT
BEGIN:VEVENT
UID:4
DTSTART;VALUE=DATE:20261125
DTEND;VALUE=DATE:20261126
SUMMARY:All day
END:VEVENT
BEGIN:VEVENT
UID:5
DTSTART;TZID=America/Denver:20261125T180000
DTEND;TZID=America/Denver:20261125T200000
TRANSP:TRANSPARENT
SUMMARY:Free time
END:VEVENT
BEGIN:VEVENT
UID:6
DTSTART;TZID=America/Denver:20261125T060000
DTEND;TZID=America/Denver:20261125T090000
SUMMARY:Early, partly outside window
END:VEVENT
END:VCALENDAR`;
  const server = createServer((_, res) => res.end(ics)).listen(0);
  const url = `http://127.0.0.1:${server.address().port}/cal.ics`;
  try {
    const r = await bookedToday([url], "2026-11-25", cfg);
    // 8-9 (1h, clipped) + 9-12 (3h merged) + 14-15 (1h recurring Wednesday) = 5h
    assert.equal(r.ok, true);
    assert.equal(r.hours, 5);
    assert.equal(r.eventCount, 4);
    assert.equal(JSON.stringify(r).includes("Secret"), false);
  } finally {
    server.close();
  }
});

// ---------- Channels, uploads, picks ----------
const NOW = Date.parse("2026-12-28T12:00:00Z");
const ago = (days) => new Date(NOW - days * 86400e3).toISOString();
const chan = (n) => ({ name: `C${n}`, id: "UC" + String(n).padStart(22, "0") });
const vid = (published, views = 100) => ({ title: "t", published, seconds: 600, views });
const never = () => false;

test("channels.json is valid and round-trips", () => {
  const text = readFileSync("channels.json", "utf8");
  assert.equal(formatChannels(checkChannels(JSON.parse(text))), text);
  assert.throws(() => checkChannels([{ name: "x", id: "@handle" }]));
  assert.throws(() => checkChannels([chan(1), chan(1)]));
});

test("hard filters: Shorts, live, premieres, unplayable", () => {
  const v = (o = {}) => ({
    snippet: { title: "A video", description: "", liveBroadcastContent: "none", ...o.snippet },
    contentDetails: { duration: o.duration || "PT10M" }, status: { embeddable: true, privacyStatus: "public", ...o.status },
    ...(o.live ? { liveStreamingDetails: {} } : {}),
  });
  assert.equal(eligibleVideo(v(), cfg), true);
  assert.equal(eligibleVideo(v({ duration: "PT3M1S" }), cfg), true);
  assert.equal(eligibleVideo(v({ duration: "PT3M" }), cfg), false);
  assert.equal(eligibleVideo(v({ snippet: { title: "wow #shorts" } }), cfg), false);
  assert.equal(eligibleVideo(v({ live: true }), cfg), false);
  assert.equal(eligibleVideo(v({ snippet: { liveBroadcastContent: "upcoming" } }), cfg), false);
  assert.equal(eligibleVideo(v({ status: { embeddable: false } }), cfg), false);
});

test("picks: new first and newest first, max 2 per channel, then back catalog above median", () => {
  const channels = [1, 2, 3].map(chan);
  const [a, b, c] = channels.map((x) => x.id);
  const cache = {
    [a]: { videos: { a1: vid(ago(1)), a2: vid(ago(3)), a3: vid(ago(4)), aOld: vid(ago(400), 9999) } },
    [b]: { videos: { b1: vid(ago(2)), bHit: vid(ago(500), 900), bMeh: vid(ago(600), 50) } },
    [c]: { videos: { cSeen: vid(ago(1)), cHit: vid(ago(500), 900), cMeh: vid(ago(600), 50), cMeh2: vid(ago(700), 60) } },
    UCnotlisted: { videos: { zz: vid(ago(0)) } },
  };
  const picks = selectPicks({ channels, cache, isSeen: (v) => v.videoId === "cSeen", now: NOW, cfg });
  const ids = picks.map((p) => p.videoId);
  assert.deepEqual(ids.slice(0, 3), ["a1", "b1", "a2"]);
  assert.deepEqual(ids.slice(3, 5).sort(), ["bHit", "cHit"]);
  assert.equal(ids.length, 6); // cMeh or cMeh2 fills C3's second slot
  for (const x of channels) assert.ok(picks.filter((p) => p.channel.id === x.id).length <= 2);
  assert.equal(toFeedPick(picks[0], NOW).thread, null);
  assert.equal(toFeedPick(picks[0], NOW).why, "New, 1 day ago");
});

test("picks stop at picksPerDay", () => {
  const channels = Array.from({ length: 20 }, (_, i) => chan(i));
  const cache = Object.fromEntries(channels.map((c, i) => [c.id, { videos: { ["v" + i]: vid(ago(i / 10)) } }]));
  assert.equal(selectPicks({ channels, cache, isSeen: never, now: NOW, cfg }).length, cfg.feed.picksPerDay);
});

test("seen: served, watched (hashed), and the no-key fallback", () => {
  const hashed = { through: "2026-11-25T18:00:00Z", check: hashId("k", "check"), hashes: [hashId("k", "watched")] };
  const v = (videoId, published = "2020-01-01T00:00:00Z") => ({ videoId, published });
  const withKey = seenChecker({ seen: { served: "2026-12-01" }, hashed, salt: "k" });
  assert.deepEqual(["served", "watched", "other"].map((id) => withKey(v(id))), [true, true, false]);
  assert.equal(seenChecker({ seen: {}, hashed, salt: "typo" })(v("watched")), true);
  const noKey = seenChecker({ seen: {}, hashed });
  assert.equal(noKey(v("other")), true); // could have been watched, so never shown
  assert.equal(noKey(v("other", "2026-12-01T00:00:00Z")), false);
});

// Fake channel with n uploads, one a day, newest first.
function fakeYT(n, cap) {
  let used = 0;
  const spend = () => { if (used + 1 > cap) throw new QuotaExceeded("cap"); used++; };
  return {
    get used() { return used; }, remaining: () => cap - used,
    async uploads(id, token) {
      spend();
      const at = +(token || 0);
      const items = [];
      for (let i = at; i < Math.min(n, at + 50); i++) items.push({ contentDetails: { videoId: `${id.slice(-1)}-${i}`, videoPublishedAt: ago(i) } });
      return { items, nextPageToken: at + 50 < n ? String(at + 50) : undefined };
    },
    async videos(ids) {
      const out = [];
      for (let i = 0; i < ids.length; i += 50) {
        spend();
        for (const id of ids.slice(i, i + 50)) out.push({ id, snippet: { title: id, publishedAt: ago(+id.split("-")[1]) }, contentDetails: { duration: "PT5M" }, statistics: { viewCount: "5" } });
      }
      return out;
    },
  };
}

test("uploads: back catalog fetched once within the cap, resumes, drops removed channels", async () => {
  const channels = [chan(1), chan(2)];
  const cache = { UCgone: { videos: {} } };
  const run = (yt) => refreshUploads({ yt, cfg, channels, cache, now: NOW, log: () => {} });
  const count = () => Object.values(cache).reduce((n, c) => n + Object.keys(c.videos).length, 0);
  const first = fakeYT(230, 12);
  await run(first);
  assert.ok(first.used <= 12);
  assert.equal("UCgone" in cache, false);
  assert.ok(count() > 100 && count() < 460);
  await run(fakeYT(230, 100));
  assert.equal(count(), 460);
  assert.ok(Object.values(cache).every((c) => c.done));
  const daily = fakeYT(230, 100);
  await run(daily);
  assert.equal(daily.used, 4); // 1 page per channel + 100 videos in 2 batches
});
