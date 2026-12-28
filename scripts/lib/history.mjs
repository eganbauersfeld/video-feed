// "Never repeat": seen.json (everything ever served) + the Takeout watch history.
// The watch history is private, so the public repo only stores keyed hashes of the video IDs
// (history/watched-hashes.json). The key is the HISTORY_SALT secret; without it the hashes reveal nothing.
import { createHmac } from "node:crypto";
import { readJson } from "./store.mjs";

export const hashId = (salt, id) => createHmac("sha256", salt).update(id).digest("hex").slice(0, 16);

// Returns isSeen({ videoId, published }).
export function seenChecker({ seen, raw, hashed, salt, log = () => {} }) {
  if (raw) {
    const ids = new Set(raw.map((w) => w.titleUrl?.match(/[?&]v=([\w-]{11})/)?.[1]).filter(Boolean));
    log(`Watch history: ${ids.size} videos (raw file)`);
    return (v) => v.videoId in seen || ids.has(v.videoId);
  }
  if (!hashed) return (v) => v.videoId in seen;
  // `check` proves the key is the one the hashes were made with; a mistyped key would match nothing.
  if (salt && hashId(salt, "check") === hashed.check) {
    const hashes = new Set(hashed.hashes);
    log(`Watch history: ${hashes.size} videos (hashed)`);
    return (v) => v.videoId in seen || hashes.has(hashId(salt, v.videoId));
  }
  // Can't read the hashes: only trust videos uploaded after the history ends, which can't be in it.
  log(`HISTORY_SALT is ${salt ? "wrong" : "not set"}: only using videos uploaded after ${hashed.through}`);
  return (v) => v.videoId in seen || !hashed.through || v.published <= hashed.through;
}

export async function loadSeenChecker(seen, salt, log) {
  return seenChecker({
    seen, log, salt: salt?.trim(),
    raw: await readJson("history/watch-history.json", null),
    hashed: await readJson("history/watched-hashes.json", null),
  });
}
