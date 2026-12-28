// Private store for watch time per device, shared by Feed and the YouTube Wait extension.
// Holds only { device id, phone/computer, date, seconds }. Every request needs the code in STATS_CODE.
import { createHash, timingSafeEqual } from "node:crypto";
import { get, put } from "@vercel/blob";
import { merge } from "../lib/merge.js";

const FILE = "stats.json";
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Cache-Control": "no-store",
};
const json = (body, status = 200) => Response.json(body, { status, headers });

function authorized(request) {
  const code = process.env.STATS_CODE;
  if (!code) return false;
  const hash = (s) => createHash("sha256").update(s).digest();
  return timingSafeEqual(hash(request.headers.get("authorization") || ""), hash(`Bearer ${code}`));
}

async function read() {
  const res = await get(FILE, { access: "private", useCache: false });
  if (!res?.stream) return { devices: {}, etag: undefined };
  return { ...(await new Response(res.stream).json()), etag: res.blob.etag };
}

export const OPTIONS = () => new Response(null, { status: 204, headers });

export async function GET(request) {
  if (!authorized(request)) return json({ error: "Wrong code" }, 401);
  return json({ devices: (await read()).devices });
}

export async function POST(request) {
  if (!authorized(request)) return json({ error: "Wrong code" }, 401);
  let update;
  try { update = JSON.parse((await request.text()).slice(0, 20000)); } catch { return json({ error: "Bad request" }, 400); }
  for (let tries = 0; ; tries++) {
    const { devices, etag } = await read();
    const next = merge(devices, update);
    if (!next) return json({ error: "Bad request" }, 400);
    if (JSON.stringify(next) === JSON.stringify(devices)) return json({ devices });
    try {
      // ifMatch: if the other device wrote in between, read again and redo the merge.
      await put(FILE, JSON.stringify({ devices: next }), {
        access: "private", contentType: "application/json", cacheControlMaxAge: 60, allowOverwrite: true, ...(etag ? { ifMatch: etag } : {}),
      });
      return json({ devices: next });
    } catch (e) {
      if (tries >= 3) throw e;
    }
  }
}
