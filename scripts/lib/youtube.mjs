// Thin YouTube Data API v3 client with a hard daily unit cap. Both calls used here cost 1 unit.
const API = "https://www.googleapis.com/youtube/v3";

export class QuotaExceeded extends Error {}

export function createYouTube(key, cap) {
  let used = 0;
  async function call(path, params) {
    if (used + 1 > cap) throw new QuotaExceeded(`Unit cap ${cap} reached (${used} used)`);
    used++;
    const url = new URL(`${API}/${path}`);
    for (const [k, v] of Object.entries({ ...params, key })) {
      if (v !== undefined && v !== null) url.searchParams.set(k, v);
    }
    const res = await fetch(url);
    if (!res.ok) {
      const body = await res.text();
      if (res.status === 403 && /quotaExceeded|dailyLimitExceeded/.test(body)) {
        used = cap; // Google's daily quota is gone: make every later call stop immediately
        throw new QuotaExceeded("YouTube daily quota used up (resets at midnight Pacific)");
      }
      throw new Error(`${path} ${res.status}: ${body.replace(key, "***").slice(0, 300)}`);
    }
    return res.json();
  }

  return {
    get used() { return used; },
    remaining: () => cap - used,
    async videos(ids) {
      const out = [];
      for (let i = 0; i < ids.length; i += 50) {
        const data = await call("videos", {
          part: "snippet,contentDetails,statistics,status,liveStreamingDetails", id: ids.slice(i, i + 50).join(","), maxResults: 50,
        });
        out.push(...(data.items || []));
      }
      return out;
    },
    uploads: (channelId, pageToken) =>
      call("playlistItems", { part: "contentDetails", playlistId: "UU" + channelId.slice(2), maxResults: 50, pageToken }),
  };
}

export function isoSeconds(iso = "") {
  const m = iso.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) || [];
  return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0);
}

export function median(nums) {
  const a = nums.filter((n) => Number.isFinite(n)).sort((x, y) => x - y);
  if (!a.length) return 0;
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}
