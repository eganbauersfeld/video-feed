// Picks today's videos from the cache: unseen new uploads (newest first), then unseen back catalog.
import { median } from "./youtube.mjs";

const DAY = 86400e3;

function shuffle(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function selectPicks({ channels, cache, isSeen, now, cfg, rand = Math.random }) {
  const { picksPerDay, maxPerChannel, newDays } = cfg.feed;
  const fresh = [];
  const beats = new Map(); // channel -> older unseen videos above its median views
  const rest = new Map();
  for (const c of channels) {
    const all = Object.entries(cache[c.id]?.videos || {}).map(([videoId, v]) => ({ videoId, ...v, channel: c }));
    const mid = median(all.map((v) => v.views));
    const open = shuffle(all.filter((v) => !isSeen(v)), rand);
    const old = [];
    for (const v of open) {
      if (now - Date.parse(v.published) <= newDays * DAY) fresh.push(v);
      else old.push({ ...v, older: true, ratio: mid ? v.views / mid : 1 });
    }
    beats.set(c.id, old.filter((v) => v.ratio > 1));
    rest.set(c.id, old.filter((v) => v.ratio <= 1));
  }

  const picks = [];
  const count = {};
  const add = (v) => {
    if (picks.length >= picksPerDay || (count[v.channel.id] || 0) >= maxPerChannel) return;
    count[v.channel.id] = (count[v.channel.id] || 0) + 1;
    picks.push(v);
  };
  fresh.sort((a, b) => Date.parse(b.published) - Date.parse(a.published)).forEach(add);
  // Fill up from the back catalog, one per channel per round in random order.
  const order = shuffle(channels, rand);
  for (const pool of [beats, rest]) {
    for (let round = 0; round < maxPerChannel; round++) for (const c of order) if (pool.get(c.id)[round]) add(pool.get(c.id)[round]);
  }
  return picks;
}

export function why(v, now) {
  if (v.older) {
    const year = `From ${v.published.slice(0, 4)}`;
    return v.ratio >= 1.1 ? `${year}, ${v.ratio >= 10 ? Math.round(v.ratio) : +v.ratio.toFixed(1)}x this channel's usual views` : year;
  }
  const days = Math.floor((now - Date.parse(v.published)) / DAY);
  return days < 1 ? "New in the last day" : `New, ${days} day${days === 1 ? "" : "s"} ago`;
}

export const toFeedPick = (v, now) => ({
  videoId: v.videoId, title: v.title, channel: v.channel.name, channelId: v.channel.id, thread: v.channel.label || null,
  seconds: v.seconds, published: v.published, older: !!v.older, why: why(v, now),
});
