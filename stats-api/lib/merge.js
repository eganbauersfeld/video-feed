// Adds one device's daily totals to the stored ones. Returns null if the update is malformed.
const KEEP_DAYS = 70;
const MAX_DEVICES = 10;

export function merge(devices, update) {
  const { id, kind, days } = update || {};
  if (!/^[\w-]{8,40}$/.test(id || "") || !["phone", "computer"].includes(kind) || typeof days !== "object" || !days) return null;
  const entries = Object.entries(days);
  if (entries.length > 100) return null;
  for (const [date, s] of entries) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(s) || s < 0 || s > 90000) return null;
  }
  const known = Object.hasOwn(devices, id);
  if (!known && Object.keys(devices).length >= MAX_DEVICES) return null;
  const all = { ...(known ? devices[id].days : {}), ...Object.fromEntries(entries.map(([d, s]) => [d, Math.round(s)])) };
  const kept = Object.fromEntries(Object.entries(all).sort().slice(-KEEP_DAYS));
  return { ...devices, [id]: { kind, days: kept } };
}
