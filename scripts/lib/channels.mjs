// channels.json is the only source of videos: one { name, id, label? } per line.
import { writeFile } from "node:fs/promises";

export function checkChannels(list) {
  const ids = new Set();
  for (const c of list) {
    if (!c.name || !/^UC[\w-]{22}$/.test(c.id || "")) throw new Error(`channels.json: "${c.name || "?"}" needs a channel ID like UC... (24 characters)`);
    if (ids.has(c.id)) throw new Error(`channels.json: ${c.name} is listed twice`);
    ids.add(c.id);
  }
  return list;
}

export const formatChannels = (list) => `[\n${list.map((c) => "  " + JSON.stringify(c)).join(",\n")}\n]\n`;
export const writeChannels = (list) => writeFile("channels.json", formatChannels(list));
