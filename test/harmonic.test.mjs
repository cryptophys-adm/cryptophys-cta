// Harmonic pattern alerts (owner 2026-12-03: "buatkan signal harmonic pattern untuk CTA dan akan mengirimkan signal
// otomatis tidak terbatas waktu untuk semua timeframe, untuk setiap pattern yang terbentuk fit, lengkap dengan informasi
// PRZ & Risk Boundaries."; "contentnya harus disertai gambar tidak hanya text"). Analysis and education only (AGENTS.md
// rule 3); off in every channel until a person ticks it. The fixture is xauusd PR 848's field list.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { harmonicCheck, HARMONIC_CHARTS, TREND_WORDS_NEVER, HARMONIC_VOLUME, readTrend, readHarmonics, readPattern, harmonicText, harmonicInvalidatedText, harmonicDrafts, harmonicPublishGate, harmonicOfId, formedState, harmonicPreviewDraft, HARMONIC_TTL_MINUTES, HARMONIC_CHANNELS, CHART_TABLE } from "../src/harmonic-drafts.mjs";
import { checkContentDraft } from "../src/guardian.mjs";
import { defaultSettings, normalizeSettings, effectiveSettings, applySettings, KINDS, AUTO_DEFAULTS } from "../src/settings.mjs";
import { outsideDailyMax, kindFamily, closingLines } from "../src/analysis-drafts.mjs";
import { isStale, expireStale, addDrafts, getDraft, draftEvents, storedSettings, saveChannelSettings, channelCountsSince, draftIdsWithPrefix, draftsWithPrefixSince, recordPublish, claimPublish, decideDraft, studioSetting, saveStudioSetting, ANALYSIS_TTL_HOURS } from "../src/desk.mjs";
import { draftHarmonics, withFamily, HARMONIC_CLOSE_KEY } from "../src/app.mjs";
import { CHANNELS } from "../src/channels.mjs";
import { COMPOSE_KINDS } from "../src/compose.mjs";
import { overlayPrices, overlayTimes, overlayLabels, overlaySvg, geometryProblem, harmonicGeometryProblem, chartOf, widgetConfig, cardHtml, measureInChart, CARD_BARS } from "../src/card.mjs";
import { renderCard, MIN_CARD_BYTES } from "../src/render.mjs";
import { brandOf, DEFAULT_BRAND } from "../src/brands.mjs";

const { _note, ...FIXTURE } = JSON.parse(readFileSync(new URL("./fixtures/harmonics.json", import.meta.url), "utf8"));
const fixture = () => structuredClone(FIXTURE);
const NOW = FIXTURE.at_close_ms + 330_000; // 14:05:30 UTC, the read after the 14:00 close
const G = "hp-0a1b2c3d", CY = "hp-1e2f3a4b", CRAB = "hp-3c4d5e6f";
const raw = (f, id) => f.patterns.find((p) => p.id === id);
const withCard = (text) => checkContentDraft({ text, chart: true, allowLevels: true, now: NOW });

test("HA1 fail closed: no answer, an unknown field or version, a mode other than on, no list, an empty list or bad charts draft nothing; a pattern with an unknown field, chart or state, or on a chart not ok, is left out alone", () => {
  for (const [label, res, reason] of [["null", null, "no_answer"], ["array", [], "no_answer"], ["unknown top-level field", { ...fixture(), price: 1 }, "unknown_field"],
    ["another version", { ...fixture(), version: "cryptophys.public-harmonics.v2" }, "version"], ["record mode", { ...fixture(), mode: "record" }, "mode_record"], ["off", { ...fixture(), mode: "off" }, "mode_off"],
    ["no list", { ...fixture(), patterns: undefined }, "no_patterns"], ["empty", { ...fixture(), patterns: [] }, "empty"], ["no charts", { ...fixture(), charts: undefined }, "no_charts"],
    ["unknown chart", { ...fixture(), charts: { "2H": { status: "ok", reason: null, closed_ms: 1 } } }, "bad_charts"], ["ok without a close", { ...fixture(), charts: { "1H": { status: "ok", reason: null, closed_ms: null } } }, "bad_charts"],
    ["unchanged", { version: "cryptophys.public-harmonics.v1", mode: "on", at_close_ms: FIXTURE.at_close_ms, unchanged: true }, "unchanged"]]) {
    const r = readHarmonics(res);
    assert.deepEqual([r.ok, r.reason], [false, reason], label);
    assert.deepEqual(harmonicDrafts(r, { channelCharts: { telegram: ["H1"] }, now: NOW }), [], `${label}: nothing drafted`);
  }
  const f = fixture();
  raw(f, CY).rating = "A+";
  raw(f, G).chart = "2H";
  raw(f, CRAB).state = "MAYBE";
  const r = readHarmonics(f);
  assert.equal(r.ok, true);
  assert.deepEqual(r.skipped.map((x) => [x.id, x.reason]), [[CY, "unknown_field"], [G, "unknown_chart"], [CRAB, "unknown_state"]]);
  assert.deepEqual(r.patterns.map((p) => p.id), ["hp-2b3c4d5e"]);
  // FORMING_XABC (xauusd's stage order): read, never posted
  const fx = fixture(); Object.assign(raw(fx, "hp-2b3c4d5e"), { state: "FORMING_XABC" });
  assert.deepEqual(harmonicDrafts(readHarmonics(fx), { channelCharts: { telegram: ["H4"] }, now: NOW }), []);
  // a pattern on a chart that is not "ok" (a stale 1m): left out
  const one = fixture(); raw(one, G).chart = "1m";
  assert.deepEqual(readHarmonics(one).skipped, [{ id: G, reason: "chart_not_ok" }]);
  // impossible geometry or shape
  const base = raw(fixture(), G);
  for (const [label, change, why] of [["invalidation above D", { invalidation: { level: 2625, basis: "x" } }, "levels_not_sane"], ["invalidation basis unknown", { invalidation: { level: 2612, basis: "y" } }, "bad_invalidation"],
    ["T2 before T1", { targets: { ...base.targets, t2: 2630 } }, "levels_not_sane"], ["a leg unknown", { targets: { ...base.targets, leg: "XD" } }, "bad_targets"],
    ["points out of order", { points: { ...base.points, D: { price: 2620.5, time_ms: base.points.C.time_ms - 1 } } }, "points_out_of_order"], ["a point in the old shape", { points: { ...base.points, D: { price: 2620.5, time: 1 } } }, "bad_points"],
    ["D null in D_IN_PRZ", { points: { ...base.points, D: null } }, "no_d"], ["score over 1", { geometry_score: 1.2 }, "bad_score"],
    ["PRZ upside down", { prz: { low: 2624, high: 2618 } }, "bad_prz"], ["no D time", { d_formed_ms: null }, "bad_d_formed"], ["an id not hp-8hex", { id: "hp-xyz" }, "bad_id"], ["an unknown pattern", { pattern: "abcd" }, "bad_name"]]) {
    assert.equal(readPattern({ ...base, ...change }).error, why, label);
  }
});

test("HA2 the template, bullish and bearish: the PRZ as information, the risk boundary as the detector's own invalidation, T1/T2 on the leg xauusd names; the shared closing block; it passes the guardian with its card", () => {
  const r = readHarmonics(fixture());
  const gartley = r.patterns.find((p) => p.id === G), cypher = r.patterns.find((p) => p.id === CY);
  const bull = harmonicText(gartley, r, { channel: "telegram" });
  assert.equal(bull, [
    "Education · Harmonic pattern · XAUUSD H1",
    "Bullish Gartley · D formed in the PRZ",
    "",
    "X 2610.40 · A 2655.80 · B 2627.70 · C 2643.10 · D 2620.50",
    "PRZ (potential reversal zone, information only): 2618.20–2623.90",
    "With the higher-timeframe trend (H4 and daily structure up).",
    "The pattern is invalid if an H1 candle closes below 2612.00.",
    "Pattern levels (0.382 / 0.618 of the A–D leg): 2634.90 · 2643.80 (analysis, not trade objectives).",
    "D and the pattern levels can still shift while price stays inside the PRZ.",
    "Geometry fit 87%: how closely the ratios match, not a probability.",
    "As of the H1 close at 2:00 PM UTC",
    "",
    "Chart by TradingView.",
    "Educational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.",
    "#XAUUSD #gold"].join("\n"));
  const bear = harmonicText(cypher, r, { channel: "telegram" });
  assert.match(bear, /^Education · Harmonic pattern · XAUUSD 15m\nBearish Cypher · D formed in the PRZ · reversal condition met\n/);
  assert.match(bear, /The pattern is invalid if a 15m candle closes above 2670\.50\./);
  assert.match(bear, /Pattern levels \(0\.382 \/ 0\.618 of the C–D leg\): 2650\.00 · 2642\.80/, "the leg from targets.leg (CD), not from the name");
  assert.doesNotMatch(bear, /can still shift/, "fixed once the reversal is confirmed: no shift line");
  assert.match(bear, /PRZ \(potential reversal zone, information only\): 2659\.40–2664\.00\nWith the higher-timeframe trend \(H1 and H4 structure down\)\.\n/, "the trend line after the PRZ, words only");
  // the longest case still fits Threads whole: a bearish Deep Crab on the daily chart, D in the PRZ, prices over 4000
  const long = { ...gartley, chart: "D1", pattern: "deep_crab", name: "Deep Crab", direction: "bearish", prz: { low: 4123.45, high: 4156.78 }, invalidation: 4189.01,
    points: { X: { price: 4234.56, time: 1 }, A: { price: 4012.34, time: 2 }, B: { price: 4099.99, time: 3 }, C: { price: 4045.67, time: 4 }, D: { price: 4150.12, time: 5 } },
    targets: { leg: "A–D", t1: { price: 4098.76, reached: false }, t2: { price: 4066.54, reached: false } }, trend: { charts: ["D1"], bias: "down", with: true } };
  const lt = harmonicText(long, { closed: { D1: FIXTURE.charts.daily.closed_ms } }, { channel: "threads" });
  assert.ok(lt && lt.length <= 500, String(lt?.length));
  for (const must of ["PRZ (potential reversal zone, information only): 4123.45–4156.78", "The pattern is invalid if a daily candle closes above 4189.01.", "Pattern levels (0.382 / 0.618 of the A–D leg): 4098.76 · 4066.54 (analysis, not trade objectives).", "D and the pattern levels can still shift while price stays inside the PRZ.", "Bearish Deep Crab"]) assert.ok(lt.includes(must), must);
  const renamed = { ...cypher, targets: { ...cypher.targets, leg: "A–D" } };
  assert.match(harmonicText(renamed, r, { channel: "telegram" }), /of the A–D leg/, "the leg follows the data");
  // the one chart table names every chart and its candle
  assert.deepEqual(Object.fromEntries(Object.entries(CHART_TABLE).map(([k, c]) => [k, [c.code, c.candle]])),
    { "1m": ["M1", "a 1m candle"], "5m": ["M5", "a 5m candle"], "15m": ["M15", "a 15m candle"], "1H": ["H1", "an H1 candle"], "4H": ["H4", "an H4 candle"], daily: ["D1", "a daily candle"] });
  // the closing block is the one every analysis post with a card carries, byte for byte
  for (const channel of HARMONIC_CHANNELS) assert.ok(harmonicText(gartley, r, { channel }).endsWith(["", ...closingLines(channel, { chart: true })].join("\n")), channel);
  assert.deepEqual(HARMONIC_CHANNELS, ["threads", "telegram", "instagram"]);
  assert.equal(harmonicText(gartley, r, { channel: "x" }), null, "X's 280 characters cannot hold it whole: never cut short");
  for (const channel of HARMONIC_CHANNELS) for (const p of [gartley, cypher]) {
    const text = harmonicText(p, r, { channel });
    assert.ok(text, `${channel} ${p.name}: fits`);
    assert.deepEqual(withCard(text).failures, [], `${channel} ${p.name}, with its card`);
    assert.match(text, /PRZ \(potential reversal zone, information only\)/, `${channel}: the PRZ always stays`);
    assert.match(text, /The pattern is invalid if/, `${channel}: the risk boundary always stays`);
    assert.match(text, /Pattern levels/, `${channel}: the levels always stay`);
    assert.doesNotMatch(text, /\b(BUY|SELL|LONG|SHORT)\b/);
    assert.doesNotMatch(text, /\bsignal\b|\btarget\b|\bentry\b|\bstop\b|\bprofit\b/i);
  }
  // The guardian still fails it with any trading-signal word (its signal_words and instruction rules are not weakened).
  for (const bad of ["Entry at the PRZ: 2620.00", "Stop loss 2612.00", "Take profit 2643.80", "SL 2612.00 · TP 2634.90", "BUY at the PRZ", "Target: 2643.80"]) {
    const text = bull.replace("Geometry fit", `${bad}\nGeometry fit`);
    const f = withCard(text).failures.map((x) => x.check);
    assert.ok(f.includes("signal_words") || f.includes("instruction"), `${bad}: ${f}`);
  }
});

test("HA3 once per pattern, when D has formed in the PRZ: never projected, never without its levels, never stale, never once T1 is reached; only the channel's charts; every draft waits for its card", () => {
  const r = readHarmonics(fixture());
  const skipped = [];
  const made = harmonicDrafts(r, { channelCharts: { telegram: ["M5", "M15", "H1", "H4", "D1"], threads: ["H1"], instagram: ["H1"], youtube: ["H1"], x: ["H1"] }, now: NOW, skipped });
  assert.deepEqual(made.map((d) => [d.id, d.kind, d.status]), [
    [`harmonic:M15:${CY}:telegram`, "harmonic", "needs_image"],
    [`harmonic:H1:${G}:telegram`, "harmonic", "needs_image"],
    [`harmonic:H1:${G}:threads`, "harmonic", "needs_image"],
    [`harmonic:H1:${G}:instagram`, "harmonic", "needs_image"]], "4H PRZ_PROJECTED not drafted; the 15m pattern only where 15m is chosen; never X or YouTube; never without its card");
  assert.deepEqual(skipped, [{ id: `harmonic:M5:${CRAB}:telegram`, reason: "levels_missing" }], "D_IN_PRZ with null t1/t2 (before PR 848's change): nothing, not a post without levels");
  assert.ok(made.every((d) => d.guardian.pass && d.image_url === null && /Chart by TradingView\./.test(d.text)));
  // a channel's text format does not make it a text post (owner: "contentnya harus disertai gambar tidak hanya text")
  assert.ok(applySettings(made, effectiveSettings({ telegram: { kinds: ["harmonic"], format: "text" }, threads: { kinds: ["harmonic"] }, instagram: { kinds: ["harmonic"] } }), {}).every((d) => d.status === "needs_image"));
  assert.deepEqual(made[1].overlay.harmonic.points.D, { price: 2620.5, time: "2025-12-03T13:00:00.000Z" }, "the card's numbers are the draft's own");
  // a provisional score: nothing
  const pr = fixture(); raw(pr, G).geometry_provisional = true;
  const sp = [];
  assert.deepEqual(harmonicDrafts(readHarmonics(pr), { channelCharts: { telegram: ["H1"] }, now: NOW, skipped: sp }), []);
  assert.deepEqual(sp.map((x) => x.reason), ["geometry_provisional"]);
  // once: an id already drafted is not drafted again
  assert.deepEqual(harmonicDrafts(r, { channelCharts: { telegram: ["H1"] }, known: new Set(made.map((d) => d.id)), now: NOW }), []);
  // stale: D formed 3 or more of its bars before the chart's last close
  const later = { ...r, closed: { ...r.closed, H1: r.closed.H1 + 3 * 3_600_000 } };
  const s2 = [];
  assert.deepEqual(harmonicDrafts(later, { channelCharts: { telegram: ["H1"] }, now: NOW + 3 * 3_600_000, skipped: s2 }), []);
  assert.deepEqual(s2.map((x) => x.reason), ["formed_stale"]);
  assert.equal(formedState({ chart: "H1", formed_at_ms: r.closed.H1 + 1 }, r.closed, NOW), "unknown", "a D after the last close is not trusted");
  // T1 (or T2) already reached when D is first seen: overtaken, not posted
  for (const t of ["t1_reached", "t2_reached"]) {
    const f = fixture(); raw(f, G).targets[t] = true;
    const s3 = [];
    assert.deepEqual(harmonicDrafts(readHarmonics(f), { channelCharts: { telegram: ["H1"] }, now: NOW, skipped: s3 }), [], t);
    assert.deepEqual(s3.map((x) => x.reason), ["levels_reached"]);
  }
});

const invalidatedFixture = () => {
  const f = fixture();
  Object.assign(raw(f, G), { state: "INVALIDATED", live: false, ended: { reason: "invalidated", at_ms: FIXTURE.at_close_ms } });
  return f;
};

test("HA4 the follow-up: once when the pattern is invalidated, only where its post went out", () => {
  const r = readHarmonics(invalidatedFixture());
  const first = `harmonic:H1:${G}`;
  const at = new Date(NOW - 3_600_000).toISOString();
  const history = [{ id: `${first}:telegram`, created_at: at, status: "published" }, { id: `${first}:threads`, created_at: at, status: "expired" }];
  // off by default: no follow-up where nobody ticked it (owner 2026-12-03: "menghindari noise content harmonic invalidated")
  assert.deepEqual(harmonicDrafts(r, { channelCharts: { telegram: ["H1"], threads: ["H1"] }, history, now: NOW }), []);
  const made = harmonicDrafts(r, { channelCharts: { telegram: ["H1"], threads: ["H1"] }, followUps: new Set(["telegram", "threads"]), history, now: NOW });
  assert.deepEqual(made.map((d) => [d.id, d.kind, d.status, d.overlay.harmonic.status]), [[`hinvalid:H1:${G}:telegram`, "harmonic_invalidated", "needs_image", "invalidated"]]);
  assert.equal(made[0].text, [
    "Education · Harmonic pattern invalidated · XAUUSD H1",
    "Bullish Gartley",
    "",
    "An H1 candle closed below 2612.00: the pattern no longer holds.",
    "Its PRZ 2618.20–2623.90 and pattern levels no longer apply.",
    "As of the H1 close at 2:00 PM UTC",
    "",
    "Chart by TradingView.",
    "Educational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.",
    "#XAUUSD #gold"].join("\n"));
  assert.deepEqual(withCard(made[0].text).failures, []);
  assert.deepEqual(harmonicDrafts(r, { channelCharts: { telegram: ["H1"] }, followUps: new Set(["telegram"]), history, known: new Set([made[0].id]), now: NOW }), [], "once");
  assert.deepEqual(harmonicDrafts(r, { channelCharts: { telegram: ["H1"] }, followUps: new Set(["telegram"]), history: [], now: NOW }), [], "no post went out: no follow-up");
});

test("HA5 off by default in every channel (drafts, auto-approve, the invalidated follow-up); never 1m; no daily cap; follows its own kind for auto-approve; not in Create", () => {
  for (const c of CHANNELS) {
    const d = defaultSettings(c);
    assert.equal(d.kinds.includes("harmonic"), false, `${c}: not drafted by default`);
    assert.equal(d.auto_approve.includes("harmonic"), false, `${c}: not auto-approved by default`);
    assert.deepEqual(d.harmonic_charts, ["M15", "H1", "H4", "D1"], `${c}: from 15m up (5m retired 2026-12-04)`);
    assert.equal(d.harmonic_invalidated, false, `${c}: no invalidated follow-up by default`);
  }
  assert.ok(Object.values(AUTO_DEFAULTS).every((k) => !k.includes("harmonic")));
  // a stored row (saved before the kind existed) keeps its own kinds: off there too
  const stored = effectiveSettings({ telegram: { kinds: ["key_levels", "pattern", "daily_recap"], auto_approve: ["pattern"] } }, { telegram: { updated_at: "2026-12-01T00:00:00Z" } });
  assert.deepEqual([stored.telegram.kinds.includes("harmonic"), stored.telegram.auto_approve.includes("harmonic")], [false, false]);
  const on = normalizeSettings("telegram", { kinds: ["harmonic"], auto_approve: ["harmonic"], harmonic_charts: ["H1", "M15", "H1"], harmonic_invalidated: true });
  assert.deepEqual([on.ok, on.settings.kinds, on.settings.auto_approve, on.settings.harmonic_charts, on.settings.harmonic_invalidated], [true, ["harmonic"], ["harmonic"], ["M15", "H1"], true]);
  // 1m (owner 2026-12-03: "TF mulai 5m saja") and 5m (owner 2026-12-04: "ternyata terlalu noise kalau harmonic 5m
  // diposting di CTA karena terlambat 10menit. Jadi tidak perlu di post saja"): never offered; a stored setting that
  // names one keeps the rest without it, and saving one is accepted and dropped (a stored row from before)
  assert.equal(HARMONIC_CHARTS.includes("M1"), false);
  assert.equal(HARMONIC_CHARTS.includes("M5"), false);
  const old = effectiveSettings({ telegram: { kinds: ["harmonic"], harmonic_charts: ["M1", "M5", "M15", "H1"], max_per_day: 7 } });
  assert.deepEqual([old.telegram.harmonic_charts, old.telegram.max_per_day, old.telegram.kinds], [["M15", "H1"], 7, ["harmonic"]]);
  const saved5m = normalizeSettings("telegram", { kinds: ["harmonic"], harmonic_charts: ["M5", "H1"] });
  assert.deepEqual([saved5m.ok, saved5m.settings.harmonic_charts], [true, ["H1"]]);
  assert.equal(normalizeSettings("telegram", { harmonic_invalidated: "yes" }).ok, false);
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
  assert.equal(applySettings(made, settings, { today: { telegram: 1 } }).length, 2, "over the day's maximum, still drafted");
  assert.equal(applySettings(made, effectiveSettings({}), {}).length, 0, "the defaults drop them (kind_off)");
});

function sqlite() {
  const db = new DatabaseSync(":memory:");
  return { exec(q, ...b) { const s = db.prepare(q); const out = /^\s*SELECT|\bRETURNING\b/i.test(q) ? s.all(...b) : (s.run(...b), []); return { toArray: () => out.map((r) => ({ ...r })) }; } };
}

test("HA6 expiry: each chart's own life, never longer than the analysis limit; the daily count leaves them out", () => {
  assert.deepEqual(HARMONIC_TTL_MINUTES, { M5: 30, M15: 60, H1: 120, H4: 120, D1: 120 });
  assert.ok(Object.values(HARMONIC_TTL_MINUTES).every((m) => m <= ANALYSIS_TTL_HOURS * 60));
  const made = (chart, minutesAgo) => ({ id: `harmonic:${chart}:hp-00000001:telegram`, kind: "harmonic", created_at: new Date(NOW - minutesAgo * 60_000).toISOString() });
  assert.deepEqual([isStale(made("M5", 29), { now: NOW }), isStale(made("M5", 31), { now: NOW }), isStale(made("M15", 59), { now: NOW }), isStale(made("M15", 61), { now: NOW }), isStale(made("D1", 119), { now: NOW }), isStale(made("D1", 121), { now: NOW })],
    [false, true, false, true, false, true]);
  assert.equal(isStale({ ...made("M5", 31), kind: "harmonic_invalidated" }, { now: NOW }), true);
  const sql = sqlite();
  const r = readHarmonics(fixture());
  addDrafts(sql, harmonicDrafts(r, { channelCharts: { telegram: ["H1", "M15"] }, now: NOW }), { now: NOW });
  assert.deepEqual(channelCountsSince(sql, new Date(NOW - 86_400_000).toISOString()), {}, "outside the daily maximum");
  assert.deepEqual(expireStale(sql, { now: NOW + 50 * 60_000 }), []);
  assert.deepEqual(expireStale(sql, { now: NOW + 61 * 60_000 }), [`harmonic:M15:${CY}:telegram`], "the 15m alert at an hour, the H1 one not yet");
  assert.equal(getDraft(sql, `harmonic:M15:${CY}:telegram`).status, "expired");
  assert.match(draftEvents(sql, `harmonic:M15:${CY}:telegram`).find((e) => e.action === "expired").detail, /older than 60 minutes/);
  assert.deepEqual(expireStale(sql, { now: NOW + 121 * 60_000 }), [`harmonic:H1:${G}:telegram`]);
  assert.deepEqual(harmonicOfId("hinvalid:M5:hp-0000abcd:threads"), { kind: "harmonic_invalidated", chart: "M5", id: "hp-0000abcd", channel: "threads" });
});

test("HA7 at publish: only while its pattern stands (gone, invalidated, expired or T1 reached since: expired); an answer that cannot be read holds it", () => {
  const r = readHarmonics(fixture());
  const d = harmonicDrafts(r, { channelCharts: { telegram: ["H1"] }, now: NOW })[0];
  assert.equal(harmonicPublishGate(d, fixture()), null);
  for (const [label, change, why] of [["invalidated", (f) => { raw(f, G).state = "INVALIDATED"; }, "pattern_invalidated"], ["expired", (f) => { raw(f, G).state = "EXPIRED"; }, "pattern_expired"],
    ["gone", (f) => { f.patterns.splice(f.patterns.indexOf(raw(f, G)), 1); }, "pattern_gone"], ["T1 reached since", (f) => { raw(f, G).targets.t1_reached = true; raw(f, G).targets.t1_reached_ms = FIXTURE.at_close_ms; }, "levels_reached_at_publish"],
    ["T2 reached", (f) => { raw(f, G).targets.t2_reached = true; }, "levels_reached_at_publish"]]) {
    const f = fixture(); change(f);
    assert.equal(harmonicPublishGate(d, f), why, label);
  }
  for (const res of [null, {}, { ...fixture(), price: 1 }, { ...fixture(), patterns: [] }, { ...fixture(), mode: "record" }]) assert.equal(harmonicPublishGate(d, res), "unchecked");
  const f = fixture(); raw(f, G).rating = 1;
  assert.equal(harmonicPublishGate(d, f), "unchecked", "its own pattern unreadable: held, not expired");
  const stale = fixture(); stale.charts["1H"] = { status: "unread", reason: "stale", closed_ms: null };
  assert.equal(harmonicPublishGate(d, stale), "unchecked", "its chart not read: held");
  assert.equal(harmonicPublishGate({ kind: "pattern" }, null), null, "other kinds untouched");
});

function deskEnv(projection, extra = {}) {
  const sql = sqlite();
  const api = {
    settings: async () => storedSettings(sql), saveSettings: async (i, now) => saveChannelSettings(sql, i, { now }), channelCounts: async (s) => channelCountsSince(sql, s),
    idsWithPrefix: async (p) => draftIdsWithPrefix(sql, p), draftsSince: async (p, s) => draftsWithPrefixSince(sql, p, s), add: async (d, now) => addDrafts(sql, d, { now }),
    studioSetting: async (k) => studioSetting(sql, k), saveStudioSetting: async (i, now) => saveStudioSetting(sql, i, { now })
  };
  return { sql, env: { CONTENT_DESK: { idFromName: () => "desk", get: () => api }, CONTENT_CHANNELS: "threads,telegram,instagram", PROJECTION: projection, ...extra } };
}

test("HA8 the run: nothing, not even the read, while no channel takes the kind; fail closed without the method or with an empty answer; an unchanged close skipped by sinceCloseMs; once per pattern", async () => {
  const asked = [];
  let answer = fixture();
  const projection = { harmonics: async (input) => { asked.push(input); return answer; } };
  const { sql, env } = deskEnv(projection);
  assert.deepEqual(await draftHarmonics(env, { now: NOW }), { status: "off" });
  assert.equal(asked.length, 0, "merging changes nothing: no read, no draft");
  // YouTube ticking the kind still drafts nothing (its media is a video), and makes no read
  saveChannelSettings(sql, { channel: "youtube", settings: { kinds: ["harmonic"] }, actor: "approver@x" }, { now: NOW });
  assert.deepEqual(await draftHarmonics({ ...env, CONTENT_CHANNELS: "threads,telegram,youtube" }, { now: NOW }), { status: "off" });
  assert.equal(asked.length, 0);
  saveChannelSettings(sql, { channel: "telegram", settings: { kinds: ["harmonic"], harmonic_charts: ["H1", "M15", "M5"], harmonic_invalidated: true }, actor: "approver@x" }, { now: NOW });
  const one = await draftHarmonics(env, { now: NOW });
  assert.deepEqual(asked, [{}], "the first read asks for everything");
  assert.deepEqual(one.added.sort(), [`harmonic:H1:${G}:telegram`, `harmonic:M15:${CY}:telegram`]);
  // 5m is retired (owner 2026-12-04): a stored setting naming it drafts nothing on 5m, not even a skip
  assert.equal(one.dropped, undefined);
  assert.equal(getDraft(sql, `harmonic:H1:${G}:telegram`).status, "needs_image", "waits for its card");
  assert.deepEqual(studioSetting(sql, HARMONIC_CLOSE_KEY).value, { at_close_ms: FIXTURE.at_close_ms });
  // the same close: xauusd answers unchanged, no draft work
  answer = { version: "cryptophys.public-harmonics.v1", mode: "on", at_close_ms: FIXTURE.at_close_ms, unchanged: true };
  assert.deepEqual(await draftHarmonics(env, { now: NOW + 60_000 }), { status: "unchanged" });
  assert.deepEqual(asked.at(-1), { sinceCloseMs: FIXTURE.at_close_ms });
  answer = fixture();
  assert.deepEqual((await draftHarmonics(env, { now: NOW + 300_000 })).added, [], "once per pattern");
  // fail closed
  assert.deepEqual(await draftHarmonics({ ...env, PROJECTION: {} }, { now: NOW }), { status: "no_method" });
  assert.deepEqual(await draftHarmonics({ ...env, PROJECTION: { harmonics: async () => ({ ...fixture(), patterns: [] }) } }, { now: NOW }), { status: "unreadable", reason: "empty" });
  assert.deepEqual(await draftHarmonics({ ...env, PROJECTION: { harmonics: async () => ({ ...fixture(), confidence: 0.9 }) } }, { now: NOW }), { status: "unreadable", reason: "unknown_field" });
  assert.deepEqual(await draftHarmonics({ ...env, PROJECTION: { harmonics: async () => ({ ...fixture(), mode: "record" }) } }, { now: NOW }), { status: "unreadable", reason: "mode_record" });
  // the follow-up after its post went out (with its card)
  const id = `harmonic:H1:${G}:telegram`;
  sql.exec("UPDATE drafts SET status = 'pending', image_url = 'https://cta.cryptophys.work/media/ab.jpg' WHERE id = ?", id);
  decideDraft(sql, { id, decision: "approve", actor: "approver@x" }, { now: NOW + 60_000 });
  claimPublish(sql, { id }, { now: NOW + 60_000 });
  recordPublish(sql, { id, remoteId: "42" }, { now: NOW + 60_000 });
  const inv = invalidatedFixture(); inv.at_close_ms += 900_000;
  const after = await draftHarmonics({ ...env, PROJECTION: { harmonics: async () => inv } }, { now: NOW + 600_000 });
  assert.deepEqual(after.added, [`hinvalid:H1:${G}:telegram`]);
  assert.deepEqual((await draftHarmonics({ ...env, PROJECTION: { harmonics: async () => ({ ...inv, at_close_ms: inv.at_close_ms + 300_000 }) } }, { now: NOW + 900_000 })).added, [], "once");
});

test("HA9 the cron runs it whatever the pattern switch, only while gold trades, with its cards; no model text for this kind", () => {
  const src = readFileSync(new URL("../src/index.mjs", import.meta.url), "utf8");
  const block = src.slice(src.indexOf("event?.cron === PATTERN_CRON"), src.indexOf("event?.cron === ANALYSIS_CRON"));
  assert.ok(block.indexOf("harmonicRun(env, at, fail)") >= 0 && block.indexOf("harmonicRun(env, at, fail)") < block.indexOf("fastPassOn(env)"), "before the fast-pass switch");
  assert.match(src, /async function harmonicRun\(env, at, fail\) \{\n\s+if \(!analysisRunDue\(at\)\) return;/);
  assert.match(src, /if \(h\?\.added\?\.length\) \{ await cards\(env, fail\); await publishNow\(env, fail\); \}/);
  const write = readFileSync(new URL("../src/agent/write.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(/WRITE_KINDS = [^\n]*/.exec(write)[0], /harmonic/, "cta-write stays out");
});

// ---- The card (owner 2026-12-03: "contentnya harus disertai gambar tidak hanya text") ----
const cardDraft = (invalidated = false, channel = "instagram") => {
  if (invalidated) {
    const at = new Date(NOW - 600_000).toISOString();
    return harmonicDrafts(readHarmonics(invalidatedFixture()), { channelCharts: { [channel]: ["H1"] }, followUps: new Set([channel]), history: [{ id: `harmonic:H1:${G}:${channel}`, created_at: at, status: "published" }], now: NOW })[0];
  }
  return harmonicDrafts(readHarmonics(fixture()), { channelCharts: { [channel]: ["H1"] }, now: NOW })[0];
};
/** A measured geometry: the pane 1000 x 670 over prices 2600 to 2660, the five points at increasing x, the last bar at 700. */
const geoFor = (prices, { xs = [100, 220, 340, 460, 640], xLast = 700 } = {}) => ({ pane: { x: 1, y: 1, w: 1000, h: 670 }, xLast, xs, ys: prices.map((p) => ((2660 - p) / 60) * 670), range: { from: 2600, to: 2660 } });

test("HA10 the card's data and charts: the draft's own numbers only; every chart a TradingView interval; the five points anchored on their candles by bar-close time", () => {
  const d = cardDraft();
  assert.equal(chartOf(d), "H1");
  assert.deepEqual(overlayPrices(d.overlay), [2610.4, 2655.8, 2627.7, 2643.1, 2620.5, 2618.2, 2623.9, 2612, 2634.9, 2643.8]);
  assert.deepEqual(overlayTimes(d.overlay), ["2025-12-03T01:00:00.000Z", "2025-12-03T04:00:00.000Z", "2025-12-03T07:00:00.000Z", "2025-12-03T10:00:00.000Z", "2025-12-03T13:00:00.000Z"]);
  for (const [chart, interval] of [["M5", "5"], ["M15", "15"], ["H1", "60"], ["H4", "240"], ["D1", "D"]]) {
    assert.equal(chartOf({ kind: "harmonic", overlay: { harmonic: { chart } } }), chart);
    assert.equal(widgetConfig({ symbol: "OANDA:XAUUSD", chart }).interval, interval);
    assert.ok(CARD_BARS[chart] > 0);
  }
  const html = cardHtml(d, brandOf(DEFAULT_BRAND), { disclaimers: ["Educational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice."] });
  assert.match(html, /Education · Harmonic pattern/);
  assert.match(html, /"interval":"60"/);
  // the measurement finds each point's candle (its close) on TradingView's own bars
  const H1 = 3600, open0 = Date.parse("2025-12-02T00:00:00Z") / 1000;
  const bars = Array.from({ length: 40 }, (_, i) => [open0 + i * H1, 0, 2660, 2600, 2630]);
  const ps = { setMode() {}, setPriceRangeInPrice(r) { ps.r = r; }, priceToCoordinate: (p) => ((ps.r.to - p) / (ps.r.to - ps.r.from)) * 670 };
  const ts = { width: () => 1000, setBarSpacing() {}, setRightOffset() {}, indexToCoordinate: (i) => i * 10 };
  globalThis.window = { chartWidget: { model: () => ({ mainSeries: () => ({ priceScale: () => ps, bars: () => ({ lastIndex: () => 38, valueAt: (i) => bars[i] }), firstValue: () => 2630 }), timeScale: () => ts }), paneWidgets: () => [{ canvasElement: () => ({ getBoundingClientRect: () => ({ x: 1, y: 1, width: 1000, height: 670 }) }) }] } };
  try {
    const geo = measureInChart({ prices: overlayPrices(d.overlay), futureShare: 0.3, bars: 90, times: overlayTimes(d.overlay) });
    assert.deepEqual(geo.xs, [240, 270, 300, 330, 360], "X's candle closes at 01:00 (bar 24, opened 00:00) … D's at 13:00 (bar 36)");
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
  const svg = overlaySvg(d.overlay, geoFor(overlayPrices(d.overlay)));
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
  const dead = cardDraft(true);
  const ds = overlaySvg(dead.overlay, geoFor(overlayPrices(dead.overlay)));
  assert.match(ds, />Closed below 2612\.00</);
  assert.match(ds, />Bullish Gartley · H1 · invalidated</, "seen alone, it does not pass for an active pattern");
  assert.match(ds, /<path d="M/, "the broken line is marked");
  assert.doesNotMatch(ds, /stroke-dasharray="10 6"/);
  // without T1/T2 (an invalidated pattern before xauusd sends them): no ticks, nothing invented
  const bare = { ...dead.overlay, harmonic: { ...dead.overlay.harmonic, t1: null, t2: null, leg: null } };
  assert.doesNotMatch(overlaySvg(bare, geoFor(overlayPrices(bare))), /T1|T2/);
  for (const o of [d.overlay, dead.overlay, bare]) {
    const words = overlayLabels(o).join("\n");
    assert.deepEqual(withCard(`Education. Not financial advice.\nChart by TradingView.\n${words}`).failures, []);
    assert.doesNotMatch(words, /\b(BUY|SELL|LONG|SHORT)\b/);
    assert.doesNotMatch(words, /\bentry\b|\bstop\b|\btarget\b|\bprofit\b|\bsignal\b/i);
  }
  const bear = harmonicDrafts(readHarmonics(fixture()), { channelCharts: { instagram: ["M15"] }, now: NOW })[0];
  assert.deepEqual(overlayLabels(bear.overlay).slice(-3), ["Invalid on a close above 2670.50", "T1 2650.00 (0.382 C–D)", "T2 2642.80 (0.618 C–D)"]);
});

test("HA13 the studio's card preview: the newest pattern of a chart, never stored or published; approver only", () => {
  const r = readHarmonics(fixture());
  const p = harmonicPreviewDraft(r, "H1", { now: NOW });
  assert.deepEqual([p.kind, p.status, p.preview, p.overlay.harmonic.id], ["harmonic", "needs_image", true, G]);
  assert.equal(harmonicPreviewDraft(r, "H4", { now: NOW }), null, "PRZ_PROJECTED only: nothing to show");
  assert.equal(harmonicPreviewDraft(r, "M5", { now: NOW }), null, "no levels yet: nothing to show");
  assert.equal(harmonicPreviewDraft(r, "H1", { invalidated: true, now: NOW }), null);
  assert.equal(harmonicPreviewDraft(readHarmonics(invalidatedFixture()), "H1", { invalidated: true, now: NOW }).kind, "harmonic_invalidated");
  const src = readFileSync(new URL("../src/app.mjs", import.meta.url), "utf8");
  const route = src.slice(src.indexOf('route === "GET /api/studio/harmonic-card"'), src.indexOf('route === "GET /api/studio/growth"'));
  assert.match(route, /approverOnly\(role\)/);
  assert.doesNotMatch(route, /\.add\(|attachImage|publishDraft|saveStudioSetting/, "nothing drafted, stored or published");
});

test("HA14 only patterns the higher-timeframe trend supports (owner 2026-12-03: \"hanya posting yang didukung trend\"); fail closed without the field", () => {
  const ids = (f, skipped) => harmonicDrafts(readHarmonics(f), { channelCharts: { telegram: ["H1", "M15"] }, now: NOW, skipped }).map((d) => d.id);
  assert.deepEqual(ids(fixture()), [`harmonic:M15:${CY}:telegram`, `harmonic:H1:${G}:telegram`]);
  for (const [label, change, why] of [
    ["no trend field (today's v1, before PR-H4)", (t) => { delete t.trend; }, "trend_missing"],
    ["trend null", (t) => { t.trend = null; }, "trend_missing"],
    ["with false", (t) => { t.trend.with = false; }, "not_with_trend"],
    ["with null", (t) => { t.trend.with = null; }, "not_with_trend"],
    ["bias mixed", (t) => { t.trend.bias = "mixed"; }, "not_with_trend"],
    ["with true but the bias the other way", (t) => { t.trend.bias = "down"; }, "not_with_trend"],
    ["no charts named", (t) => { t.trend.charts = {}; }, "not_with_trend"]]) {
    const f = fixture(); change(raw(f, G));
    const skipped = [];
    assert.deepEqual(ids(f, skipped), [`harmonic:M15:${CY}:telegram`], label);
    assert.deepEqual(skipped.map((x) => x.reason), [why], label);
  }
  // a trend of another shape: that pattern is left out as unreadable
  for (const bad of [{ charts: { "2H": "up" }, bias: "up", with: true }, { charts: {}, bias: "sideways", with: true }, { charts: {}, bias: "up", with: "yes" }, { charts: [], bias: "up", with: true }, { charts: {}, bias: "up", with: true, score: 1 }]) {
    const f = fixture(); raw(f, G).trend = bad;
    assert.deepEqual(readHarmonics(f).skipped, [{ id: G, reason: "bad_trend" }], JSON.stringify(bad));
  }
  assert.deepEqual(readTrend({ charts: { "15m": "up", "1H": "up" }, bias: "up", with: true }), { charts: ["M15", "H1"], bias: "up", with: true, structure: { M15: "up", H1: "up" } });
  assert.deepEqual(readTrend({ charts: { "15m": "down", "1H": null }, bias: "down", with: false }).structure, { M15: "down", H1: null });
  // the studio's volume: the with-trend study where there is one, else the counts before the filter
  // H1, H4, daily: none with the trend in the 13 days studied ("rare" in the studio)
  assert.deepEqual([HARMONIC_VOLUME.M5.with_trend, HARMONIC_VOLUME.M15.with_trend, HARMONIC_VOLUME.H1.with_trend, HARMONIC_VOLUME.H4.with_trend, HARMONIC_VOLUME.D1.with_trend],
    [{ mean: 7.3, max: 22 }, { mean: 1.2, max: 5 }, { mean: 0, max: 0 }, { mean: 0, max: 0 }, { mean: 0, max: 0 }]);
  assert.match(readFileSync(new URL("../public/studio/studio.js", import.meta.url), "utf8"), /with the trend: rare \(none in the 13 days studied\)/);
  assert.equal(HARMONIC_VOLUME.M1, undefined);
  // the invalidated follow-up needs no trend (it says the pattern no longer holds)
  const inv = invalidatedFixture(); delete raw(inv, G).trend;
  const at = new Date(NOW - 600_000).toISOString();
  assert.equal(harmonicDrafts(readHarmonics(inv), { channelCharts: { telegram: ["H1"] }, followUps: new Set(["telegram"]), history: [{ id: `harmonic:H1:${G}:telegram`, created_at: at, status: "published" }], now: NOW }).length, 1);
  // descriptive only (orchestrator, HMTF-TREND: no better outcome with the trend, volume only): no draft says probability,
  // confirmed, strong or high-confidence, beyond the fit line's own "not a probability"
  assert.deepEqual(TREND_WORDS_NEVER, ["probability", "confirmed", "strong", "high-confidence"]);
  const texts = [];
  for (const channel of HARMONIC_CHANNELS) {
    texts.push(...harmonicDrafts(readHarmonics(fixture()), { channelCharts: { [channel]: ["M5", "M15", "H1", "H4", "D1"] }, now: NOW }).flatMap((d) => [d.text, ...overlayLabels(d.overlay)]));
    texts.push(...harmonicDrafts(readHarmonics(invalidatedFixture()), { channelCharts: { [channel]: ["H1"] }, followUps: new Set([channel]), history: [{ id: `harmonic:H1:${G}:${channel}`, created_at: at, status: "published" }], now: NOW }).flatMap((d) => [d.text, ...overlayLabels(d.overlay)]));
  }
  assert.ok(texts.length >= 8 && texts.some((t) => /With the higher-timeframe trend/.test(t)));
  for (const t of texts) {
    const said = t.replace(/not a probability/g, "");
    for (const w of TREND_WORDS_NEVER) assert.ok(!said.toLowerCase().includes(w), `"${w}" in: ${t}`);
  }
  // the trend line goes before the title, PRZ, invalidation and levels when Threads runs short, after the time line
  const src = readFileSync(new URL("../src/harmonic-drafts.mjs", import.meta.url), "utf8");
  assert.match(src, /fit\(lines, \[\.\.\.\(przPool \? \[przPool\] : \[\]\), \.\.\.\(przZone \? \[przZone\] : \[\]\), points, fitLine, when, \.\.\.\(against \? \[\] : \[trendLine\]\), \[named,/);
});

test("HA14b against the higher-timeframe trend (owner 2026-12-04: option 2): posted only once the reversal is confirmed, fresh by its confirmation, and it always says so", () => {
  const close = FIXTURE.at_close_ms, H = 3_600_000;
  const against = (f, change = {}) => Object.assign(raw(f, G), { trend: { charts: { "4H": "down", daily: "down" }, bias: "down", with: false }, ...change });
  const run = (f, channel = "telegram") => { const skipped = []; const d = harmonicDrafts(readHarmonics(f), { channelCharts: { [channel]: ["H1"] }, now: NOW, skipped }); return { d, why: skipped.map((x) => x.reason) }; };
  // D in the PRZ, not yet confirmed: nothing, with why.
  const f0 = fixture(); against(f0);
  assert.deepEqual(run(f0).why, ["against_trend_unconfirmed"]);
  // Confirmed at the last close: posted, with the line; fresh by the confirmation even when D formed long before.
  const f1 = fixture(); against(f1, { state: "REVERSAL_CONFIRMED", reversal_confirmed_ms: close, d_formed_ms: close - 10 * H });
  const r1 = run(f1);
  assert.deepEqual(r1.why, []);
  assert.equal(r1.d.length, 1);
  assert.match(r1.d[0].text, /^Against the higher-timeframe trend \(H4 and daily structure down\)\.$/m);
  assert.doesNotMatch(r1.d[0].text, /With the higher-timeframe trend/);
  assert.match(r1.d[0].text, /reversal condition met/);
  assert.equal(withCard(r1.d[0].text).pass, true, "the guardian passes it");
  assert.deepEqual(r1.d[0].overlay.harmonic.trend, { bias: "down", with: false, charts: ["H4", "D1"] });
  const said = r1.d[0].text.replace(/not a probability/g, "").toLowerCase();
  for (const w of TREND_WORDS_NEVER) assert.ok(!said.includes(w), w);
  // Every channel keeps the line, Threads' short limit included (it is never dropped for length).
  for (const channel of HARMONIC_CHANNELS) assert.match(run(f1, channel).d[0]?.text ?? "", /Against the higher-timeframe trend/, channel);
  // Confirmed too long ago, or with no confirmation time: nothing.
  const f2 = fixture(); against(f2, { state: "REVERSAL_CONFIRMED", reversal_confirmed_ms: close - 5 * H });
  assert.deepEqual(run(f2).why, ["confirmed_stale"]);
  const f3 = fixture(); against(f3, { state: "REVERSAL_CONFIRMED", reversal_confirmed_ms: null });
  assert.deepEqual(run(f3).why, ["confirmed_time_unknown"]);
  // Not "against" (nor split, HA14c): a mixed bias on one chart, an unknown bias, a trend that contradicts itself, or no
  // charts named stay out, confirmed or not.
  for (const trend of [{ charts: { "4H": "down" }, bias: "mixed", with: false }, { charts: { "4H": "down" }, bias: null, with: null },
    { charts: { "4H": "down" }, bias: "down", with: true }, { charts: { "4H": "up" }, bias: "up", with: false }, { charts: {}, bias: "down", with: false }]) {
    const f = fixture(); against(f, { state: "REVERSAL_CONFIRMED", reversal_confirmed_ms: close, trend });
    assert.deepEqual(run(f).why, ["not_with_trend"], JSON.stringify(trend));
  }
  // With the trend: unchanged, D's freshness (a with-trend pattern needs no confirmation).
  const f4 = fixture();
  assert.equal(run(f4).d.length, 1);
  assert.match(run(f4).d[0].text, /With the higher-timeframe trend/);
});

test("HA14c higher timeframes split (owner 2026-12-04: \"ya, buat PR-nya\"): posted only once the reversal is confirmed, fresh by its confirmation, and it always says so", () => {
  const close = FIXTURE.at_close_ms, H = 3_600_000;
  const split = (f, change = {}) => Object.assign(raw(f, G), { trend: { charts: { "4H": "up", daily: "down" }, bias: "mixed", with: false }, ...change });
  const run = (f, channel = "telegram") => { const skipped = []; const d = harmonicDrafts(readHarmonics(f), { channelCharts: { [channel]: ["H1"] }, now: NOW, skipped }); return { d, why: skipped.map((x) => x.reason) }; };
  // D in the PRZ, not yet confirmed: nothing, with why.
  const f0 = fixture(); split(f0);
  assert.deepEqual(run(f0).why, ["split_trend_unconfirmed"]);
  // Confirmed at the last close: posted with the split line, each chart's own structure in xauusd's order.
  const f1 = fixture(); split(f1, { state: "REVERSAL_CONFIRMED", reversal_confirmed_ms: close, d_formed_ms: close - 10 * H });
  const r1 = run(f1);
  assert.deepEqual(r1.why, []);
  assert.equal(r1.d.length, 1);
  assert.match(r1.d[0].text, /^Higher timeframes split \(H4 structure up, daily structure down\)\.$/m);
  assert.doesNotMatch(r1.d[0].text, /With the higher-timeframe trend|Against the higher-timeframe trend/);
  assert.match(r1.d[0].text, /reversal condition met/);
  assert.equal(withCard(r1.d[0].text).pass, true, "the guardian passes it");
  assert.deepEqual(r1.d[0].overlay.harmonic.trend, { bias: "mixed", with: false, charts: ["H4", "D1"] });
  const said = r1.d[0].text.replace(/not a probability/g, "").toLowerCase();
  for (const w of TREND_WORDS_NEVER) assert.ok(!said.includes(w), w);
  // Every channel keeps the line, Threads' short limit included.
  for (const channel of HARMONIC_CHANNELS) assert.match(run(f1, channel).d[0]?.text ?? "", /Higher timeframes split/, channel);
  // Confirmed too long ago, or with no confirmation time: nothing.
  const f2 = fixture(); split(f2, { state: "REVERSAL_CONFIRMED", reversal_confirmed_ms: close - 5 * H });
  assert.deepEqual(run(f2).why, ["confirmed_stale"]);
  const f3 = fixture(); split(f3, { state: "REVERSAL_CONFIRMED", reversal_confirmed_ms: null });
  assert.deepEqual(run(f3).why, ["confirmed_time_unknown"]);
  // Not split: one chart unread, both the same way, three charts, or with not false: out, confirmed or not.
  for (const trend of [{ charts: { "4H": "up", daily: null }, bias: "mixed", with: false }, { charts: { "4H": "down", daily: "down" }, bias: "mixed", with: false },
    { charts: { "1H": "up", "4H": "down", daily: "down" }, bias: "mixed", with: false }, { charts: { "4H": "up", daily: "down" }, bias: "mixed", with: null },
    { charts: { "4H": "up", daily: "down" }, bias: "mixed", with: true }]) {
    const f = fixture(); split(f, { state: "REVERSAL_CONFIRMED", reversal_confirmed_ms: close, trend });
    assert.deepEqual(run(f).why, ["not_with_trend"], JSON.stringify(trend));
  }
});

test("HA15 the read-only check: does harmonics() parse, its charts and patterns, what the pass would draft and skip (and why); nothing drafted, written or posted", () => {
  // today's v1 answer (before PR-H4): parses, and every posted-state pattern with levels skips as trend_missing
  const v1 = fixture(); for (const p of v1.patterns) delete p.trend;
  const c = harmonicCheck(v1, { now: NOW });
  assert.deepEqual([c.parses, c.version, c.mode, c.at_close, c.patterns], [true, "cryptophys.public-harmonics.v1", "on", "2025-12-03T14:00:00.000Z", 4]);
  assert.deepEqual(c.charts["1m"], { status: "unread", reason: "stale", closed: "2025-12-03T13:50:00.000Z" });
  assert.deepEqual(c.patterns_by_chart_and_state, { "15m": { REVERSAL_CONFIRMED: 1 }, H1: { D_IN_PRZ: 1 }, "5m": { D_IN_PRZ: 1 }, H4: { PRZ_PROJECTED: 1 } });
  assert.deepEqual(c.unreadable_patterns, []);
  assert.deepEqual(c.would_draft, []);
  // the 5m pattern is read and counted, but the pass no longer looks at 5m (retired 2026-12-04): no skip for it
  assert.deepEqual(c.would_skip, { trend_missing: 2 });
  assert.deepEqual(c.would_skip_patterns, [{ pattern: `15m ${CY}`, reason: "trend_missing" }, { pattern: `H1 ${G}`, reason: "trend_missing" }]);
  // with PR-H4's trend: those two would be drafted
  assert.deepEqual(harmonicCheck(fixture(), { now: NOW }).would_draft, [`15m ${CY}`, `H1 ${G}`]);
  // a pattern of another shape is listed, the rest still checked
  const odd = fixture(); raw(odd, G).rating = 1;
  assert.deepEqual(harmonicCheck(odd, { now: NOW }).unreadable_patterns, [{ id: G, reason: "unknown_field" }]);
  // an answer that does not parse says why
  for (const [res, reason] of [[null, "no_answer"], [{ ...fixture(), mode: "record" }, "mode_record"], [{ ...fixture(), extra: 1 }, "unknown_field"], [{ ...fixture(), patterns: [] }, "empty"]]) {
    const x = harmonicCheck(res, { now: NOW });
    assert.deepEqual([x.parses, x.reason, x.would_draft], [false, reason, undefined]);
  }
  // the route: approver or service token, read only
  const src = readFileSync(new URL("../src/app.mjs", import.meta.url), "utf8");
  const route = src.slice(src.indexOf('route === "GET /api/studio/harmonic-check"'), src.indexOf('route === "GET /api/studio/harmonic-card"'));
  assert.match(route, /if \(role === "editor"\) return approverOnly\(role\);/);
  assert.match(route, /harmonics\(\{\}\)/);
  assert.doesNotMatch(route, /desk\(|\.add\(|attachImage|publish|saveStudioSetting|sinceCloseMs/, "no desk, no write, no post; it never moves the pass's stored close");
  assert.match(src, /"\/api\/studio\/harmonic-check"/);
});

test("HA-MR the run's market read (material plan M3): analysis() only when a draft is due; the PRZ's zone line only when xauusd sends the read", async () => {
  const f = fixture(), g = readHarmonics(structuredClone(f)).patterns.find((p) => p.id === G);
  const market = { price: 2630, structure: {}, structure_map: { zones_by_chart: { H1: [{ chart: "H1", type: "Order Block", side: "demand", low: g.prz.low, high: g.prz.high, where: "below", sd_confirmed: true }] } } };
  const run = async (analysis) => {
    let reads = 0;
    const { sql, env } = deskEnv({ harmonics: async () => fixture(), analysis: async () => { reads += 1; return analysis; } });
    saveChannelSettings(sql, { channel: "telegram", settings: { kinds: ["harmonic"], harmonic_charts: ["H1"] }, actor: "approver@x" }, { now: NOW });
    const r = await draftHarmonics(env, { now: NOW });
    return { reads, r, text: r.added?.length ? getDraft(sql, `harmonic:H1:${G}:telegram`).text : null };
  };
  const plain = await run({ price: 2630, structure: {}, structure_map: { zones_by_chart: { H1: [{ ...market.structure_map.zones_by_chart.H1[0], sd_confirmed: undefined }] } } });
  assert.equal(plain.reads, 1, "a draft due: one read");
  assert.doesNotMatch(plain.text, /The PRZ overlaps/, "today's zones: the alert as before");
  const withRead = await run(market);
  assert.match(withRead.text, /\nThe PRZ overlaps an H1 demand order block \(S&D-confirmed\)\.\n/);
  assert.equal(withRead.text.replace(/\nThe PRZ overlaps[^\n]+/, ""), plain.text);
  const failing = await (async () => { const { sql, env } = deskEnv({ harmonics: async () => fixture(), analysis: async () => { throw new Error("down"); } }); saveChannelSettings(sql, { channel: "telegram", settings: { kinds: ["harmonic"], harmonic_charts: ["H1"] }, actor: "approver@x" }, { now: NOW }); return draftHarmonics(env, { now: NOW }); })();
  assert.deepEqual(failing.added, withRead.r.added, "a failed read drafts the same alerts, without the line");
});
