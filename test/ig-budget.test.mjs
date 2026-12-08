// Instagram's daily budget and backoff (src/ig-budget.mjs; owner 2026-12-08).
import test from "node:test";
import assert from "node:assert/strict";
import { IG_DAILY_CAPS, IG_BACKOFF_HOURS, igLimitError, igBackoff, igBlocked, igMapAllowed, igCapReason } from "../src/ig-budget.mjs";

const NOW = Date.parse("2026-12-08T15:00:00Z");
const ago = (h) => new Date(NOW - h * 3_600_000).toISOString();

test("IGB1 the limits: code 4 (any subcode), code 9 / 2207042, or the message; not other errors", () => {
  assert.equal(igLimitError({ code: 4, subcode: 2207051 }), true);
  assert.equal(igLimitError({ code: 4, subcode: null }), true);
  assert.equal(igLimitError({ code: 9, subcode: 2207042 }), true);
  assert.equal(igLimitError({ message: "instagram carousel publish: 403 Application request limit reached" }), true);
  assert.equal(igLimitError({ code: 9, subcode: 1 }), false);
  assert.equal(igLimitError({ code: 100, message: "Invalid parameter" }), false);
  assert.equal(igLimitError(null), false);
});

test("IGB2 the backoff holds for IG_BACKOFF_HOURS, then ends", () => {
  assert.equal(IG_BACKOFF_HOURS, 6);
  const b = igBackoff({ code: 4, subcode: 2207051 }, NOW);
  assert.deepEqual(b, { until: "2026-12-08T21:00:00.000Z", code: 4, subcode: 2207051 });
  assert.equal(igBlocked(b, NOW + 5.9 * 3_600_000), true);
  assert.equal(igBlocked(b, NOW + 6 * 3_600_000), false);
  assert.equal(igBlocked(null, NOW), false);
  assert.equal(igBlocked({ until: "nonsense" }, NOW), false);
});

test("IGB3 Instagram maps only at H4 and D1 closes", () => {
  assert.equal(igMapAllowed(["H1"]), false);
  assert.equal(igMapAllowed(["H4", "H1"]), true);
  assert.equal(igMapAllowed(["D1", "H4", "H1"]), true);
  assert.equal(igMapAllowed(["D1"]), true);
  assert.equal(igMapAllowed(null), false);
});

test("IGB4 the daily caps per kind over a rolling 24 hours, Instagram only; stories and invalidations uncapped", () => {
  assert.deepEqual({ ...IG_DAILY_CAPS }, { key_levels: 6, pattern: 3, harmonic: 2, carousel: 1, reel: 1 });
  const pub = (kind, h, channel = "instagram") => ({ channel, kind, published_at: ago(h) });
  const three = [pub("pattern", 1), pub("pattern", 5), pub("pattern", 23)];
  assert.equal(igCapReason({ channel: "instagram", kind: "pattern" }, three, { now: NOW }), "ig_daily_cap");
  assert.equal(igCapReason({ channel: "instagram", kind: "pattern" }, [pub("pattern", 1), pub("pattern", 5), pub("pattern", 25)], { now: NOW }), null, "older than 24 h does not count");
  assert.equal(igCapReason({ channel: "instagram", kind: "pattern" }, [...three.slice(0, 2), pub("pattern", 1, "threads")], { now: NOW }), null, "other channels do not count");
  assert.equal(igCapReason({ channel: "threads", kind: "pattern" }, three, { now: NOW }), null, "Threads is not capped here");
  assert.equal(igCapReason({ channel: "instagram", kind: "carousel" }, [pub("carousel", 2)], { now: NOW }), "ig_daily_cap");
  assert.equal(igCapReason({ channel: "instagram", kind: "reel" }, [], { now: NOW }), null);
  assert.equal(igCapReason({ channel: "instagram", kind: "story" }, Array.from({ length: 9 }, () => pub("story", 1)), { now: NOW }), null);
  assert.equal(igCapReason({ channel: "instagram", kind: "pattern_invalidated" }, Array.from({ length: 9 }, () => pub("pattern_invalidated", 1)), { now: NOW }), null);
  assert.equal(igCapReason({ channel: "instagram", kind: "key_levels" }, Array.from({ length: 6 }, (_, i) => pub("key_levels", i + 1)), { now: NOW }), "ig_daily_cap");
});
