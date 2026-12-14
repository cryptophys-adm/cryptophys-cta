// The market read in the posts (material plan M1–M3, owner 2026-12-11 through the orchestrator: "cta content juga
// mengikuti sesuai update perubahan desain dan arsitektur sekarang"; "yang diubah di cta itu materi postingnya bukan
// visualnya"; "Setujui semua, sekaligus saat data siap"). Each kind with and without xauusd's R1–R6 fields: without them
// a post reads byte for byte as before; with them, the read lines, never a validator, score, entry or internal name.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chartMapText, patternText, invalidatedText, patternRecapText, SM_STEPS } from "../src/analysis-drafts.mjs";
import { dailyRecapText, dailyDrafts } from "../src/drafts.mjs";
import { readHarmonics, harmonicText, harmonicInvalidatedText } from "../src/harmonic-drafts.mjs";
import { carouselSlides, carouselCaption } from "../src/agent/carousel.mjs";
import { checkContentDraft } from "../src/guardian.mjs";
import { TEXT_LIMITS } from "../src/channels.mjs";
import {
  rangeRead, rangeLine, structureDirs, zoneVolume, zoneWhy, zoneScore, rankAhead, liquidityPools, orbText, amdText, sessionLine,
  closeRead, hasRead, patternContext, recapRead, przZoneLine, przPoolLine, zoneTitle, zoneAt
} from "../src/market-read.mjs";

const CLOSE = "2026-12-04T17:00:00.000Z";
const NOW = Date.parse("2026-12-04T17:09:00Z");
const H1 = { charts: ["H1"], closed: CLOSE };
const CHANNELS = ["threads", "telegram", "instagram", "x", "youtube", "tiktok"];
const guard = (text) => checkContentDraft({ text, chart: false, decisionTimes: [], allowLevels: true, now: NOW });
// What a post never says (AGENTS rule 3; material plan: no validator pass/fail, veto, guard, witness, boost, score, entry,
// target, and no internal system name).
const NEVER = /\b(validator|veto|witness|boost|hard[_ ]block|score|entry|entries|target|nexus|omega|algo ?labs|sell area|buy area)\b/i;
const z = (o) => ({ chart: "H1", type: "Order Block", strength: "medium", freshness: "fresh", validators: [], ...o });
const BASE_ZONES = [
  z({ name: "H1 Supply Order Block", side: "supply", low: 3786.78, high: 3796.19, strength: "strong", pd: "premium", where: "above", validators: ["1H EQH", "1H swing high", "daily Camarilla H4"] }),
  z({ name: "H1 Supply Fair Value Gap", type: "Fair Value Gap", side: "supply", low: 3805, high: 3809.5, strength: "weak", pd: "premium", where: "above" }),
  z({ name: "H1 Supply Order Block", side: "supply", low: 3905, high: 3909.5, strength: "weak", pd: "premium", where: "above" }),
  z({ name: "H1 Demand Breaker", type: "Breaker", side: "demand", low: 3735.96, high: 3745.37, pd: "discount", where: "below", validators: ["1H EQL"] }),
  z({ name: "H1 Supply Order Block", side: "supply", low: 3748.2, high: 3752.9, pd: "discount", where: "passed", passed: { dir: "up", bars_ago: 4 }, validators: ["round number"] })
];
const TODAY = {
  at: "2026-12-04T17:09:00Z", price: 3764.19, atr_h1: 12, closed: { H1: CLOSE, H4: "2026-12-04T12:00:00.000Z", D1: "2026-12-03T22:00:00.000Z" },
  zones: [], zones_by_chart: { H1: [], H4: [], D1: [] },
  structure: { H1: { trend: "down", label: "LH/LL", event: { kind: "CHoCH", dir: "up", tier: "internal", bars_ago: 3 } }, D1: { trend: "up" } },
  structure_map: {
    zones_by_chart: { H1: BASE_ZONES, H4: [], D1: [] },
    range: { H1: { pd_of_price: "equilibrium", high: 3810, low: 3720, eq: 3765 } },
    levels_to_watch: [{ name: "1H swing high", price: 3801.1, side: "above" }, { name: "previous day low", price: 3712.4, side: "below" }, { name: "daily pivot S1", price: 3725.5, side: "below" }]
  }
};
// The same analysis with R1–R6
const withRead = () => {
  const a = structuredClone(TODAY);
  const zs = a.structure_map.zones_by_chart.H1;
  zs[0].volume = { pattern: "resistance_confluence", formation_buy_pct: 0.36, retest_buy_pct: 0.41, retest_holds: true, retest_touches: 2, rel_vol_ratio: 1.6, source: "mt5" };
  zs[2].sd_confirmed = true;
  zs[3].sd_confirmed = true; zs[3].sd_sources = ["rally-base-rally", "drop-base-rally"];
  a.structure_map.range.H1 = { ...a.structure_map.range.H1, pd_pct: 49, location: "equilibrium" };
  a.structure_map.liquidity = { pools: [{ kind: "PDL", side: "below", status: "reclaimed", touches: 1, price: 3712.4 }, { kind: "PDH", side: "above", status: "intact", price: 3805.6 }] };
  a.structure.H1 = { ...a.structure.H1, swing_dir: "down", internal_dir: "up" };
  a.session = { orb: { london: { status: "ok", width_class: "balanced", breakout: { way: "up", held: true, bars_ago: 5 } }, new_york: { status: "ok", width_class: "compression" } } };
  a.amd = { state: "MANIPULATION", direction: "down", since_ms: 1 };
  return a;
};

test("MR1 the readers: nothing without the fields, nothing from a field they cannot read", () => {
  assert.equal(hasRead(TODAY), false, "today's analysis carries none of R1–R6");
  assert.equal(hasRead(withRead()), true);
  for (const f of [rangeRead(TODAY, "H1"), rangeLine(TODAY, "H1"), structureDirs(TODAY.structure.H1), zoneVolume(BASE_ZONES[0]), zoneWhy(BASE_ZONES[0]), sessionLine(TODAY), closeRead(TODAY), amdText(TODAY), patternContext("H1", TODAY, 3790), recapRead(TODAY), przZoneLine("H1", TODAY, 3786, 3790)]) assert.equal(f, null);
  assert.deepEqual(liquidityPools(TODAY), []);
  // unreadable values are left out
  assert.equal(rangeRead({ structure_map: { range: { H1: { pd_pct: 140 } } } }, "H1"), null);
  assert.equal(zoneVolume({ volume: { pattern: "x", source: "no_volume" } }), null);
  assert.equal(zoneVolume({ volume: { pattern: "nope" } }), null);
  assert.deepEqual(liquidityPools({ structure_map: { liquidity: { pools: [{ kind: "XYZ", status: "intact", price: 1 }, { kind: "PDH", status: "gone", price: 1 }, { kind: "PDL", status: "swept", price: -1 }] } } }), []);
  for (const state of ["INSUFFICIENT_DATA", "NONE", "EXPIRED", "manipulation", "x"]) assert.equal(amdText({ amd: { state } }), null, state);
  // only status "ok" is a reading (xauusd #971; orchestrator 2026-12-11: any other status is no reading, never guessed)
  for (const status of ["range_incomplete", "session_clock_mismatch", "range_event", "not_formed", "window_over", "market_paused", "unknown", undefined]) {
    assert.equal(orbText("london", { status, width_class: "balanced", breakout: { way: "up", held: true, invalidated: false, bars_ago: 1 } }), null, String(status));
  }
  assert.equal(zoneVolume({ volume: { pattern: "support_confluence", formation_buy_pct: 64, source: "mt5" } })?.formation_buy_pct, null, "a share is 0–1");
  assert.equal(structureDirs({ swing_dir: "sideways-ish" }), null);
});

test("MR2 the readers' words: range, structure, the zone's reason, pools, session, AMD", () => {
  const a = withRead();
  assert.deepEqual(rangeRead(a, "H1"), { pct: 49, location: "equilibrium", edge: null });
  assert.equal(rangeLine(a, "H1"), "Range: at equilibrium (49% of the range)");
  assert.equal(rangeLine({ structure_map: { range: { H4: { pd_pct: 31.6 } } } }, "H4"), "Range: discount half (32% of the range)", "location from the percent when xauusd gives none");
  // xauusd #971 clamps a price beyond the range to 0 or 100
  assert.equal(rangeLine({ structure_map: { range: { H1: { pd_pct: 100, location: "premium" } } } }, "H1"), "Range: at or above the range high");
  assert.equal(rangeLine({ structure_map: { range: { H1: { pd_pct: 0, location: "discount" } } } }, "H1"), "Range: at or below the range low");
  assert.equal(patternContext("H1", { structure: { H1: { swing_dir: "up" } }, structure_map: { range: { H1: { pd_pct: 100, location: "premium" } } } }), "Context: price at or above the H1 range high.");
  assert.deepEqual(structureDirs(a.structure.H1), { swing: "down", internal: "up" });
  const [ob, , , br] = a.structure_map.zones_by_chart.H1;
  assert.equal(zoneWhy(ob), "volume: resistance confluence, retest held (2 touches)");
  assert.equal(zoneWhy(ob, { detail: true }), "volume: resistance confluence, retest held (2 touches), buyers 36% of the volume at formation, 41% on the retest");
  assert.equal(zoneWhy(br), "S&D-confirmed (2 sources)");
  assert.equal(zoneWhy({ sd_confirmed: true }, { named: "H1 S&D-confirmed demand" }), null, "not said twice");
  assert.equal(zoneWhy({ volume: { pattern: "bullish_divergence", retest_holds: false, retest_touches: 1 } }), "volume: bullish divergence, retest did not hold");
  assert.equal(zoneScore(ob, "supply"), 3);
  assert.equal(zoneScore(br, "demand"), 2);
  assert.equal(zoneTitle({ chart: "H4", type: "Supply/Demand", side: "demand" }), "H4 S&D-confirmed demand");
  assert.equal(zoneTitle({ chart: "H1", type: "Breaker", side: "demand" }), "H1 demand breaker");
  assert.equal(orbText("london", { status: "ok", width_class: "compression", breakout: { way: "down", invalidated: true } }), "London range tight (compression), broke down, then failed");
  assert.equal(orbText("new_york", { status: "ok", width_class: "rotation" }), "New York range wide (rotation), no breakout yet");
  assert.equal(sessionLine(a), "Session: London range balanced, broke up and held; New York range tight (compression), no breakout yet. AMD cycle: manipulation (a sweep, no structure shift yet).");
  assert.equal(closeRead(a), "H1 swing down, at equilibrium (49% of the range). London range balanced, broke up and held; New York range tight (compression), no breakout yet. AMD cycle: manipulation (a sweep, no structure shift yet).");
});

test("MR3 the zones once R1 is on the chart: the far ones dropped (H1 3 × atr_h1, H4 10 ×, D1 the nearest a side), the rest ranked, nearest first", () => {
  const p = 3764.19, atr = 12;
  const above = [{ low: 3790, high: 3795 }, { low: 3780, high: 3784 }, { low: 3797, high: 3799, sd_confirmed: true }, { low: 3880, high: 3890, sd_confirmed: true }];
  assert.deepEqual(rankAhead(above, { chart: "H1", where: "above", price: p, atr }).map((x) => x.low), [3780, 3797], "3880 is past 36; the S&D-confirmed one ranks first, then the nearest, shown nearest first");
  assert.deepEqual(rankAhead(above, { chart: "H4", where: "above", price: p, atr }).map((x) => x.low), [3797, 3880], "within 120 on H4: both S&D-confirmed rank first");
  assert.deepEqual(rankAhead(above, { chart: "D1", where: "above", price: p, atr }).map((x) => x.low), [3780]);
  assert.equal(rankAhead(above, { chart: "H1", where: "above", price: p, atr, ranked: false }), above, "without R1 on the chart: as given");
});

test("MR4 key-level map: without the fields, every channel's text is today's; unreadable fields change nothing", () => {
  const junk = structuredClone(TODAY);
  junk.structure_map.range.H1.pd_pct = "n/a";
  junk.structure_map.liquidity = { pools: [{ kind: "nope" }] };
  junk.session = { orb: {} };
  junk.amd = { state: "INSUFFICIENT_DATA" };
  junk.session = { orb: { london: { status: "not_formed", width_class: "balanced" } } };
  junk.structure.H1.swing_dir = 7;
  for (const channel of CHANNELS) assert.equal(chartMapText(junk, H1, { channel }), chartMapText(TODAY, H1, { channel }), channel);
  const t = chartMapText(TODAY, H1, { channel: "telegram" });
  assert.doesNotMatch(t, /Range:|Session:|AMD|volume:|S&D-confirmed|intact|reclaimed/);
  assert.match(t, /Structure: down · last CHoCH up \(internal, 3 bars ago\)/);
  assert.match(t, /3905\.00–3909\.50/, "without R1 the far zone stays, as today");
  assert.equal(SM_STEPS.length, 12);
});

test("MR5 key-level map with the read: structure swing and internal, the range, each zone's reason, the session and AMD, the pools' status; within every channel's limit; the guardian passes", () => {
  const a = withRead();
  const t = chartMapText(a, H1, { channel: "telegram" });
  assert.match(t, /H1:\nStructure: swing down, internal up · last CHoCH up \(internal, 3 bars ago\)\nRange: at equilibrium \(49% of the range\)\nArea to watch, ahead \(above price\):\n/);
  assert.match(t, /• 3786\.78–3796\.19 \(strong, premium: H1 Supply Order Block · volume: resistance confluence, retest held \(2 touches\), buyers 36% of the volume at formation, 41% on the retest · 1H EQH\)/, "the reason, then one member name");
  assert.match(t, /• 3735\.96–3745\.37 \(medium, discount: H1 Demand Breaker · S&D-confirmed \(2 sources\) · 1H EQL\)/);
  assert.doesNotMatch(t, /3805\.00–3809\.50|3905\.00–3909\.50/, "the far zones dropped once R1 is on the chart");
  assert.match(t, /\n\nSession: London range balanced, broke up and held; New York range tight \(compression\), no breakout yet\. AMD cycle: manipulation \(a sweep, no structure shift yet\)\.\n\nLiquidity to watch/);
  assert.match(t, /Previous day high 3805\.60 \(above price, intact\)/);
  assert.match(t, /Previous day low 3712\.40 \(below price, swept, then reclaimed\)/);
  const th = chartMapText(a, H1, { channel: "threads" });
  assert.ok(th.length <= TEXT_LIMITS.threads, th);
  assert.match(th, /Range: at equilibrium \(49% of the range\)\n• 3786\.78–3796\.19 \(strong, premium: H1 Supply Order Block · volume: resistance confluence, retest held \(2 touches\)\)/, "Threads keeps the range and the reasons");
  for (const channel of CHANNELS) {
    const x = chartMapText(a, H1, { channel });
    assert.ok(x, channel);
    assert.equal(guard(x).pass, true, `${channel}: ${JSON.stringify(guard(x).failures)}`);
    assert.doesNotMatch(x, NEVER, channel);
  }
});

test("MR6 the carousel caption is the map's text: the read when xauusd sends it, today's caption without", () => {
  const a = withRead(), d1 = "2026-12-03T22:00:00.000Z";
  for (const x of [a, TODAY]) {
    x.structure_map.zones_by_chart.D1 = [z({ chart: "D1", name: "D1 Demand Order Block", side: "demand", low: 3600, high: 3620, where: "below" })];
  }
  const mapOf = (x) => chartMapText(x, { charts: ["D1", "H4", "H1"], closed: d1 }, { channel: "telegram" });
  const cap = (x) => carouselCaption(carouselSlides(x, d1), d1, { channel: "telegram", mapText: mapOf(x) });
  assert.doesNotMatch(cap(TODAY), /Range:|volume:/);
  assert.match(cap(a), /volume: resistance confluence|Range: /);
  assert.doesNotMatch(cap(a), NEVER);
});

test("MR7 daily recap: the read at the close after the most frequent read; none without the fields; the first line given up when too long", () => {
  const s = { bars: 96, buy: 30, sell: 20, wait: 46, main_bias: "NEUTRAL", sessions: {}, confirmed_patterns: [], directional_hits: 0, directional_misses: 0, decision_times: [] };
  const dayIso = "2026-12-04T22:00:00.000Z";
  const before = dailyRecapText(s, { channel: "threads", dayIso });
  assert.equal(dailyRecapText(s, { channel: "threads", dayIso, read: closeRead(TODAY) }), before, "no read: today's recap, byte for byte");
  const t = dailyRecapText(s, { channel: "telegram", dayIso, read: closeRead(withRead()) });
  const th = dailyRecapText(s, { channel: "threads", dayIso, read: closeRead(withRead()) });
  assert.ok(th.length <= TEXT_LIMITS.threads);
  if (th.length + closeRead(withRead()).length + 15 > TEXT_LIMITS.threads) assert.doesNotMatch(th, /At the close/, "too long for Threads: the read line goes before the counts");
  assert.match(t, /Most frequent read: [^\n]+\nAt the close: H1 swing down, at equilibrium \(49% of the range\)\. London range balanced, broke up and held; New York range tight \(compression\), no breakout yet\. AMD cycle: manipulation/);
  assert.equal(checkContentDraft({ text: t, chart: false, decisionTimes: [], delayHours: 0, now: Date.parse(dayIso) }).pass, true);
  assert.doesNotMatch(t, NEVER);
  assert.match(dailyRecapText(s, { channel: "x", dayIso, read: closeRead(withRead()) }), /^XAUUSD recap/, "X's short recap stays as it is");
  // dailyDrafts passes the read through
  const bar = (i) => ({ bar_close: new Date(Date.parse(dayIso) - (i + 1) * 900_000).toISOString(), bias: "NEUTRAL", stance: "WAIT", session: "london" });
  const made = dailyDrafts(Array.from({ length: 10 }, (_, i) => bar(i)), { now: Date.parse(dayIso) + 60_000, channels: ["threads"], windowDelayHours: 0, delayHours: 0, read: "D1 swing up." });
  assert.match(made.drafts[0]?.text ?? "", /At the close: D1 swing up\./);
});

const PAT = { chart: "H1", pattern: "rounding_top", name: "Rounding Top", status: "confirmed", direction: "down", upper: 3790, lower: 3750.01, projection: 3740 };
test("MR8 pattern breakout: the context line (range, the zone the projection ends in) only with the read; from a fast-pass reading's `read` too", () => {
  const plain = { at: TODAY.at, price: 3764.19, zones: [], patterns: [PAT] };
  const before = patternText(PAT, plain, { channel: "threads" });
  assert.equal(patternText(PAT, { ...plain, structure_map: TODAY.structure_map, structure: TODAY.structure }, { channel: "threads" }), before, "today's structure_map: no context line");
  const a = withRead();
  const fast = { ...plain, read: { price: a.price, structure: a.structure, structure_map: a.structure_map, session: a.session, amd: a.amd } };
  const t = patternText(PAT, fast, { channel: "threads" });
  assert.match(t, /Measured projection: 3740\.00 \(analysis, not a trade objective\)\.\nContext: price at the equilibrium of the H1 range \(49%\); the projection sits inside an H1 demand breaker\.\nPrice when read/);
  assert.equal(patternText(PAT, { ...plain, ...a, patterns: [PAT] }, { channel: "threads" }), t, "a full analysis() reads the same");
  assert.equal(patternContext("M15", a, null), "Context: price at the equilibrium of the H1 range (49%).", "an M15 pattern is read on H1");
  assert.equal(guard(t).pass, true);
  assert.doesNotMatch(t, NEVER);
});

test("MR9 pattern invalidated: the structure after the failure only with R6", () => {
  const e = { chart: "H1", name: "Rounding Top", direction: "down", side: "above", level: 3790, projection: 3740 };
  const plain = { at: TODAY.at, price: 3764.19, zones: [], patterns: [], structure: TODAY.structure };
  const before = invalidatedText(e, plain, { channel: "threads" });
  assert.doesNotMatch(before, /Structure after/);
  const t = invalidatedText(e, { ...plain, read: { structure: withRead().structure } }, { channel: "threads" });
  assert.equal(t.replace("\nStructure after the failure: H1 swing down, internal up · last CHoCH up (internal, 3 bars ago).", ""), before);
  assert.equal(guard(t).pass, true);
});

test("MR10 pattern recap: the read under the price, the zone the projection ends in; given up first when too long; nothing without the fields", () => {
  const closeIso = CLOSE;
  const args = (analysis) => ({ active: [PAT], invalidated: [], analysis, closeIso, title: ["H1"] });
  const plain = { at: TODAY.at, price: 3764.19, zones: [], patterns: [PAT] };
  const before = patternRecapText(args({ ...plain, structure_map: TODAY.structure_map }), { channel: "threads" });
  assert.equal(before, patternRecapText(args(plain), { channel: "threads" }));
  const a = withRead();
  const t = patternRecapText(args({ ...plain, read: a }), { channel: "telegram" });
  assert.doesNotMatch(patternRecapText(args({ ...plain, read: a }), { channel: "threads" }), /At the close:/, "too long for Threads: the read line goes first, the patterns stay");
  assert.match(t, /Price when read: 3764\.19\nAt the close: H1 at equilibrium \(49% of the range\) · swing down · London range balanced, broke up and held; New York range tight \(compression\), no breakout yet\n/);
  assert.match(t, /measured projection 3740\.00 · inside an H1 demand breaker/);
  assert.equal(guard(t).pass, true);
  assert.doesNotMatch(t, NEVER);
  const many = Array.from({ length: 6 }, (_, i) => ({ ...PAT, chart: ["D1", "H4", "H1", "M15", "H1", "M15"][i], name: `Pattern ${i}`, pattern: `p${i}` }));
  const x = patternRecapText({ ...args({ ...plain, read: a }), active: many }, { channel: "x" });
  if (x) assert.doesNotMatch(x, /At the close:/, "too long for X: the read goes first");
});

const { _note, ...HFIX } = JSON.parse(readFileSync(new URL("./fixtures/harmonics.json", import.meta.url), "utf8"));
test("MR11 harmonic alert: the PRZ's zone and the pool beyond it only with the read; given up first when too long; the follow-up's pool line", () => {
  const r = readHarmonics(structuredClone(HFIX));
  const g = r.patterns.find((p) => p.id === "hp-0a1b2c3d");
  const before = harmonicText(g, r, { channel: "telegram" });
  assert.equal(harmonicText(g, { ...r, market: TODAY }, { channel: "telegram" }), before, "no read: today's alert");
  const m = withRead();
  m.structure_map.zones_by_chart.H1 = [z({ name: "H1 Demand Order Block", side: "demand", low: g.prz.low - 1, high: g.prz.high + 1, where: "below", volume: { pattern: "support_confluence", retest_holds: true, retest_touches: 1, source: "mt5" } })];
  m.structure_map.liquidity.pools = [{ kind: "PDL", side: "below", status: "intact", price: Math.round((g.prz.low - 15) * 100) / 100 }];
  const t = harmonicText(g, { ...r, market: m }, { channel: "telegram" });
  assert.match(t, /PRZ \(potential reversal zone, information only\): [^\n]+\nThe PRZ overlaps an H1 demand order block \(volume: support confluence, retest held\)\.\nLiquidity below the PRZ: Previous day low [\d.]+ \(intact\)\.\n/);
  assert.equal(t.replace(/\nThe PRZ overlaps[^\n]+\nLiquidity below the PRZ:[^\n]+/, ""), before);
  assert.equal(checkContentDraft({ text: t, chart: true, allowLevels: true, now: HFIX.at_close_ms + 330_000 }).pass, true);
  assert.doesNotMatch(t, NEVER);
  const th = harmonicText(g, { ...r, market: m }, { channel: "threads" });
  if (th) assert.ok(th.length <= TEXT_LIMITS.threads);
  assert.equal(przZoneLine("H1", TODAY, g.prz.low, g.prz.high), null);
  assert.equal(przPoolLine(TODAY, { low: 1, high: 2 }), null);
  const inv = harmonicInvalidatedText(g, { ...r, market: m }, { channel: "telegram" });
  assert.match(inv, /no longer apply\.\nLiquidity below the PRZ: Previous day low/);
  assert.equal(harmonicInvalidatedText(g, r, { channel: "telegram" }), inv.replace(/\nLiquidity below the PRZ:[^\n]+/, ""));
});

test("MR12 zoneAt: the zone that holds a price or overlaps a span, the chart asked first", () => {
  const a = withRead();
  assert.equal(zoneAt(a, 3740)?.name, "H1 Demand Breaker");
  assert.equal(zoneAt(a, 3700), null);
  assert.equal(zoneAt(a, null, { low: 3796, high: 3800 })?.low, 3786.78);
});

const { off: AL_OFF, on: AL_ON } = JSON.parse(readFileSync(new URL("./fixtures/al-public-on.json", import.meta.url), "utf8"));
test("MR13 xauusd #971's own payload (fixture): off reads as today; on gives every read line, each channel within its limit, the guardian passes, nothing never-public", () => {
  const closed = AL_ON.closed?.H1 ?? "2026-12-11T10:00:00.000Z";
  const at = (a) => ({ ...a, closed: { ...(a.closed ?? {}), H1: closed } });
  assert.equal(hasRead(AL_OFF), false);
  assert.equal(hasRead(AL_ON), true);
  const t = chartMapText(at(AL_ON), { charts: ["H1"], closed }, { channel: "telegram" });
  assert.match(t, /Structure: swing up, internal down/);
  assert.match(t, /Range: at or above the range high/, "pd_pct 104.2 clamped to 100 by xauusd");
  assert.match(t, /H1 Demand Order Block · S&D-confirmed \(2 sources\) · volume: support confluence, retest held, buyers 81% of the volume at formation, 100% on the retest · 1H swing low\)/);
  assert.match(t, /\nSession: New York range tight \(compression\), no breakout yet\. AMD cycle: manipulation \(a sweep, no structure shift yet\)\.\n/, "London's window_over is no reading");
  assert.match(t, /Previous day high 3851\.82 \(above price, intact\)/);
  assert.match(t, /Equal lows 3744\.75 \(below price, swept, then reclaimed\)/);
  assert.match(t, /Previous week low 3690\.10 \(below price, swept\)/);
  assert.doesNotMatch(t, /London range/);
  for (const channel of CHANNELS) {
    const x = chartMapText(at(AL_ON), { charts: ["H1"], closed }, { channel });
    assert.ok(x && x.length <= (TEXT_LIMITS[channel] ?? 500), channel);
    assert.equal(guard(x).pass, true, `${channel}: ${JSON.stringify(guard(x).failures)}`);
    assert.doesNotMatch(x, NEVER, channel);
  }
  assert.equal(closeRead(AL_ON), "H1 swing up, at or above the range high. New York range tight (compression), no breakout yet. AMD cycle: manipulation (a sweep, no structure shift yet).");
});

test("MR14 live 2026-12-14 01:00 H1 map: on Threads the range line outlasts the zones' reasons; Telegram keeps both", () => {
  const live = JSON.parse(readFileSync(new URL("./fixtures/al-public-live-20261214.json", import.meta.url), "utf8"));
  const run = { charts: ["H1"], closed: live.closed };
  const th = chartMapText(live.analysis, run, { channel: "threads" });
  assert.match(th, /\nH1:\nRange: premium half \(57% of the range\)\n• 3755\.95–3761\.02 \(medium, premium: H1 Supply Fair Value Gap\)\n• 3776\.49–3831\.78 /);
  assert.doesNotMatch(th, /S&D-confirmed|volume:/, "the reasons go first");
  assert.ok(th.length <= TEXT_LIMITS.threads, `threads ${th.length}`);
  const tg = chartMapText(live.analysis, run, { channel: "telegram" });
  assert.match(tg, /Range: premium half \(57% of the range\)/);
  assert.match(tg, /S&D-confirmed/);
  // without the fields the last step is as before: no range line, no reasons
  const { structure_map: { range, ...sm }, ...rest } = live.analysis;
  assert.doesNotMatch(chartMapText({ ...rest, structure_map: { ...sm, range: {} } }, run, { channel: "threads" }) ?? "", /Range:/);
});
