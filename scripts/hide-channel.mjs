// "Hide this channel": removes one channel from channels.json and its videos from today's feed.
// Run by the Hide channel workflow. ISSUE_TITLE looks like "hide-channel UCxxxxxxxxxxxxxxxxxxxxxx".
import { readJson, writeJson } from "./lib/store.mjs";
import { writeChannels } from "./lib/channels.mjs";

const id = (process.env.ISSUE_TITLE || "").match(/^hide-channel (UC[\w-]{22})$/)?.[1];
if (!id) throw new Error("Issue title is not a valid hide-channel request");

const channels = await readJson("channels.json");
const hit = channels.find((c) => c.id === id);
if (hit) await writeChannels(channels.filter((c) => c !== hit));
const feed = await readJson("feed.json", null);
if (feed?.picks.some((p) => p.channelId === id)) {
  feed.picks = feed.picks.filter((p) => p.channelId !== id);
  await writeJson("feed.json", feed);
}
console.log(hit ? `Removed ${hit.name} from channels.json` : "That channel was already removed");
