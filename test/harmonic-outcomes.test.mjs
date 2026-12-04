// The harmonic outcome log (owner 2026-12-04: "ya, buat PR pencatat hasil harmonic"): for each published harmonic post,
// T1, T2 and the end as xauusd reports them; each time set once; studio only; off by default (var and studio setting).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { readHarmonics, harmonicDrafts } from "../src/harmonic-drafts.mjs";
import { outcomeFromPost, mergePosts, applyReading, applyAnswer, outcomeOf, summarize, outcomesOn, LOST_AFTER_BARS, OUTCOMES_SETTING_KEY } from "../src/harmonic-outcomes.mjs";
import { addDrafts, studioSetting, saveStudioSetting, publishedHarmonics, harmonicOutcomes, harmonicOutcomeIds, saveHarmonicOutcomes } from "../src/desk.mjs";
import { recordHarmonicOutcomes } from "../src/app.mjs";

const { _note, ...FIXTURE } = JSON.parse(readFileSync(new URL("./fixtures/harmonics.json", import.meta.url), "utf8"));
const fixture = () => structuredClone(FIXTURE);
const NOW = FIXTURE.at_close_ms + 330_000;
const G = "hp-0a1b2c3d", CY = "hp-1e2f3a4b";
const raw = (f, id) => f.patterns.find((p) => p.id === id);
const H = 3_600_000;

function sqlite() {
  const db = new DatabaseSync(":memory:");
  return { exec(q, ...b) { const s = db.prepare(q); const out = /^\s*SELECT|\bRETURNING\b/i.test(q) ? s.all(...b) : (s.run(...b), []); return { toArray: () => out.map((r) => ({ ...r })) }; } };
}
/** The posted H1 Gartley on a channel: its draft as the desk stores it once published. */
const posted = (channel = "telegram", at = NOW + 60_000) => {
  const d = harmonicDrafts(readHarmonics(fixture()), { channelCharts: { [channel]: ["H1", "M15"] }, now: NOW }).find((x) => x.id.startsWith("harmonic:H1:"));
  return { id: d.id, channel, published_at: new Date(at).toISOString(), overlay: d.overlay };
};
const read = (change = () => {}) => { const f = fixture(); change(f); return readHarmonics(f); };

test("HO1 a row from a published post: the pattern's numbers and the trend as posted; channels merge, earliest time kept", () => {
  const r = outcomeFromPost(posted());
  assert.deepEqual(r, { id: G, chart: "H1", pattern: "gartley", name: "Gartley", direction: "bullish", leg: "A–D", d_price: 2620.5, prz_low: 2618.2, prz_high: 2623.9, invalidation: 2612,
    t1: 2634.9, t2: 2643.8, trend_bias: "up", trend_with: true, trend_charts: ["H4", "D1"], posted_at: new Date(NOW + 60_000).toISOString(), channels: ["telegram"],
    t1_at: null, t2_at: null, ended_reason: null, ended_at: null, result: null, closed_at: null, last_seen_at: null });
  assert.equal(outcomeFromPost({ id: "x", channel: "telegram", published_at: "2026-12-04T00:00:00Z", overlay: { pattern: {} } }), null, "not a harmonic draft");
  const one = mergePosts([], [posted("telegram", NOW + 120_000)]);
  const two = mergePosts(one.rows, [posted("threads", NOW + 60_000), posted("telegram", NOW + 120_000)]);
  assert.deepEqual([two.rows.length, two.rows[0].channels, two.rows[0].posted_at, two.changed], [1, ["telegram", "threads"], new Date(NOW + 60_000).toISOString(), [G]]);
  assert.deepEqual(mergePosts(two.rows, [posted("threads", NOW + 60_000)]).changed, [], "the same post again changes nothing");
});

test("HO2 every transition from xauusd's own fields, each time set once: T1, T2, invalidated, expired; T1 first or invalidated before T1 by the times xauusd gives", () => {
  const row = outcomeFromPost(posted());
  const T1 = FIXTURE.at_close_ms + H, T2 = FIXTURE.at_close_ms + 2 * H, END = FIXTURE.at_close_ms + 3 * H;
  // T1 reached
  const a = applyAnswer([row], read((f) => Object.assign(raw(f, G).targets, { t1_reached: true, t1_reached_ms: T1 })), { now: NOW + H }).rows[0];
  assert.deepEqual([a.t1_at, a.t2_at, a.result], [new Date(T1).toISOString(), null, null]);
  // the same reading again: no outcome changes (idempotent); only its last-seen time moves
  const again = applyAnswer([a], read((f) => Object.assign(raw(f, G).targets, { t1_reached: true, t1_reached_ms: T1 })), { now: NOW + 2 * H });
  assert.deepEqual([again.changed, again.seen], [[], [G]]);
  assert.deepEqual(applyAnswer([a], read((f) => Object.assign(raw(f, G).targets, { t1_reached: true, t1_reached_ms: T1 })), { now: NOW + H }).seen, [], "the very same reading: nothing at all");
  // a later reading with another T1 time: the first stays (set once)
  const a2 = applyAnswer([a], read((f) => Object.assign(raw(f, G).targets, { t1_reached: true, t1_reached_ms: T1 + 999 })), { now: NOW + 2 * H }).rows[0];
  assert.equal(a2.t1_at, new Date(T1).toISOString());
  // T2, then invalidated: T1 first, T2 counted, closed
  const b = applyAnswer([a], read((f) => Object.assign(raw(f, G).targets, { t1_reached: true, t1_reached_ms: T1, t2_reached: true, t2_reached_ms: T2 })), { now: NOW + 2 * H }).rows[0];
  const c = applyAnswer([b], read((f) => Object.assign(raw(f, G), { state: "INVALIDATED", live: false, ended: { reason: "invalidated", at_ms: END } })), { now: NOW + 3 * H }).rows[0];
  assert.deepEqual([c.t2_at, c.ended_reason, c.ended_at, c.result], [new Date(T2).toISOString(), "invalidated", new Date(END).toISOString(), "invalidated"]);
  assert.deepEqual(outcomeOf(c), { t1_first: true, t2: true, invalidated_before_t1: false, expired: false, lost: false, lookback: false, open: false });
  // a closed row never changes again
  assert.deepEqual(applyAnswer([c], read(), { now: NOW + 4 * H }).changed, []);
  assert.equal(applyReading(c, undefined, { now: NOW + 99 * H }), c);
  // invalidated without T1: invalidated before T1
  const d = applyAnswer([row], read((f) => Object.assign(raw(f, G), { state: "INVALIDATED", ended: { reason: "invalidated", at_ms: END } })), { now: NOW + H }).rows[0];
  assert.deepEqual(outcomeOf(d), { t1_first: false, t2: false, invalidated_before_t1: true, expired: false, lost: false, lookback: false, open: false });
  // T1 reported after the end in the same reading (xauusd's times decide): invalidated before T1
  const e = applyAnswer([row], read((f) => { Object.assign(raw(f, G), { state: "INVALIDATED", ended: { reason: "invalidated", at_ms: END } }); Object.assign(raw(f, G).targets, { t1_reached: true, t1_reached_ms: END + 1 }); }), { now: NOW + H }).rows[0];
  assert.deepEqual([outcomeOf(e).t1_first, outcomeOf(e).invalidated_before_t1], [false, true]);
  // expired (the EXPIRED state carries no levels in the answer; ended says so)
  const x = applyAnswer([row], read((f) => { const p = raw(f, G); for (const k of Object.keys(p)) if (!["id", "chart", "pattern", "name", "direction"].includes(k)) delete p[k]; Object.assign(p, { state: "EXPIRED", ended: { reason: "expired", at_ms: END } }); }), { now: NOW + H }).rows[0];
  assert.deepEqual([x.result, x.ended_at, outcomeOf(x).expired], ["expired", new Date(END).toISOString(), true]);
});

test("HO3 lost, aged out, and the cases that are neither: gone for 3 bars, its chart not read, its pattern unreadable", () => {
  const row = { ...outcomeFromPost(posted()), last_seen_at: new Date(NOW).toISOString() };
  const gone = read((f) => { f.patterns = f.patterns.filter((p) => p.id !== G); });
  assert.equal(LOST_AFTER_BARS, 3);
  assert.equal(applyAnswer([row], gone, { now: NOW + 2 * H }).rows[0].result, null, "missing for 2 H1 bars: still open");
  assert.equal(applyAnswer([row], gone, { now: NOW + 3 * H }).rows[0].result, "lost");
  const notRead = read((f) => { f.patterns = f.patterns.filter((p) => p.id !== G); f.charts["1H"] = { status: "unread", reason: "stale", closed_ms: null }; });
  assert.equal(applyAnswer([row], notRead, { now: NOW + 9 * H }).rows[0].result, null, "its chart not read: nothing concluded");
  const odd = read((f) => { raw(f, G).rating = 1; });
  const kept = applyAnswer([row], odd, { now: NOW + 9 * H });
  assert.deepEqual([kept.rows[0].result, kept.changed], [null, []], "its pattern unreadable: nothing recorded");
  // aged out after the chart's 120-bar lookback (H1: 120 hours)
  assert.equal(applyAnswer([row], read(), { now: Date.parse(row.posted_at) + 121 * H }).rows[0].result, "lookback");
});

test("HO4 the counts: per chart, per trend at posting, in all", () => {
  const base = outcomeFromPost(posted());
  const rows = [
    { ...base, id: "hp-00000001", t1_at: "2026-12-04T01:00:00.000Z", t2_at: "2026-12-04T02:00:00.000Z", ended_reason: "invalidated", ended_at: "2026-12-04T03:00:00.000Z", result: "invalidated" },
    { ...base, id: "hp-00000002", ended_reason: "invalidated", ended_at: "2026-12-04T03:00:00.000Z", result: "invalidated" },
    { ...base, id: "hp-00000003", chart: "M15", trend_with: false, ended_reason: "expired", ended_at: "2026-12-04T03:00:00.000Z", result: "expired" },
    { ...base, id: "hp-00000004", chart: "M15", trend_with: null },
    { ...base, id: "hp-00000005", result: "lost" }];
  const s = summarize(rows);
  assert.deepEqual(s.all, { posted: 5, t1_first: 1, t2: 1, invalidated_before_t1: 1, expired: 1, lost: 1, lookback: 0, open: 1 });
  assert.deepEqual(Object.keys(s.by_chart), ["H1", "15m"]);
  assert.deepEqual([s.by_chart.H1.posted, s.by_chart["15m"].posted], [3, 2]);
  assert.deepEqual(Object.fromEntries(Object.entries(s.by_trend).map(([k, v]) => [k, v.posted])), { "with the trend": 3, "not with the trend": 1, "trend unknown": 1 });
});

test("HO5 the desk table: upsert by pattern, open rows apart, published posts only", () => {
  const sql = sqlite();
  const row = outcomeFromPost(posted());
  assert.equal(saveHarmonicOutcomes(sql, [row], { now: NOW }), 1);
  assert.equal(saveHarmonicOutcomes(sql, [row], { now: NOW }), 1);
  assert.deepEqual(harmonicOutcomes(sql).map((r) => r.id), [G], "one row per pattern");
  saveHarmonicOutcomes(sql, [{ ...row, result: "lost", closed_at: new Date(NOW).toISOString() }], { now: NOW });
  assert.deepEqual([harmonicOutcomes(sql, { open: true }).length, harmonicOutcomes(sql)[0].result], [0, "lost"]);
  assert.deepEqual(harmonicOutcomeIds(sql, [G, "hp-ffffffff"]), [G]);
  // only published harmonic drafts
  const d = harmonicDrafts(readHarmonics(fixture()), { channelCharts: { telegram: ["H1", "M15"] }, now: NOW });
  addDrafts(sql, d, { now: NOW });
  assert.deepEqual(publishedHarmonics(sql, new Date(NOW - H).toISOString()), []);
  sql.exec("UPDATE drafts SET status = 'published', published_at = ? WHERE id = ?", new Date(NOW + 60_000).toISOString(), d[0].id);
  assert.deepEqual(publishedHarmonics(sql, new Date(NOW - H).toISOString()).map((x) => [x.id, x.overlay.harmonic.id]), [[d[0].id, d[0].overlay.harmonic.id]]);
});

function deskEnv(projection, extra = {}) {
  const sql = sqlite();
  const api = {
    studioSetting: async (k) => studioSetting(sql, k), saveStudioSetting: async (i, now) => saveStudioSetting(sql, i, { now }),
    publishedHarmonics: async (s) => publishedHarmonics(sql, s), harmonicOutcomes: async (i) => harmonicOutcomes(sql, i ?? {}),
    harmonicOutcomeIds: async (ids) => harmonicOutcomeIds(sql, ids), saveHarmonicOutcomes: async (l, now) => saveHarmonicOutcomes(sql, l, { now })
  };
  return { sql, env: { CONTENT_DESK: { idFromName: () => "desk", get: () => api }, PROJECTION: projection, ...extra } };
}
/** Drafts both posted patterns; the H1 Gartley's post gets `status` (published by default), the 15m one stays waiting. */
const publish = (sql, status = "published") => {
  const d = harmonicDrafts(readHarmonics(fixture()), { channelCharts: { telegram: ["H1", "M15"] }, now: NOW });
  addDrafts(sql, d, { now: NOW });
  const g = d.find((x) => x.id.startsWith("harmonic:H1:"));
  sql.exec("UPDATE drafts SET status = ?, published_at = ? WHERE id = ?", status, status === "published" ? new Date(NOW + 60_000).toISOString() : null, g.id);
  return g;
};

test("HO6 the run: off (the var, or the studio setting) means no read and no write; nothing published and nothing open means no read; an unpublished draft gets no row", async () => {
  let calls = 0;
  let answer = fixture();
  const projection = { harmonics: async () => { calls += 1; return answer; } };
  // the var off: nothing, whatever the setting
  const v = deskEnv(projection, { HARMONIC_OUTCOMES: "off" });
  saveStudioSetting(v.sql, { key: OUTCOMES_SETTING_KEY, value: { enabled: true }, actor: "approver@x" }, { now: NOW });
  publish(v.sql);
  assert.deepEqual(await recordHarmonicOutcomes(v.env, { now: NOW + 120_000 }), { status: "off", reason: "var" });
  // the setting not on (the default): nothing
  const s = deskEnv(projection);
  publish(s.sql);
  assert.deepEqual(await recordHarmonicOutcomes(s.env, { now: NOW + 120_000 }), { status: "off", reason: "setting" });
  assert.equal(calls, 0, "off: no read");
  assert.deepEqual(harmonicOutcomes(v.sql).concat(harmonicOutcomes(s.sql)), [], "off: no write");
  assert.equal(outcomesOn({}, { value: { enabled: true } }), true);
  assert.equal(outcomesOn({ HARMONIC_OUTCOMES: "OFF" }, { value: { enabled: true } }), false);
  // on, but nothing published (a draft waiting for its card): no read, no row
  const u = deskEnv(projection);
  saveStudioSetting(u.sql, { key: OUTCOMES_SETTING_KEY, value: { enabled: true }, actor: "approver@x" }, { now: NOW });
  publish(u.sql, "approved");
  assert.deepEqual(await recordHarmonicOutcomes(u.env, { now: NOW + 120_000 }), { status: "nothing" });
  assert.equal(calls, 0);
  assert.deepEqual(harmonicOutcomes(u.sql), []);
  // on and published: one read, one row
  const p = deskEnv(projection);
  saveStudioSetting(p.sql, { key: OUTCOMES_SETTING_KEY, value: { enabled: true }, actor: "approver@x" }, { now: NOW });
  const d = publish(p.sql);
  const r1 = await recordHarmonicOutcomes(p.env, { now: NOW + 120_000 });
  assert.deepEqual([r1.status, r1.new, calls], ["read", 1, 1]);
  assert.deepEqual(harmonicOutcomes(p.sql).map((r) => [r.id, r.channels, r.result]), [[d.overlay.harmonic.id, ["telegram"], null]]);
  // the drafting pass's answer is used as is: no second read
  const r2 = await recordHarmonicOutcomes(p.env, { now: NOW + 180_000, answer: fixture() });
  assert.deepEqual([r2.status, r2.changed, calls], ["read", [], 1], "the same reading: nothing changes");
  // unchanged close: nothing to do
  answer = { version: "cryptophys.public-harmonics.v1", mode: "on", at_close_ms: FIXTURE.at_close_ms, unchanged: true };
  assert.deepEqual(await recordHarmonicOutcomes(p.env, { now: NOW + 240_000 }), { status: "unchanged" });
  // an answer that cannot be read records nothing
  const before = JSON.stringify(harmonicOutcomes(p.sql));
  const bad = await recordHarmonicOutcomes(p.env, { now: NOW + 300_000, answer: { ...fixture(), mode: "record" } });
  assert.deepEqual(bad, { status: "unreadable", reason: "mode_record" });
  assert.equal(JSON.stringify(harmonicOutcomes(p.sql)), before);
  // T1 reached in a later reading: recorded; the row stays open
  const later = fixture(); later.at_close_ms += 3_600_000; Object.assign(raw(later, G).targets, { t1_reached: true, t1_reached_ms: later.at_close_ms });
  const r3 = await recordHarmonicOutcomes(p.env, { now: NOW + 3_600_000, answer: later });
  assert.deepEqual(r3.changed, [{ id: G, chart: "H1", t1: true }]);
  // the row stays read while it is open, even with no new post (the kind turned off later changes nothing here)
  answer = later;
  const r4 = await recordHarmonicOutcomes(p.env, { now: NOW + 3_700_000 });
  assert.deepEqual([r4.status, r4.open], ["read", 1]);
});

test("HO7 studio only: approver or service reads, an approver switches (it alone decides; the var is only a kill switch, not set); no public route; the docs carry the owner's words", () => {
  const src = readFileSync(new URL("../src/app.mjs", import.meta.url), "utf8");
  const get = src.slice(src.indexOf('route === "GET /api/studio/harmonic-outcomes"'), src.indexOf('route === "POST /api/studio/harmonic-outcomes"'));
  assert.match(get, /if \(role === "editor"\) return approverOnly\(role\);/);
  const post = src.slice(src.indexOf('route === "POST /api/studio/harmonic-outcomes"'), src.indexOf('route === "GET /api/studio/harmonic-check"'));
  assert.match(post, /personJson\(request, url, identity\)/);
  assert.match(post, /approverOnly\(role\)/);
  assert.doesNotMatch(src, /\/api\/public\/[a-z-]*outcome/, "never public");
  const outcomes = readFileSync(new URL("../src/harmonic-outcomes.mjs", import.meta.url), "utf8");
  assert.deepEqual([...outcomes.matchAll(/^import .* from "(.+)";$/gm)].map((m) => m[1]), ["./harmonic-drafts.mjs"], "pure: no desk, publisher or model");
  assert.doesNotMatch(outcomes, /publishDraft|publishTo|publishers|anthropic|router/, "never posted, no model text");
  // the studio switch alone decides (orchestrator 2026-12-04): the kill-switch var is not set in the deploy
  assert.doesNotMatch(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"), /HARMONIC_OUTCOMES/);
  assert.doesNotMatch(readFileSync(new URL("../organism.json", import.meta.url), "utf8"), /HARMONIC_OUTCOMES/);
  assert.deepEqual([outcomesOn({}, { value: { enabled: true } }), outcomesOn({}, { value: {} }), outcomesOn({}, null), outcomesOn({ HARMONIC_OUTCOMES: "on" }, { value: { enabled: true } }), outcomesOn({ HARMONIC_OUTCOMES: "off" }, { value: { enabled: true } })],
    [true, false, false, true, false], "unset: the switch decides; off by default; \"off\" blocks");
  const idx = readFileSync(new URL("../src/index.mjs", import.meta.url), "utf8");
  assert.match(idx, /recordHarmonicOutcomes\(env, \{ now: at, answer \}\)/, "on the same answer as the drafting pass");
  for (const f of ["AGENTS.md", "docs/SSOT.md", "docs/CHANGELOG.md"]) assert.match(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), /ya, buat PR pencatat hasil harmonic/, f);
});
