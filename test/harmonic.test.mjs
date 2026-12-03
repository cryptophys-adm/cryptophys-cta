// Harmonic pattern alerts (owner 2026-12-03: "buatkan signal harmonic pattern untuk CTA dan akan mengirimkan signal
// otomatis tidak terbatas waktu untuk semua timeframe, untuk setiap pattern yang terbentuk fit, lengkap dengan informasi
// PRZ & Risk Boundaries."). Analysis and education only (AGENTS.md rule 3); off in every channel until a person ticks it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { readHarmonics, readPattern, harmonicText, harmonicInvalidatedText, harmonicDrafts, harmonicPublishGate, harmonicOfId, formedState, HARMONIC_TTL_MINUTES, HARMONIC_CHANNELS } from "../src/harmonic-drafts.mjs";
import { checkContentDraft } from "../src/guardian.mjs";
import { defaultSettings, normalizeSettings, effectiveSettings, applySettings, KINDS, AUTO_DEFAULTS } from "../src/settings.mjs";
import { outsideDailyMax, kindFamily } from "../src/analysis-drafts.mjs";
import { isStale, expireStale, addDrafts, getDraft, draftEvents, storedSettings, saveChannelSettings, channelCountsSince, draftIdsWithPrefix, draftsWithPrefixSince, recordPublish, claimPublish, decideDraft, ANALYSIS_TTL_HOURS } from "../src/desk.mjs";
import { draftHarmonics, withFamily } from "../src/app.mjs";
import { CHANNELS } from "../src/channels.mjs";
import { COMPOSE_KINDS } from "../src/compose.mjs";

const { _note, ...FIXTURE } = JSON.parse(readFileSync(new URL("./fixtures/harmonics.json", import.meta.url), "utf8"));
const fixture = () => structuredClone(FIXTURE);
const NOW = FIXTURE.price_at + 30_000; // 14:05:30 UTC, the read after the 14:00 close
const passes = (text) => checkContentDraft({ text, allowLevels: true, now: NOW });

test("HA1 fail closed: no answer, an unknown field, no list, an empty list or bad closes draft nothing; a pattern with an unknown field, chart or state is left out alone", () => {
  for (const [label, res, reason] of [["null", null, "no_answer"], ["array", [], "no_answer"], ["unknown top-level field", { ...fixture(), extra: 1 }, "unknown_field"],
    ["no list", { ...fixture(), patterns: undefined }, "no_patterns"], ["empty", { ...fixture(), patterns: [] }, "empty"], ["no closes", { ...fixture(), closed: undefined }, "no_closes"],
    ["unknown chart close", { ...fixture(), closed: { "2H": 1 } }, "bad_closes"]]) {
    const r = readHarmonics(res);
    assert.deepEqual([r.ok, r.reason], [false, reason], label);
    assert.deepEqual(harmonicDrafts(r, { channelCharts: { telegram: ["H1"] }, now: NOW }), [], `${label}: nothing drafted`);
  }
  const f = fixture();
  f.patterns[0].rating = "A+";
  f.patterns[1].chart = "2H";
  f.patterns[2].state = "MAYBE";
  const r = readHarmonics(f);
  assert.equal(r.ok, true);
  assert.deepEqual(r.skipped.map((x) => x.reason), ["unknown_field", "unknown_chart", "unknown_state"]);
  assert.deepEqual(r.patterns.map((p) => p.id), ["m5-crab-provisional"]);
  // impossible geometry: a bullish invalidation above D, levels out of order, points out of time order, a score over 1
  const base = fixture().patterns[0];
  for (const [label, change, why] of [["invalidation above D", { invalidation: 2625 }, "levels_not_sane"], ["T2 before T1", { t2: { price: 2630, reached: false } }, "levels_not_sane"],
    ["points out of order", { points: { ...base.points, D: { price: 2620.5, time: base.points.C.time - 1 } } }, "points_out_of_order"], ["score over 1", { geometry_score: 1.2 }, "bad_score"],
    ["PRZ upside down", { prz: { low: 2624, high: 2618 } }, "bad_prz"], ["no formed time", { formed_at_ms: null }, "bad_formed_at"], ["an id with a slash", { id: "a/b" }, "bad_id"]]) {
    assert.equal(readPattern({ ...base, ...change }).error, why, label);
  }
});

test("HA2 the template, bullish and bearish: the PRZ as information, the risk boundary as the pattern's own invalidation, T1/T2 as its measured levels; it passes the guardian on every text channel", () => {
  const r = readHarmonics(fixture());
  const [gartley, cypher] = r.patterns;
  const bull = harmonicText(gartley, r, { channel: "telegram" });
  assert.equal(bull, [
    "Education · Harmonic pattern · XAUUSD H1",
    "Bullish Gartley · D formed in the PRZ",
    "",
    "X 2610.40 · A 2655.80 · B 2627.70 · C 2643.10 · D 2620.50",
    "PRZ (potential reversal zone, information only): 2618.20–2623.90",
    "The pattern is invalid if an H1 candle closes below 2612.00.",
    "Pattern levels (0.382 / 0.618 of the A–D leg): 2634.90 · 2643.80 (analysis, not trade objectives).",
    "Geometry fit 0.87: how closely the ratios match, not a probability.",
    "Price when read: 2621.30 · 2:05 PM UTC",
    "",
    "Educational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.",
    "#XAUUSD #gold"].join("\n"));
  const bear = harmonicText(cypher, r, { channel: "telegram" });
  assert.match(bear, /^Education · Harmonic pattern · XAUUSD 15m\nBearish Cypher · D formed in the PRZ · reversal condition met\n/);
  assert.match(bear, /The pattern is invalid if a 15m candle closes above 2670\.50\./);
  assert.match(bear, /Pattern levels \(0\.382 \/ 0\.618 of the C–D leg\): 2650\.00 · 2642\.80/, "Cypher and Shark measure on the C–D leg");
  for (const channel of HARMONIC_CHANNELS) for (const p of [gartley, cypher]) {
    const text = harmonicText(p, r, { channel });
    assert.ok(text, `${channel} ${p.name}: fits`);
    assert.deepEqual(passes(text).failures, [], `${channel} ${p.name}`);
    assert.match(text, /PRZ \(potential reversal zone, information only\)/, `${channel}: the PRZ always stays`);
    assert.match(text, /The pattern is invalid if/, `${channel}: the risk boundary always stays`);
    assert.doesNotMatch(text, /\b(BUY|SELL|LONG|SHORT)\b/);
    assert.doesNotMatch(text, /\bsignal\b|\btarget\b|\bentry\b|\bstop\b|\bprofit\b/i);
  }
  assert.deepEqual(HARMONIC_CHANNELS, ["threads", "telegram"]);
  assert.equal(harmonicText(gartley, r, { channel: "x" }), null, "X's 280 characters cannot hold it whole: never cut short");
  // The guardian still fails it with any trading-signal word (its signal_words and instruction rules are not weakened).
  for (const bad of ["Entry at the PRZ: 2620.00", "Stop loss 2612.00", "Take profit 2643.80", "SL 2612.00 · TP 2634.90", "BUY at the PRZ", "Target: 2643.80"]) {
    const text = bull.replace("Geometry fit", `${bad}\nGeometry fit`);
    const f = passes(text).failures.map((x) => x.check);
    assert.ok(f.includes("signal_words") || f.includes("instruction"), `${bad}: ${f}`);
  }
});

test("HA3 once per pattern, when D has formed in the PRZ: never forming or projected, never provisional, never stale, never after T2; only the channel's charts on the text channels", () => {
  const r = readHarmonics(fixture());
  const skipped = [];
  const made = harmonicDrafts(r, { channelCharts: { telegram: ["M5", "M15", "H1", "H4", "D1"], threads: ["H1"], instagram: ["H1"] }, now: NOW, skipped });
  assert.deepEqual(made.map((d) => [d.id, d.kind, d.status]), [
    ["harmonic:H1:h1-gartley-20261203T1300:telegram", "harmonic", "pending"],
    ["harmonic:H1:h1-gartley-20261203T1300:threads", "harmonic", "pending"],
    ["harmonic:M15:m15-cypher-20261203T1345:telegram", "harmonic", "pending"]], "H4 PRZ_PROJECTED not drafted; the 15m pattern only where 15m is chosen; never Instagram (no card yet)");
  assert.deepEqual(skipped, [{ id: "harmonic:M5:m5-crab-provisional:telegram", reason: "geometry_provisional" }]);
  assert.ok(made.every((d) => d.guardian.pass && d.image_url === null));
  // once: an id already drafted is not drafted again
  assert.deepEqual(harmonicDrafts(r, { channelCharts: { telegram: ["H1"] }, known: new Set(made.map((d) => d.id)), now: NOW }), []);
  // stale: D formed 3 or more of its bars before the chart's last close
  const later = { ...r, closed: { ...r.closed, H1: r.closed.H1 + 3 * 3_600_000 } };
  const s2 = [];
  assert.deepEqual(harmonicDrafts(later, { channelCharts: { telegram: ["H1"] }, now: NOW + 3 * 3_600_000, skipped: s2 }), []);
  assert.deepEqual(s2.map((x) => x.reason), ["formed_stale"]);
  assert.equal(formedState({ chart: "H1", formed_at_ms: r.closed.H1 + 1 }, r.closed, NOW), "unknown", "a D after the last close is not trusted");
  // T2 reached: the move is done
  const f = fixture(); f.patterns[0].t2.reached = true;
  const s3 = [];
  assert.deepEqual(harmonicDrafts(readHarmonics(f), { channelCharts: { telegram: ["H1"] }, now: NOW, skipped: s3 }), []);
  assert.deepEqual(s3.map((x) => x.reason), ["levels_reached"]);
});

test("HA4 the follow-up: once when the pattern is invalidated, only where its post went out", () => {
  const f = fixture();
  f.patterns[0].state = "INVALIDATED";
  const r = readHarmonics(f);
  const first = "harmonic:H1:h1-gartley-20261203T1300";
  const at = new Date(NOW - 3_600_000).toISOString();
  const history = [{ id: `${first}:telegram`, created_at: at, status: "published" }, { id: `${first}:threads`, created_at: at, status: "expired" }];
  const made = harmonicDrafts(r, { channelCharts: { telegram: ["H1"], threads: ["H1"] }, history, now: NOW });
  assert.deepEqual(made.map((d) => [d.id, d.kind]), [["hinvalid:H1:h1-gartley-20261203T1300:telegram", "harmonic_invalidated"]]);
  assert.equal(made[0].text, [
    "Education · Harmonic pattern invalidated · XAUUSD H1",
    "Bullish Gartley",
    "",
    "An H1 candle closed below 2612.00: the pattern no longer holds.",
    "Its PRZ 2618.20–2623.90 and pattern levels no longer apply.",
    "Price when read: 2621.30 · 2:05 PM UTC",
    "",
    "Educational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.",
    "#XAUUSD #gold"].join("\n"));
  assert.deepEqual(passes(made[0].text).failures, []);
  assert.deepEqual(harmonicDrafts(r, { channelCharts: { telegram: ["H1"] }, history, known: new Set([made[0].id]), now: NOW }), [], "once");
  assert.deepEqual(harmonicDrafts(r, { channelCharts: { telegram: ["H1"] }, history: [], now: NOW }), [], "no post went out: no follow-up");
});

test("HA5 off by default in every channel (drafts, auto-approve); 1m only by choice; no daily cap; follows its own kind for auto-approve; not in Create", () => {
  for (const c of CHANNELS) {
    const d = defaultSettings(c);
    assert.equal(d.kinds.includes("harmonic"), false, `${c}: not drafted by default`);
    assert.equal(d.auto_approve.includes("harmonic"), false, `${c}: not auto-approved by default`);
    assert.deepEqual(d.harmonic_charts, ["M5", "M15", "H1", "H4", "D1"], `${c}: 1m off by default`);
  }
  assert.ok(Object.values(AUTO_DEFAULTS).every((k) => !k.includes("harmonic")));
  // a stored row (saved before the kind existed) keeps its own kinds: off there too
  const stored = effectiveSettings({ telegram: { kinds: ["key_levels", "pattern", "daily_recap"], auto_approve: ["pattern"] } }, { telegram: { updated_at: "2026-12-01T00:00:00Z" } });
  assert.deepEqual([stored.telegram.kinds.includes("harmonic"), stored.telegram.auto_approve.includes("harmonic")], [false, false]);
  const on = normalizeSettings("telegram", { kinds: ["harmonic"], auto_approve: ["harmonic"], harmonic_charts: ["H1", "M1", "H1"] });
  assert.deepEqual([on.ok, on.settings.kinds, on.settings.auto_approve, on.settings.harmonic_charts], [true, ["harmonic"], ["harmonic"], ["M1", "H1"]]);
  assert.equal(normalizeSettings("telegram", { harmonic_charts: ["2H"] }).ok, false);
  assert.equal(normalizeSettings("telegram", { harmonic_charts: "H1" }).ok, false);
  assert.ok(KINDS.includes("harmonic"));
  assert.equal(COMPOSE_KINDS.includes("harmonic"), false, "a fixed template from harmonics() only");
  assert.deepEqual(withFamily(["harmonic"]), ["harmonic", "harmonic_invalidated"]);
  assert.equal(kindFamily("harmonic_invalidated"), "harmonic");
  // no daily cap: neither meets nor uses the channel's maximum
  const r = readHarmonics(fixture());
  const made = harmonicDrafts(r, { channelCharts: { telegram: ["H1", "M15"] }, now: NOW });
  assert.ok(made.every(outsideDailyMax));
  const settings = effectiveSettings({ telegram: { kinds: ["harmonic", "pattern"], max_per_day: 1 } });
  const kept = applySettings(made, settings, { today: { telegram: 1 } });
  assert.equal(kept.length, 2, "over the day's maximum, still drafted");
  assert.deepEqual(applySettings(made, effectiveSettings({}), {}).length, 0, "the defaults drop them (kind_off)");
});

function sqlite() {
  const db = new DatabaseSync(":memory:");
  return { exec(q, ...b) { const s = db.prepare(q); const out = /^\s*SELECT|\bRETURNING\b/i.test(q) ? s.all(...b) : (s.run(...b), []); return { toArray: () => out.map((r) => ({ ...r })) }; } };
}

test("HA6 expiry: each chart's own life, never longer than the analysis limit; the daily count leaves them out", () => {
  assert.deepEqual(HARMONIC_TTL_MINUTES, { M1: 15, M5: 30, M15: 60, H1: 120, H4: 120, D1: 120 });
  assert.ok(Object.values(HARMONIC_TTL_MINUTES).every((m) => m <= ANALYSIS_TTL_HOURS * 60));
  const made = (chart, minutesAgo) => ({ id: `harmonic:${chart}:p1:telegram`, kind: "harmonic", created_at: new Date(NOW - minutesAgo * 60_000).toISOString() });
  assert.deepEqual([isStale(made("M5", 29), { now: NOW }), isStale(made("M5", 31), { now: NOW }), isStale(made("M15", 59), { now: NOW }), isStale(made("M15", 61), { now: NOW }), isStale(made("D1", 119), { now: NOW }), isStale(made("D1", 121), { now: NOW })],
    [false, true, false, true, false, true]);
  assert.equal(isStale({ ...made("M5", 31), id: "harmonic:M5:p1:telegram", kind: "harmonic_invalidated" }, { now: NOW }), true);
  const sql = sqlite();
  const r = readHarmonics(fixture());
  const drafts = harmonicDrafts(r, { channelCharts: { telegram: ["H1", "M15"] }, now: NOW });
  addDrafts(sql, drafts, { now: NOW });
  assert.deepEqual(channelCountsSince(sql, new Date(NOW - 86_400_000).toISOString()), {}, "outside the daily maximum");
  assert.deepEqual(expireStale(sql, { now: NOW + 50 * 60_000 }), []);
  assert.deepEqual(expireStale(sql, { now: NOW + 61 * 60_000 }), ["harmonic:M15:m15-cypher-20261203T1345:telegram"], "the 15m alert at an hour, the H1 one not yet");
  assert.equal(getDraft(sql, "harmonic:M15:m15-cypher-20261203T1345:telegram").status, "expired");
  assert.match(draftEvents(sql, "harmonic:M15:m15-cypher-20261203T1345:telegram").find((e) => e.action === "expired").detail, /older than 60 minutes/);
  assert.deepEqual(expireStale(sql, { now: NOW + 121 * 60_000 }), ["harmonic:H1:h1-gartley-20261203T1300:telegram"]);
  assert.deepEqual(harmonicOfId("hinvalid:M5:abc_1:threads"), { kind: "harmonic_invalidated", chart: "M5", id: "abc_1", channel: "threads" });
});

test("HA7 at publish: only while its pattern stands (gone, invalidated, expired or T2 reached: expired); an answer that cannot be read holds it", () => {
  const r = readHarmonics(fixture());
  const [d] = harmonicDrafts(r, { channelCharts: { telegram: ["H1"] }, now: NOW });
  assert.equal(harmonicPublishGate(d, fixture()), null);
  for (const [label, change, why] of [["invalidated", (f) => { f.patterns[0].state = "INVALIDATED"; }, "pattern_invalidated"], ["expired", (f) => { f.patterns[0].state = "EXPIRED"; }, "pattern_expired"],
    ["gone", (f) => { f.patterns.splice(0, 1); }, "pattern_gone"], ["T2 reached", (f) => { f.patterns[0].t2.reached = true; }, "levels_reached_at_publish"]]) {
    const f = fixture(); change(f);
    assert.equal(harmonicPublishGate(d, f), why, label);
  }
  for (const res of [null, {}, { ...fixture(), extra: 1 }, { ...fixture(), patterns: [] }]) assert.equal(harmonicPublishGate(d, res), "unchecked");
  const f = fixture(); f.patterns[0].rating = 1;
  assert.equal(harmonicPublishGate(d, f), "unchecked", "its own pattern unreadable: held, not expired");
  assert.equal(harmonicPublishGate({ kind: "pattern" }, null), null, "other kinds untouched");
});

function deskEnv(projection, extra = {}) {
  const sql = sqlite();
  const api = {
    settings: async () => storedSettings(sql), saveSettings: async (i, now) => saveChannelSettings(sql, i, { now }), channelCounts: async (s) => channelCountsSince(sql, s),
    idsWithPrefix: async (p) => draftIdsWithPrefix(sql, p), draftsSince: async (p, s) => draftsWithPrefixSince(sql, p, s), add: async (d, now) => addDrafts(sql, d, { now })
  };
  return { sql, env: { CONTENT_DESK: { idFromName: () => "desk", get: () => api }, CONTENT_CHANNELS: "threads,telegram,instagram", PROJECTION: projection, ...extra } };
}

test("HA8 the run: nothing, not even the read, while no channel takes the kind; fail closed without the method or with an empty answer; once a channel takes it, once per pattern", async () => {
  let calls = 0;
  const projection = { harmonics: async () => { calls += 1; return fixture(); } };
  const { sql, env } = deskEnv(projection);
  assert.deepEqual(await draftHarmonics(env, { now: NOW }), { status: "off" });
  assert.equal(calls, 0, "merging changes nothing: no read, no draft");
  assert.deepEqual(draftIdsWithPrefix(sql, "harmonic:"), []);
  // Instagram ticking the kind still drafts nothing (no card yet), and makes no read
  saveChannelSettings(sql, { channel: "instagram", settings: { kinds: ["harmonic"] }, actor: "approver@x" }, { now: NOW });
  assert.deepEqual(await draftHarmonics(env, { now: NOW }), { status: "off" });
  saveChannelSettings(sql, { channel: "telegram", settings: { kinds: ["harmonic"], harmonic_charts: ["H1", "M15"] }, actor: "approver@x" }, { now: NOW });
  const one = await draftHarmonics(env, { now: NOW });
  assert.equal(calls, 1);
  assert.deepEqual(one.added.sort(), ["harmonic:H1:h1-gartley-20261203T1300:telegram", "harmonic:M15:m15-cypher-20261203T1345:telegram"]);
  assert.equal(getDraft(sql, "harmonic:H1:h1-gartley-20261203T1300:telegram").status, "pending");
  assert.deepEqual((await draftHarmonics(env, { now: NOW + 300_000 })).added, [], "once per pattern");
  // fail closed
  assert.deepEqual(await draftHarmonics({ ...env, PROJECTION: {} }, { now: NOW }), { status: "no_method" });
  assert.deepEqual(await draftHarmonics({ ...env, PROJECTION: { harmonics: async () => ({ ...fixture(), patterns: [] }) } }, { now: NOW }), { status: "unreadable", reason: "empty" });
  assert.deepEqual(await draftHarmonics({ ...env, PROJECTION: { harmonics: async () => ({ ...fixture(), confidence: 0.9 }) } }, { now: NOW }), { status: "unreadable", reason: "unknown_field" });
  // the follow-up after its post went out
  const id = "harmonic:H1:h1-gartley-20261203T1300:telegram";
  decideDraft(sql, { id, decision: "approve", actor: "approver@x" }, { now: NOW + 60_000 });
  claimPublish(sql, { id }, { now: NOW + 60_000 });
  recordPublish(sql, { id, remoteId: "42" }, { now: NOW + 60_000 });
  const inv = fixture(); inv.patterns[0].state = "INVALIDATED";
  const after = await draftHarmonics({ ...env, PROJECTION: { harmonics: async () => inv } }, { now: NOW + 600_000 });
  assert.deepEqual(after.added, ["hinvalid:H1:h1-gartley-20261203T1300:telegram"]);
  assert.deepEqual((await draftHarmonics({ ...env, PROJECTION: { harmonics: async () => inv } }, { now: NOW + 900_000 })).added, [], "once");
});

test("HA9 the cron runs it whatever the pattern switch, only while gold trades; no model text for this kind", () => {
  const src = readFileSync(new URL("../src/index.mjs", import.meta.url), "utf8");
  const block = src.slice(src.indexOf("event?.cron === PATTERN_CRON"), src.indexOf("event?.cron === ANALYSIS_CRON"));
  assert.ok(block.indexOf("harmonicRun(env, at, fail)") >= 0 && block.indexOf("harmonicRun(env, at, fail)") < block.indexOf("fastPassOn(env)"), "before the fast-pass switch");
  assert.match(src, /async function harmonicRun\(env, at, fail\) \{\n\s+if \(!analysisRunDue\(at\)\) return;/);
  const write = readFileSync(new URL("../src/agent/write.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(/WRITE_KINDS = [^\n]*/.exec(write)[0], /harmonic/, "cta-write stays out");
});
