// Keeps cache/uploads.json: every eligible upload of every channel in channels.json.
// cache[channelId] = { scannedAt, next: page token | null, done, videos: { id: { title, published, seconds, views } } }
import { QuotaExceeded, isoSeconds } from "./youtube.mjs";

const DAY = 86400e3;
const RESERVE = 5; // units kept back for checking the final picks

// The hard filters: no Shorts, no livestreams/premieres/VODs, and it has to be playable in the embed.
export function eligible(v, cfg) {
  const s = v.snippet;
  const live = v.liveStreamingDetails || (s.liveBroadcastContent && s.liveBroadcastContent !== "none");
  const short = isoSeconds(v.contentDetails?.duration) < cfg.youtube.minSeconds || /#shorts?\b/i.test(`${s.title} ${s.description || ""}`);
  const playable = v.status?.embeddable !== false && (v.status?.privacyStatus ?? "public") === "public";
  return !live && !short && playable;
}

export async function refreshUploads({ yt, cfg, channels, cache, now, log }) {
  const listed = new Set(channels.map((c) => c.id));
  for (const id of Object.keys(cache)) if (!listed.has(id)) delete cache[id];

  const idsOf = (page) => (page.items || []).map((i) => i.contentDetails.videoId);
  async function store(byVideo) { // Map(videoId -> channelId)
    for (const v of await yt.videos([...byVideo.keys()])) {
      const videos = cache[byVideo.get(v.id)].videos;
      if (!eligible(v, cfg)) { delete videos[v.id]; continue; }
      videos[v.id] = {
        title: v.snippet.title, published: v.snippet.publishedAt,
        seconds: isoSeconds(v.contentDetails.duration), views: +v.statistics?.viewCount || 0,
      };
    }
  }

  try {
    // 1. Newest uploads of every channel, back to the last scan (or the "new" window the first time).
    const found = new Map();
    const scanned = [];
    let failed = 0;
    for (const c of channels) {
      const entry = (cache[c.id] ??= { scannedAt: null, next: null, done: false, videos: {} });
      const since = entry.scannedAt ? Date.parse(entry.scannedAt) : now - cfg.feed.newDays * DAY;
      try {
        let page, oldest;
        do {
          page = await yt.uploads(c.id, page?.nextPageToken);
          for (const id of idsOf(page)) found.set(id, c.id);
          oldest = Math.min(...(page.items || []).map((i) => Date.parse(i.contentDetails.videoPublishedAt)).filter(Number.isFinite));
        } while (page.nextPageToken && oldest > since && oldest !== Infinity);
        scanned.push([entry, page.nextPageToken || null]);
      } catch (e) {
        if (e instanceof QuotaExceeded) throw e;
        failed++;
        log(`  ${c.name} skipped: ${e.message.replace(/\s+/g, " ").slice(0, 160)}`);
      }
    }
    if (channels.length && failed === channels.length) throw new Error("Every channel failed; check YT_API_KEY");
    await store(found);
    for (const [entry, next] of scanned) {
      if (!entry.scannedAt) { entry.next = next; entry.done = !next; }
      entry.scannedAt = new Date(now).toISOString();
    }
    log(`Newest uploads read: ${yt.used} units`);

    // 2. Back catalog, once: one older page per channel per round until everything is cached.
    for (let open = true; open;) {
      open = false;
      for (const c of channels) {
        const entry = cache[c.id];
        if (entry.done || !entry.next) continue;
        if (yt.remaining() < 2 + RESERVE) return;
        try {
          const page = await yt.uploads(c.id, entry.next);
          await store(new Map(idsOf(page).map((id) => [id, c.id])));
          entry.next = page.nextPageToken || null;
          entry.done = !entry.next;
          open = true;
        } catch (e) {
          if (e instanceof QuotaExceeded) throw e;
          log(`  ${c.name} back catalog paused: ${e.message.replace(/\s+/g, " ").slice(0, 160)}`);
        }
      }
    }
  } catch (e) {
    if (!(e instanceof QuotaExceeded)) throw e;
    log(`Quota: ${e.message}. Using what's cached.`);
  }
}
