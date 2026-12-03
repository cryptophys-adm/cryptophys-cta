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
import { closingLines } from "../src/analysis-drafts.mjs";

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
    "Geometry fit 87%: how closely the ratios match, not a probability.",
    "Price when read: 2621.30 · 2:05 PM UTC",
    "",
    "Chart by TradingView.",
    "Educational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.",
    "#XAUUSD #gold"].join("\n"));
  const bear = harmonicText(cypher, r, { channel: "telegram" });
  assert.match(bear, /^Education · Harmonic pattern · XAUUSD 15m\nBearish Cypher · D formed in the PRZ · reversal condition met\n/);
  assert.match(bear, /The pattern is invalid if a 15m candle closes above 2670\.50\./);
  assert.match(bear, /Pattern levels \(0\.382 \/ 0\.618 of the C–D leg\): 2650\.00 · 2642\.80/, "Cypher and Shark measure on the C–D leg");
  // The closing block is the one every analysis post with a card carries, byte for byte (closingLines).
  for (const channel of HARMONIC_CHANNELS) assert.ok(harmonicText(gartley, r, { channel }).endsWith(["", ...closingLines(channel, { chart: true })].join("\n")), channel);
  assert.ok(bull.endsWith(["", ...closingLines("instagram")].join("\n").replace(/\n#.*$/, "\n#XAUUSD #gold")), "the same lines Instagram's pattern posts end with");
  for (const channel of HARMONIC_CHANNELS) for (const p of [gartley, cypher]) {
    const text = harmonicText(p, r, { channel });
    assert.ok(text, `${channel} ${p.name}: fits`);
    assert.deepEqual(checkContentDraft({ text, chart: true, allowLevels: true, now: NOW }).failures, [], `${channel} ${p.name}, with its card`);
    assert.match(text, /PRZ \(potential reversal zone, information only\)/, `${channel}: the PRZ always stays`);
    assert.match(text, /The pattern is invalid if/, `${channel}: the risk boundary always stays`);
    assert.doesNotMatch(text, /\b(BUY|SELL|LONG|SHORT)\b/);
    assert.doesNotMatch(text, /\bsignal\b|\btarget\b|\bentry\b|\bstop\b|\bprofit\b/i);
  }
  assert.deepEqual(HARMONIC_CHANNELS, ["threads", "telegram", "instagram"]);
  assert.equal(harmonicText(gartley, r, { channel: "x" }), null, "X's 280 characters cannot hold it whole: never cut short");
  // The guardian still fails it with any trading-signal word (its signal_words and instruction rules are not weakened).
  for (const bad of ["Entry at the PRZ: 2620.00", "Stop loss 2612.00", "Take profit 2643.80", "SL 2612.00 · TP 2634.90", "BUY at the PRZ", "Target: 2643.80"]) {
    const text = bull.replace("Geometry fit", `${bad}\nGeometry fit`);
    const f = passes(text).failures.map((x) => x.check);
    assert.ok(f.includes("signal_words") || f.includes("instruction"), `${bad}: ${f}`);
  }
});

test("HA3 once per pattern, when D has formed in the PRZ: never forming or projected, never provisional, never stale, never once T1 is reached; only the channel's charts; every draft waits for its card", () => {
  const r = readHarmonics(fixture());
  const skipped = [];
  const made = harmonicDrafts(r, { channelCharts: { telegram: ["M5", "M15", "H1", "H4", "D1"], threads: ["H1"], instagram: ["H1"], youtube: ["H1"], x: ["H1"] }, now: NOW, skipped });
  assert.deepEqual(made.map((d) => [d.id, d.kind, d.status]), [
    ["harmonic:H1:h1-gartley-20261203T1300:telegram", "harmonic", "needs_image"],
    ["harmonic:H1:h1-gartley-20261203T1300:threads", "harmonic", "needs_image"],
    ["harmonic:H1:h1-gartley-20261203T1300:instagram", "harmonic", "needs_image"],
    ["harmonic:M15:m15-cypher-20261203T1345:telegram", "harmonic", "needs_image"]], "H4 PRZ_PROJECTED not drafted; the 15m pattern only where 15m is chosen; never X or YouTube; never without its card");
  assert.deepEqual(skipped, [{ id: "harmonic:M5:m5-crab-provisional:telegram", reason: "geometry_provisional" }]);
  assert.ok(made.every((d) => d.guardian.pass && d.image_url === null && /Chart by TradingView\./.test(d.text)));
  // a channel's text format does not make it a text post (owner: "contentnya harus disertai gambar tidak hanya text")
  assert.ok(applySettings(made, effectiveSettings({ telegram: { kinds: ["harmonic"], format: "text" }, threads: { kinds: ["harmonic"] }, instagram: { kinds: ["harmonic"] } }), {}).every((d) => d.status === "needs_image"));
  assert.deepEqual(made[0].overlay.harmonic.points.D, { price: 2620.5, time: "2025-12-03T13:00:00.000Z" }, "the card's numbers are the draft's own");
  // once: an id already drafted is not drafted again
  assert.deepEqual(harmonicDrafts(r, { channelCharts: { telegram: ["H1"] }, known: new Set(made.map((d) => d.id)), now: NOW }), []);
  // stale: D formed 3 or more of its bars before the chart's last close
  const later = { ...r, closed: { ...r.closed, H1: r.closed.H1 + 3 * 3_600_000 } };
  const s2 = [];
  assert.deepEqual(harmonicDrafts(later, { channelCharts: { telegram: ["H1"] }, now: NOW + 3 * 3_600_000, skipped: s2 }), []);
  assert.deepEqual(s2.map((x) => x.reason), ["formed_stale"]);
  assert.equal(formedState({ chart: "H1", formed_at_ms: r.closed.H1 + 1 }, r.closed, NOW), "unknown", "a D after the last close is not trusted");
  // T1 (or T2) already reached when D is first seen: overtaken, not posted
  for (const t of ["t1", "t2"]) {
    const f = fixture(); f.patterns[0][t].reached = true;
    const s3 = [];
    assert.deepEqual(harmonicDrafts(readHarmonics(f), { channelCharts: { telegram: ["H1"] }, now: NOW, skipped: s3 }), [], t);
    assert.deepEqual(s3.map((x) => x.reason), ["levels_reached"]);
  }
});

test("HA4 the follow-up: once when the pattern is invalidated, only where its post went out", () => {
  const f = fixture();
  f.patterns[0].state = "INVALIDATED";
  const r = readHarmonics(f);
  const first = "harmonic:H1:h1-gartley-20261203T1300";
  const at = new Date(NOW - 3_600_000).toISOString();
  const history = [{ id: `${first}:telegram`, created_at: at, status: "published" }, { id: `${first}:threads`, created_at: at, status: "expired" }];
  const made = harmonicDrafts(r, { channelCharts: { telegram: ["H1"], threads: ["H1"] }, history, now: NOW });
  assert.deepEqual(made.map((d) => [d.id, d.kind, d.status, d.overlay.harmonic.status]), [["hinvalid:H1:h1-gartley-20261203T1300:telegram", "harmonic_invalidated", "needs_image", "invalidated"]]);
  assert.equal(made[0].text, [
    "Education · Harmonic pattern invalidated · XAUUSD H1",
    "Bullish Gartley",
    "",
    "An H1 candle closed below 2612.00: the pattern no longer holds.",
    "Its PRZ 2618.20–2623.90 and pattern levels no longer apply.",
    "Price when read: 2621.30 · 2:05 PM UTC",
    "",
    "Chart by TradingView.",
    "Educational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.",
    "#XAUUSD #gold"].join("\n"));
  assert.deepEqual(checkContentDraft({ text: made[0].text, chart: true, allowLevels: true, now: NOW }).failures, []);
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

test("HA7 at publish: only while its pattern stands (gone, invalidated, expired or T1 reached since: expired); an answer that cannot be read holds it", () => {
  const r = readHarmonics(fixture());
  const [d] = harmonicDrafts(r, { channelCharts: { telegram: ["H1"] }, now: NOW });
  assert.equal(harmonicPublishGate(d, fixture()), null);
  for (const [label, change, why] of [["invalidated", (f) => { f.patterns[0].state = "INVALIDATED"; }, "pattern_invalidated"], ["expired", (f) => { f.patterns[0].state = "EXPIRED"; }, "pattern_expired"],
    ["gone", (f) => { f.patterns.splice(0, 1); }, "pattern_gone"], ["T1 reached since", (f) => { f.patterns[0].t1.reached = true; }, "levels_reached_at_publish"], ["T2 reached", (f) => { f.patterns[0].t2.reached = true; }, "levels_reached_at_publish"]]) {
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
  // YouTube ticking the kind still drafts nothing (its media is a video), and makes no read
  saveChannelSettings(sql, { channel: "youtube", settings: { kinds: ["harmonic"] }, actor: "approver@x" }, { now: NOW });
  assert.deepEqual(await draftHarmonics({ ...env, CONTENT_CHANNELS: "threads,telegram,youtube" }, { now: NOW }), { status: "off" });
  assert.equal(calls, 0);
  saveChannelSettings(sql, { channel: "telegram", settings: { kinds: ["harmonic"], harmonic_charts: ["H1", "M15"] }, actor: "approver@x" }, { now: NOW });
  const one = await draftHarmonics(env, { now: NOW });
  assert.equal(calls, 1);
  assert.deepEqual(one.added.sort(), ["harmonic:H1:h1-gartley-20261203T1300:telegram", "harmonic:M15:m15-cypher-20261203T1345:telegram"]);
  assert.equal(getDraft(sql, "harmonic:H1:h1-gartley-20261203T1300:telegram").status, "needs_image", "waits for its card");
  assert.deepEqual((await draftHarmonics(env, { now: NOW + 300_000 })).added, [], "once per pattern");
  // fail closed
  assert.deepEqual(await draftHarmonics({ ...env, PROJECTION: {} }, { now: NOW }), { status: "no_method" });
  assert.deepEqual(await draftHarmonics({ ...env, PROJECTION: { harmonics: async () => ({ ...fixture(), patterns: [] }) } }, { now: NOW }), { status: "unreadable", reason: "empty" });
  assert.deepEqual(await draftHarmonics({ ...env, PROJECTION: { harmonics: async () => ({ ...fixture(), confidence: 0.9 }) } }, { now: NOW }), { status: "unreadable", reason: "unknown_field" });
  // the follow-up after its post went out
  const id = "harmonic:H1:h1-gartley-20261203T1300:telegram";
  sql.exec("UPDATE drafts SET status = 'pending', image_url = 'https://cta.cryptophys.work/media/ab.jpg' WHERE id = ?", id);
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

// ---- The card (owner 2026-12-03: "contentnya harus disertai gambar tidak hanya text") ----
import { overlayPrices, overlayTimes, overlayLabels, overlaySvg, geometryProblem, harmonicGeometryProblem, chartOf, widgetConfig, cardHtml, measureInChart, CARD_BARS } from "../src/card.mjs";
import { renderCard, MIN_CARD_BYTES } from "../src/render.mjs";
import { brandOf, DEFAULT_BRAND } from "../src/brands.mjs";
import { harmonicPreviewDraft } from "../src/harmonic-drafts.mjs";

const cardDraft = (state = "D_IN_PRZ", channel = "instagram") => {
  const f = fixture(); f.patterns[0].state = state;
  const r = readHarmonics(f);
  if (state === "INVALIDATED") {
    const at = new Date(NOW - 600_000).toISOString();
    return harmonicDrafts(r, { channelCharts: { [channel]: ["H1"] }, history: [{ id: `harmonic:H1:h1-gartley-20261203T1300:${channel}`, created_at: at, status: "published" }], now: NOW })[0];
  }
  return harmonicDrafts(r, { channelCharts: { [channel]: ["H1"] }, now: NOW })[0];
};
/** A measured geometry: the pane 1000 x 670 over prices 2600 to 2660, the five points at increasing x, the last bar at 700. */
const geoFor = (prices, { xs = [100, 220, 340, 460, 640], xLast = 700 } = {}) => ({ pane: { x: 1, y: 1, w: 1000, h: 670 }, xLast, xs, ys: prices.map((p) => ((2660 - p) / 60) * 670), range: { from: 2600, to: 2660 } });

test("HA10 the card's data and charts: the draft's own numbers only; every chart a TradingView interval; the five points anchored on their candles", () => {
  const d = cardDraft();
  assert.equal(chartOf(d), "H1");
  assert.deepEqual(overlayPrices(d.overlay), [2610.4, 2655.8, 2627.7, 2643.1, 2620.5, 2618.2, 2623.9, 2612, 2634.9, 2643.8, 2621.3]);
  assert.deepEqual(overlayTimes(d.overlay), ["2025-12-03T00:00:00.001Z", "2025-12-03T03:00:00.001Z", "2025-12-03T06:00:00.001Z", "2025-12-03T09:00:00.001Z", "2025-12-03T13:00:00.001Z"], "a point's candle opens at its time");
  for (const [chart, interval] of [["M1", "1"], ["M5", "5"], ["M15", "15"], ["H1", "60"], ["H4", "240"], ["D1", "D"]]) {
    assert.equal(chartOf({ kind: "harmonic", overlay: { harmonic: { chart } } }), chart);
    assert.equal(widgetConfig({ symbol: "OANDA:XAUUSD", chart }).interval, interval);
    assert.ok(CARD_BARS[chart] > 0);
  }
  const html = cardHtml(d, brandOf(DEFAULT_BRAND), { disclaimers: ["Educational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice."] });
  assert.match(html, /Education · Harmonic pattern/);
  assert.match(html, /"interval":"60"/);
  // the measurement finds each point's candle (open times) on TradingView's own bars
  const H1 = 3600, open0 = Date.parse("2025-12-02T00:00:00Z") / 1000;
  const bars = Array.from({ length: 40 }, (_, i) => [open0 + i * H1, 0, 2660, 2600, 2630]);
  const ps = { setMode() {}, setPriceRangeInPrice(r) { ps.r = r; }, priceToCoordinate: (p) => ((ps.r.to - p) / (ps.r.to - ps.r.from)) * 670 };
  const ts = { width: () => 1000, setBarSpacing() {}, setRightOffset() {}, indexToCoordinate: (i) => i * 10 };
  globalThis.window = { chartWidget: { model: () => ({ mainSeries: () => ({ priceScale: () => ps, bars: () => ({ lastIndex: () => 38, valueAt: (i) => bars[i] }), firstValue: () => 2630 }), timeScale: () => ts }), paneWidgets: () => [{ canvasElement: () => ({ getBoundingClientRect: () => ({ x: 1, y: 1, width: 1000, height: 670 }) }) }] } };
  try {
    const geo = measureInChart({ prices: overlayPrices(d.overlay), futureShare: 0.3, bars: 90, times: overlayTimes(d.overlay) });
    assert.deepEqual(geo.xs, [240, 270, 300, 330, 370], "X at 00:00 (bar 24) … D at 13:00 (bar 37)");
    assert.equal(harmonicGeometryProblem(geo, d.overlay), null);
  } finally { delete globalThis.window; }
});

test("HA11 the card's checks: all five points on the chart, in time order, D at or before the last candle; every level inside the price range; a failed check stores no card and says why", async () => {
  const d = cardDraft();
  const prices = overlayPrices(d.overlay);
  assert.equal(geometryProblem(geoFor(prices), prices), null);
  assert.equal(harmonicGeometryProblem(geoFor(prices), d.overlay), null);
  for (const [label, geo, why] of [
    ["X not loaded", geoFor(prices, { xs: [null, 220, 340, 460, 640] }), "a harmonic point is not on the chart"],
    ["four points", geoFor(prices, { xs: [220, 340, 460, 640] }), "a harmonic point is not on the chart"],
    ["out of order", geoFor(prices, { xs: [100, 340, 220, 460, 640] }), "the harmonic points are not in time order"],
    ["same candle", geoFor(prices, { xs: [100, 220, 220, 460, 640] }), "the harmonic points are not in time order"],
    ["D after the last candle", geoFor(prices, { xLast: 600 }), "D is after the last candle"]]) assert.equal(harmonicGeometryProblem(geo, d.overlay), why, label);
  assert.equal(geometryProblem(geoFor(prices, { xs: [100, 220, 340, 460, 1200] }), prices), "a pattern point is off the chart");
  assert.equal(geometryProblem({ ...geoFor(prices), ys: prices.map((p, i) => (i === 7 ? 900 : ((2660 - p) / 60) * 670)) }, prices), "a level is off the chart", "the invalidation outside the range");
  assert.equal(harmonicGeometryProblem(geoFor(prices), { pattern: {} }), null, "other kinds untouched");
  // the renderer refuses the card (the draft keeps waiting with the reason; renderImages notes it)
  const run = async (geo) => {
    const seen = {};
    const jpeg = new Uint8Array(MIN_CARD_BYTES + 1); jpeg[0] = 0xff; jpeg[1] = 0xd8;
    const browser = { async newPage() { return {
      async setViewport() {}, async setContent() {},
      frames: () => [{ url: () => "https://www.tradingview-widget.com/embed-widget/advanced-chart/", waitForSelector: async () => {}, evaluate: async (fn, arg) => { seen.arg = arg; return geo(arg.prices); } }],
      evaluate: async (fn, arg) => { if (arg !== undefined) { seen.svg = arg; return null; } return /iframe/.test(String(fn)) ? { x: 0, y: 0 } : "ok"; },
      async screenshot() { return jpeg; }
    }; }, async close() {} };
    return { bytes: await renderCard(d, brandOf(DEFAULT_BRAND), { launch: async () => browser, sleep: async () => {} }), seen };
  };
  const ok = await run((p) => geoFor(p));
  assert.equal(ok.bytes[0], 0xff);
  assert.deepEqual([ok.seen.arg.futureShare, ok.seen.arg.bars, ok.seen.arg.times.length], [0.3, 90, 5]);
  assert.match(ok.seen.svg, /<polyline /);
  await assert.rejects(run((p) => geoFor(p, { xs: [100, 340, 220, 460, 640] })), /overlay cannot be placed \(the harmonic points are not in time order\)/);
  await assert.rejects(run((p) => geoFor(p, { xLast: 600 })), /D is after the last candle/);
});

test("HA12 the overlay: the XABCD legs lettered at TradingView's own pixels, the PRZ box, the invalidation (dashed; solid and marked once broken), T1/T2; its words pass the guardian", () => {
  const d = cardDraft();
  const prices = overlayPrices(d.overlay);
  const geo = geoFor(prices);
  const svg = overlaySvg(d.overlay, geo);
  const y = (p) => (1 + ((2660 - p) / 60) * 670).toFixed(1);
  assert.match(svg, new RegExp(`<polyline points="101\\.0,${y(2610.4)} 221\\.0,${y(2655.8)} 341\\.0,${y(2627.7)} 461\\.0,${y(2643.1)} 641\\.0,${y(2620.5)}"`), "the legs at the chart's own pixel for each point");
  assert.equal((svg.match(/<polygon /g) ?? []).length, 2, "the two triangles");
  assert.equal((svg.match(/<circle /g) ?? []).length, 5);
  for (const k of ["X", "A", "B", "C", "D"]) assert.match(svg, new RegExp(`>${k}</text>`));
  assert.match(svg, new RegExp(`<rect x="633\\.0" y="${y(2623.9)}"`), "the PRZ box starts at D, from its high");
  assert.match(svg, />PRZ 2618\.20–2623\.90</);
  assert.match(svg, />Invalid on a close below 2612\.00</);
  assert.match(svg, /stroke-dasharray="10 6"/, "dashed while it stands");
  assert.match(svg, />T1 2634\.90 \(0\.382 A–D\)</);
  assert.match(svg, />T2 2643\.80 \(0\.618 A–D\)</);
  assert.match(svg, />Bullish Gartley · H1</);
  const dead = cardDraft("INVALIDATED");
  const ds = overlaySvg(dead.overlay, geoFor(overlayPrices(dead.overlay)));
  assert.match(ds, />Closed below 2612\.00</);
  assert.match(ds, />Bullish Gartley · H1 · invalidated</, "seen alone, it does not pass for an active pattern");
  assert.match(ds, /<path d="M/, "the broken line is marked");
  assert.doesNotMatch(ds, /stroke-dasharray="10 6"/);
  for (const o of [d.overlay, dead.overlay]) {
    const words = overlayLabels(o).join("\n");
    const g = checkContentDraft({ text: `Education. Not financial advice.\nChart by TradingView.\n${words}`, chart: true, allowLevels: true, now: NOW });
    assert.deepEqual(g.failures, []);
    assert.doesNotMatch(words, /\b(BUY|SELL|LONG|SHORT)\b/);
    assert.doesNotMatch(words, /\bentry\b|\bstop\b|\btarget\b|\bprofit\b|\bsignal\b/i);
  }
  // a bearish Cypher: the C–D leg, closes above
  const r = readHarmonics(fixture());
  const bear = harmonicDrafts(r, { channelCharts: { instagram: ["M15"] }, now: NOW })[0];
  assert.deepEqual(overlayLabels(bear.overlay).slice(-3), ["Invalid on a close above 2670.50", "T1 2650.00 (0.382 C–D)", "T2 2642.80 (0.618 C–D)"]);
});

test("HA13 the studio's card preview: the newest pattern of a chart, never stored or published; approver only", async () => {
  const r = readHarmonics(fixture());
  const p = harmonicPreviewDraft(r, "H1", { now: NOW });
  assert.deepEqual([p.kind, p.status, p.preview, p.overlay.harmonic.id], ["harmonic", "needs_image", true, "h1-gartley-20261203T1300"]);
  assert.equal(harmonicPreviewDraft(r, "H4", { now: NOW }), null, "PRZ_PROJECTED only: nothing to show");
  assert.equal(harmonicPreviewDraft(r, "H1", { invalidated: true, now: NOW }), null);
  const src = readFileSync(new URL("../src/app.mjs", import.meta.url), "utf8");
  const route = src.slice(src.indexOf('route === "GET /api/studio/harmonic-card"'), src.indexOf('route === "GET /api/studio/growth"'));
  assert.match(route, /approverOnly\(role\)/);
  assert.doesNotMatch(route, /\.add\(|attachImage|publishDraft|saveStudioSetting/, "nothing drafted, stored or published");
});
