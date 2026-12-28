import { test } from "node:test";
import assert from "node:assert/strict";
import { merge } from "../../stats-api/lib/merge.js";

const id = "abcdef123456";
test("stats merge: adds, overwrites own day, keeps other devices", () => {
  let d = merge({}, { id, kind: "phone", days: { "2026-12-27": 60.4 } });
  d = merge(d, { id: "zzzzzz123456", kind: "computer", days: { "2026-12-27": 100 } });
  d = merge(d, { id, kind: "phone", days: { "2026-12-27": 90, "2026-12-28": 5 } });
  assert.deepEqual(d[id], { kind: "phone", days: { "2026-12-27": 90, "2026-12-28": 5 } });
  assert.equal(d.zzzzzz123456.days["2026-12-27"], 100);
});

test("stats merge: rejects malformed updates and prunes old days", () => {
  for (const bad of [null, {}, { id, kind: "tv", days: {} }, { id: "x", kind: "phone", days: {} }, { id: "__proto__", kind: "phone", days: null },
    { id, kind: "phone", days: { today: 1 } }, { id, kind: "phone", days: { "2026-12-27": -1 } }, { id, kind: "phone", days: { "2026-12-27": "9" } }]) {
    assert.equal(merge({}, bad), null);
  }
  const days = Object.fromEntries(Array.from({ length: 90 }, (_, i) => [new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), i]));
  const kept = Object.keys(merge({}, { id, kind: "phone", days })[id].days);
  assert.equal(kept.length, 70);
  assert.equal(kept.at(-1), "2026-03-31");
});
