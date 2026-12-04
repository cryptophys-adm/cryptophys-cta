// KEY_LEVEL_SET smc_ict (xauusd #864; orchestrator 2026-12-04: the owner wants only SMC/ICT supply and demand key levels
// in posts and charts once KEY_LEVEL_SET is "smc_ict"): each zone labelled by its basis and chart, the liquidity levels
// shown as levels to watch, and today's rendering, byte for byte, without the field.
import test from "node:test";
import assert from "node:assert/strict";
import { chartMapText, keyLevelsText, analysisDrafts, overlayOf, zoneBasis, mapLiquidity, liquidityLine, smcIct, shownLiquidity, smcConfluence, dueChartMaps, NO_CONFLUENCE_LINE, ZONE_SET_CONFLUENCE } from "../src/analysis-drafts.mjs";
import { overlayPrices, overlayExtraPrices, overlayLabels, overlaySvg } from "../src/card.mjs";
import { carouselSlides, carouselDraft } from "../src/agent/carousel.mjs";
import { videoScript } from "../src/video.mjs";
import { checkContentDraft } from "../src/guardian.mjs";
import { BRANDS } from "../src/brands.mjs";

const CLOSE = "2026-12-04T05:00:00.000Z";
const NOW = Date.parse("2026-12-04T05:09:00Z");
// Today's zones (no basis), and the same zones as xauusd's smc_ict set gives them.
const TODAY = {
  at: "2026-12-04T05:09:00Z", price: 3700.4, closed: { D1: "2026-12-03T22:00:00.000Z", H4: "2026-12-04T04:00:00.000Z", H1: CLOSE },
  zones: [{ role: "supply", low: 3720.2, high: 3724.8, strength: "strong", metrics: ["4H Camarilla H4"] }, { role: "demand", low: 3680.5, high: 3684, strength: "medium", metrics: ["daily pivot"] }],
  zones_by_chart: {
    H1: [{ role: "supply", low: 3712.1, high: 3715.6, strength: "strong", metrics: ["1H swing high"] }, { role: "demand", low: 3690, high: 3693.3, strength: "medium", metrics: ["1H swing low"] }],
    H4: [], D1: []
  },
  structure: { H4: { trend: "down", label: "BOS" } }
};
const SMC = {
  ...TODAY,
  key_level_set: "smc_ict",
  zones: [{ ...TODAY.zones[0], basis: "ob", tf: "4H", side: "supply" }, { ...TODAY.zones[1], basis: "sd_confirmed", tf: "1D", side: "demand" }],
  zones_by_chart: {
    H1: [{ ...TODAY.zones_by_chart.H1[0], basis: "fvg", tf: "1H", side: "supply" }, { ...TODAY.zones_by_chart.H1[1], basis: "breaker", tf: "1H", side: "demand" }],
    H4: [], D1: []
  },
  liquidity_targets: [
    { kind: "PWH", low: 3790, high: 3790, tf: "1W", side: "above" },
    { kind: "PDH", low: 3731.25, high: 3731.25, tf: "1D", side: "above" },
    { kind: "EQL", low: 3671.4, high: 3672.9, tf: "1H", side: "below" },
    { kind: "PDL", low: 3650, high: 3650, tf: "1D", side: "below" }
  ]
};
// The drafts' own guardian call (src/analysis-drafts.mjs draft()); the carousel's, with the chart (its credit on the slides).
const guard = (text) => checkContentDraft({ text, chart: false, decisionTimes: [], allowLevels: true, now: NOW });
const guardChart = ({ text }) => checkContentDraft({ text, chart: true, decisionTimes: [], allowLevels: true, now: NOW });
const MAP = { charts: ["H1"], closed: CLOSE };

test("KLS1 without key_level_set every map, overlay and slide is today's, byte for byte, even if a zone carried a basis", () => {
  // the basis fields alone (no key_level_set) change nothing
  const stray = { ...TODAY, zones_by_chart: SMC.zones_by_chart, zones: SMC.zones, liquidity_targets: SMC.liquidity_targets };
  assert.equal(smcIct(stray), false);
  for (const channel of ["threads", "telegram", "instagram", "x"]) {
    assert.equal(chartMapText(stray, MAP, { channel }), chartMapText(TODAY, MAP, { channel }), channel);
    assert.equal(keyLevelsText(stray, { channel }), keyLevelsText(TODAY, { channel }), channel);
  }
  assert.match(chartMapText(TODAY, MAP, { channel: "telegram" }), /• Supply \(sell area\) 3712\.10–3715\.60 \(strong: 1H swing high\)/);
  assert.doesNotMatch(chartMapText(TODAY, MAP, { channel: "telegram" }), /Liquidity/);
  assert.deepEqual(mapLiquidity(stray), []);
  assert.equal("liquidity" in overlayOf(stray, { maxZones: 3, liquidity: shownLiquidity(stray, "", 2) }), false);
  assert.deepEqual(carouselSlides({ ...stray, closed: { D1: CLOSE, H4: CLOSE, H1: CLOSE }, zones_by_chart: { ...stray.zones_by_chart, D1: stray.zones_by_chart.H1 } }, CLOSE),
    carouselSlides({ ...TODAY, closed: { D1: CLOSE, H4: CLOSE, H1: CLOSE }, zones_by_chart: { ...TODAY.zones_by_chart, D1: TODAY.zones_by_chart.H1 } }, CLOSE));
});

test("KLS2 smc_ict: each zone says its chart and basis in place of the metric names, and the nearest liquidity above and below follows as levels to watch", () => {
  assert.deepEqual([zoneBasis(SMC.zones[0]), zoneBasis(SMC.zones[1]), zoneBasis(SMC.zones_by_chart.H1[0]), zoneBasis(SMC.zones_by_chart.H1[1])],
    ["H4 Order Block", "D1 Demand (confirmed)", "H1 Fair Value Gap", "H1 Demand Breaker"]);
  assert.equal(zoneBasis({ role: "supply", basis: "sd_confirmed", tf: "15m" }), "15m Supply (confirmed)", "the side from the role when xauusd gives none");
  assert.equal(zoneBasis({ role: "supply", basis: "ob", tf: null }), "Order Block", "no chart: the basis alone");
  assert.equal(zoneBasis({ role: "supply", basis: "camarilla", tf: "4H" }), null, "a basis xauusd does not name: none");
  const text = chartMapText(SMC, MAP, { channel: "telegram" });
  assert.match(text, /^Area to watch: supply\n• 3712\.10–3715\.60 \(strong: H1 Fair Value Gap\)$/m);
  assert.match(text, /^Area to watch: demand\n• 3690\.00–3693\.30 \(medium: H1 Demand Breaker\)$/m);
  assert.doesNotMatch(text, /swing high|swing low/, "the metric names give way to the basis");
  // the liquidity: two a side on a single chart, nearest first, above then below; the week's high is the further one
  assert.match(text, /\nLiquidity to watch \(levels, not trade objectives\):\n• Previous week high 3790\.00 \(above price\)\n• Previous day high 3731\.25 \(above price\)\n• Equal lows 3671\.40–3672\.90 \(below price\)\n• Previous day low 3650\.00 \(below price\)\n/);
  assert.ok(text.indexOf("Liquidity to watch") > text.indexOf("Demand (buy area)"), "after the zones");
  assert.equal(guard(text).pass, true, JSON.stringify(guard(text).failures));
  // rule 3: no entry, stop, take profit, target, BUY/SELL, lot or rating
  assert.doesNotMatch(text, /\b(entry|stop|take profit|target|tp|sl|lots?|rating|buy now|sell now)\b/i);
  // merged charts: one a side
  const merged = chartMapText({ ...SMC, zones_by_chart: { ...SMC.zones_by_chart, H4: SMC.zones.slice(0, 1) } }, { charts: ["H4", "H1"], closed: CLOSE }, { channel: "telegram" });
  assert.deepEqual(merged.match(/^• (Previous|Equal).*$/gm), ["• Previous day high 3731.25 (above price)", "• Equal lows 3671.40–3672.90 (below price)"]);
  // the daily map (before KM1) too
  const daily = keyLevelsText(SMC, { channel: "telegram" });
  assert.match(daily, /• 3720\.20–3724\.80 \(strong: H4 Order Block\)/);
  assert.match(daily, /• 3680\.50–3684\.00 \(medium: D1 Demand \(confirmed\)\)/);
  assert.match(daily, /Liquidity to watch/);
  assert.equal(guard(daily).pass, true);
});

test("KLS3 the liquidity read fail closed: an unknown kind or side, a missing or inverted price, or none at all is left out", () => {
  const bad = { ...SMC, liquidity_targets: [{ kind: "VWAP", low: 3720, high: 3720, side: "above" }, { kind: "PDH", low: 3720, high: 3720, side: "up" }, { kind: "PDL", low: null, high: 3680, side: "below" },
    { kind: "EQH", low: 3730, high: 3725, side: "above" }, { kind: "PWL", low: 0, high: 0, side: "below" }, null, "PDH", { kind: "EQH", low: 3741, high: 3742.5, side: "above" }] };
  assert.deepEqual(mapLiquidity(bad, { perSide: 2 }).map((l) => l.kind), ["EQH"]);
  assert.deepEqual(mapLiquidity({ ...SMC, liquidity_targets: "x" }), []);
  assert.deepEqual(mapLiquidity({ ...SMC, liquidity_targets: undefined }), []);
  assert.doesNotMatch(chartMapText({ ...SMC, liquidity_targets: [] }, MAP, { channel: "telegram" }), /Liquidity/, "no block without a level");
  assert.equal(liquidityLine({ kind: "PWL", low: 3600, high: 3600, side: "below" }), "• Previous week low 3600.00 (below price)");
});

test("KLS4 the card: the map's liquidity as short dashed lines labelled with their code, the same levels the text kept (a channel short of room drops them from both)", () => {
  const [tg] = analysisDrafts(SMC, { now: NOW, channels: ["telegram"] }).filter((d) => d.kind === "key_levels");
  assert.deepEqual(tg.overlay.liquidity, [{ kind: "PWH", low: 3790, high: 3790, side: "above" }, { kind: "PDH", low: 3731.25, high: 3731.25, side: "above" },
    { kind: "EQL", low: 3671.4, high: 3672.9, side: "below" }, { kind: "PDL", low: 3650, high: 3650, side: "below" }]);
  assert.equal(tg.guardian.pass, true);
  const labels = overlayLabels(tg.overlay);
  assert.ok(["PWH", "PDH", "EQL", "PDL"].every((k) => labels.includes(k)), labels.join(" | "));
  assert.equal(tg.overlay.structure, true, "a structure map's card");
  // the levels are placed on the chart's scale without widening it (a far one reads "↑ PWH" at the edge)
  assert.ok(overlayExtraPrices(tg.overlay).includes(3790) && overlayExtraPrices(tg.overlay).includes(3672.9));
  assert.ok(!overlayPrices(tg.overlay).includes(3790));
  const g = checkContentDraft({ text: `Education. Not financial advice. Chart by TradingView.\n${labels.join("\n")}`, chart: true, allowLevels: true });
  assert.ok(g.pass, JSON.stringify(g.failures));
  // the SVG: a short dashed line at each level's pixel, labelled with its code
  const prices = overlayPrices(tg.overlay), extra = overlayExtraPrices(tg.overlay);
  const from = 3660, to = 3760, h = 670, py = (p) => ((to - p) / (to - from)) * h;
  const geo = { pane: { x: 1, y: 1, w: 1000, h }, xLast: 700, ys: prices.map(py), yx: extra.map(py), range: { from, to } };
  const svg = overlaySvg(tg.overlay, geo, { frame: { x: 0, y: 0 } });
  const y = (p) => (1 + py(p)).toFixed(1);
  assert.ok(svg.includes(`y1="${y(3731.25)}"`) && svg.includes(`y1="${y((3671.4 + 3672.9) / 2)}"`), "each level on the scale at its own pixel");
  assert.match(svg, /stroke-dasharray="5 3"/);
  // off the scale: no line, the code at the edge with its direction
  assert.match(svg, />↑ PWH<\/text>/);
  assert.match(svg, />↓ PDL<\/text>/);
  assert.ok(!svg.includes(`y1="${y(3790)}"`));
  // Threads (500 characters): whatever liquidity the text drops, the card does not draw
  const [th] = analysisDrafts(SMC, { now: NOW, channels: ["threads"] }).filter((d) => d.kind === "key_levels");
  const kept = (th.text.match(/^• (Previous|Equal)[^\n]*/gm) ?? []);
  assert.equal((th.overlay.liquidity ?? []).length, kept.length);
  for (const l of th.overlay.liquidity ?? []) assert.ok(th.text.includes(liquidityLine(l)));
  // never on a pattern card
  assert.equal("liquidity" in overlayOf(SMC, { pattern: { name: "Wedge", chart: "H1", status: "confirmed", upper: 3710, lower: 3690 }, liquidity: mapLiquidity(SMC) }), false);
});

test("KLS5 the carousel and the reel: the zones say their basis; the reel does not show the liquidity heading as a line", () => {
  const A = { ...SMC, closed: { D1: CLOSE, H4: CLOSE, H1: CLOSE }, zones_by_chart: { D1: [SMC.zones[0], SMC.zones[1]], H4: [], H1: SMC.zones_by_chart.H1 } };
  const slides = carouselSlides(A, CLOSE);
  const d1 = slides.find((s) => s.title === "D1: supply and demand");
  assert.deepEqual(d1.body, ["Supply (sell area) 3720.20–3724.80 (H4 Order Block)", "Demand (buy area) 3680.50–3684.00 (D1 Demand (confirmed))"]);
  const d = carouselDraft(A, CLOSE, "threads", { mapText: chartMapText(A, { charts: ["D1", "H1"], closed: CLOSE }, { channel: "threads" }), check: guardChart });
  assert.ok(d && d.guardian.pass, JSON.stringify(d?.guardian?.failures));
  const text = chartMapText(SMC, MAP, { channel: "instagram" });
  const script = videoScript({ kind: "key_levels", text }, BRANDS.cryptophys ?? Object.values(BRANDS)[0]);
  assert.ok(!script.lines.some((l) => /^Liquidity to watch/i.test(l.trim())), script.lines.join(" | "));
});

// The SMC/ICT confluence filter under KEY_LEVEL_SET "record" (owner 2026-12-04, through the orchestrator: "cta post juga
// pakai filter supply/demmand yang bertemu smc/ict"): zone_set "smc_ict_confluence", zones with their basis.
const CONF = { ...SMC, key_level_set: undefined, zone_set: ZONE_SET_CONFLUENCE };
delete CONF.key_level_set;
const CONF_NO_LIQ = { ...CONF }; delete CONF_NO_LIQ.liquidity_targets;

test("KLS6 confluence feed: the zones are worded by their basis as under smc_ict; liquidity only when xauusd gives it", () => {
  assert.equal(ZONE_SET_CONFLUENCE, "smc_ict_confluence");
  assert.deepEqual([smcConfluence(CONF), smcIct(CONF), smcConfluence(SMC), smcConfluence(TODAY)], [true, true, false, false]);
  for (const channel of ["threads", "telegram", "instagram", "x"]) {
    // the same words as smc_ict, liquidity included, when the confluence feed carries liquidity_targets
    assert.equal(chartMapText(CONF, MAP, { channel }), chartMapText(SMC, MAP, { channel }), channel);
    assert.equal(keyLevelsText(CONF, { channel }), keyLevelsText(SMC, { channel }), channel);
  }
  const tg = chartMapText(CONF_NO_LIQ, MAP, { channel: "telegram" });
  assert.match(tg, /• 3712\.10–3715\.60 \(strong: H1 Fair Value Gap\)/);
  assert.match(tg, /• 3690\.00–3693\.30 \(medium: H1 Demand Breaker\)/);
  assert.doesNotMatch(tg, /Liquidity|swing/);
  assert.deepEqual(mapLiquidity(CONF_NO_LIQ, { perSide: 2 }), []);
  assert.equal("liquidity" in overlayOf(CONF_NO_LIQ, { maxZones: 3, liquidity: shownLiquidity(CONF_NO_LIQ, tg, 2) }), false);
  for (const channel of ["threads", "telegram", "instagram", "x"]) {
    const t = chartMapText(CONF_NO_LIQ, MAP, { channel });
    assert.equal(guard(t).pass, true, `${channel}: ${JSON.stringify(guard(t).failures)}`);
  }
});

test("KLS7 smc_ict feed and legacy feed are unchanged by the confluence path", () => {
  for (const channel of ["threads", "telegram", "instagram", "x"]) {
    assert.match(chartMapText(SMC, MAP, { channel: "telegram" }), /Liquidity to watch/);
    assert.doesNotMatch(chartMapText(SMC, MAP, { channel }) ?? "", /confluence/);
    assert.doesNotMatch(chartMapText(TODAY, MAP, { channel }) ?? "", /confluence|Fair Value Gap|SMC|ICT/);
  }
  // legacy: a chart without zones has no map, the empty daily map is null, as before
  const emptyLegacy = { ...TODAY, zones: [], zones_by_chart: { H1: [], H4: [], D1: [] } };
  assert.equal(chartMapText(emptyLegacy, MAP, { channel: "telegram" }), null);
  assert.equal(keyLevelsText(emptyLegacy, { channel: "telegram" }), null);
  assert.deepEqual(dueChartMaps(emptyLegacy, { now: NOW }), []);
  assert.deepEqual(dueChartMaps({ ...SMC, zones_by_chart: { H1: [], H4: [], D1: [] } }, { now: NOW }), [], "an smc_ict feed without zone_set (before xauusd #870): no map, as #148");
});

test("KLS9 xauusd #870's smc_ict feed (key_level_set and zone_set both): the same basis wording and liquidity; an empty chart has the neutral line", () => {
  const both = { ...SMC, zone_set: ZONE_SET_CONFLUENCE };
  for (const channel of ["threads", "telegram", "instagram", "x"]) assert.equal(chartMapText(both, MAP, { channel }), chartMapText(SMC, MAP, { channel }), channel);
  const empty = { ...both, zones: [], zones_by_chart: { H1: [], H4: [], D1: [] } };
  const known = new Set(["levels:H4:20261204T040000Z:telegram"]);
  assert.deepEqual(dueChartMaps(empty, { now: NOW, known }), [{ charts: ["H1"], closed: CLOSE }]);
  const t = chartMapText(empty, MAP, { channel: "telegram" });
  assert.ok(t.includes(NO_CONFLUENCE_LINE) && t.includes("Liquidity to watch"), "the neutral line, then the liquidity xauusd gives");
  assert.equal(guard(t).pass, true, JSON.stringify(guard(t).failures));
  // #870 always gives every chart's list; a chart not read has no close (closed[chart] null), so no map is due for it
  assert.deepEqual(dueChartMaps({ ...empty, closed: { ...empty.closed, H1: null } }, { now: NOW, known }), []);
});

test("KLS8 empty confluence: no level list, one neutral line; the map is still posted, passes the guardian, and has no zone to draw", () => {
  const empty = { ...CONF_NO_LIQ, zones: [], zones_by_chart: { H1: [], H4: [], D1: [] } };
  const known = new Set(["levels:H4:20261204T040000Z:telegram"]); // the H4 close's map went out at 04:09
  assert.deepEqual(dueChartMaps(empty, { now: NOW, known }), [{ charts: ["H1"], closed: CLOSE }], "the fresh H1 close is due with no zone");
  assert.deepEqual(dueChartMaps({ ...empty, zones_by_chart: { H4: [], D1: [] } }, { now: NOW, known }), [], "a chart xauusd did not give has no map");
  for (const channel of ["threads", "telegram", "instagram", "x"]) {
    const t = chartMapText(empty, MAP, { channel });
    assert.ok(t.includes(NO_CONFLUENCE_LINE), channel);
    assert.doesNotMatch(t, /Supply \(sell area\)|Demand \(buy area\)|•/, channel);
    assert.equal(guard(t).pass, true, `${channel}: ${JSON.stringify(guard(t).failures)}`);
    const daily = keyLevelsText(empty, { channel });
    assert.ok(daily.includes(NO_CONFLUENCE_LINE) && !/zones \(/.test(daily), channel);
    assert.equal(guard(daily).pass, true, channel);
  }
  assert.equal(NO_CONFLUENCE_LINE, "No supply or demand area (order block, breaker or fair value gap) near price right now.");
  const out = analysisDrafts(empty, { now: NOW, channels: ["telegram", "instagram"], patternCharts: [], knownLevels: known }).filter((d) => d.kind === "key_levels");
  assert.deepEqual(out.map((d) => d.id), ["levels:H1:20261204T050000Z:telegram", "levels:H1:20261204T050000Z:instagram"]);
  assert.ok(out.every((d) => d.guardian.pass && d.overlay.zones.length === 0 && !("liquidity" in d.overlay)), "no zone on the card: the reel skips such a map");
  // charts closing together, one with zones and one without: the list for the one, the line names the other
  const mixed = { ...CONF_NO_LIQ, closed: { ...CONF.closed, H4: CLOSE }, zones_by_chart: { ...CONF.zones_by_chart, H4: [] } };
  const t = chartMapText(mixed, { charts: ["H4", "H1"], closed: CLOSE }, { channel: "telegram" });
  assert.match(t, /H1:\nArea to watch: supply\n• 3712\.10–3715\.60 \(strong: H1 Fair Value Gap\)/);
  assert.match(t, /No supply or demand area \(order block, breaker or fair value gap\) near price on H4 right now\./);
  // the empty H4 keeps its structure under its heading (no zone line there)
  assert.match(t, /H4:\nStructure: down \(BOS\)\n\nH1:/);
  assert.equal(guard(t).pass, true);
});

// The owner's 16:00 H1 map (2026-12-04, "Apa yang salah ?"): taken liquidity printed "(below price)", and one far demand
// zone with nothing said about supply.
test("KLS10 a taken liquidity level is never printed: a high-side pool below the price, a low-side pool above it, or a band on the wrong side", () => {
  const taken = { ...SMC, liquidity_targets: [
    { kind: "PWH", low: 3650.2, high: 3650.2, tf: "1W", side: "below" }, // a previous-week high below the price: taken
    { kind: "EQH", low: 3660, high: 3662, tf: "1H", side: "below" }, // equal highs below the price: taken
    { kind: "PDL", low: 3740, high: 3740, tf: "1D", side: "above" }, // a previous-day low above the price: taken
    { kind: "PDH", low: 3690, high: 3690, tf: "1D", side: "above" }, // marked above, but below the price when read
    { kind: "EQL", low: 3705, high: 3706, tf: "1H", side: "below" }, // marked below, but above the price when read
    { kind: "PDH", low: 3731.25, high: 3731.25, tf: "1D", side: "above" }, // kept
    { kind: "EQL", low: 3671.4, high: 3672.9, tf: "1H", side: "below" } // kept
  ] };
  assert.deepEqual(mapLiquidity(taken, { perSide: 2 }).map((l) => [l.kind, l.side]), [["PDH", "above"], ["EQL", "below"]]);
  for (const channel of ["threads", "telegram", "instagram", "x"]) {
    const t = chartMapText(taken, MAP, { channel }) ?? "";
    assert.doesNotMatch(t, /Previous week high|Equal highs .*below|Previous day low .*above|3690\.00 \(above/, channel);
  }
  // the card draws only what the text kept
  const t = chartMapText(taken, MAP, { channel: "telegram" });
  assert.deepEqual(overlayOf(taken, { maxZones: 3, liquidity: shownLiquidity(taken, t, 2) }).liquidity.map((l) => l.kind), ["PDH", "EQL"]);
  // all taken: no block at all
  assert.doesNotMatch(chartMapText({ ...taken, liquidity_targets: taken.liquidity_targets.slice(0, 5) }, MAP, { channel: "telegram" }), /Liquidity to watch/);
});

test("KLS11 a chart with SMC/ICT zones on one side only says so for the other side; legacy maps are unchanged", () => {
  const onlyDemand = { ...SMC, liquidity_targets: [], zones_by_chart: { ...SMC.zones_by_chart, H1: [SMC.zones_by_chart.H1[1]] } };
  const t = chartMapText(onlyDemand, MAP, { channel: "telegram" });
  assert.match(t, /H1:\nArea to watch: supply\nNo supply area \(order block, breaker or fair value gap\) above price on H1 right now\.\nArea to watch: demand\n• 3690\.00–3693\.30 \(medium: H1 Demand Breaker\)/);
  const onlySupply = { ...CONF_NO_LIQ, zones_by_chart: { ...CONF.zones_by_chart, H1: [CONF.zones_by_chart.H1[0]] } };
  assert.match(chartMapText(onlySupply, MAP, { channel: "telegram" }), /• 3712\.10–3715\.60 \(strong: H1 Fair Value Gap\)\n(  .*\n)*Area to watch: demand\nNo demand area \(order block, breaker or fair value gap\) below price on H1 right now\./);
  for (const channel of ["threads", "telegram", "instagram", "x"]) {
    for (const a of [onlyDemand, onlySupply]) { const x = chartMapText(a, MAP, { channel }); assert.equal(guard(x).pass, true, `${channel}: ${JSON.stringify(guard(x).failures)}`); }
    // legacy (no SMC/ICT): a one-sided chart is as before, no line
    const legacy = { ...TODAY, zones_by_chart: { ...TODAY.zones_by_chart, H1: [TODAY.zones_by_chart.H1[1]] } };
    assert.doesNotMatch(chartMapText(legacy, MAP, { channel }), /No (supply|demand) area/, channel);
  }
  // a channel short of room keeps the one-sided line with the zone lines (the structure goes first)
  const withStructure = { ...onlyDemand, structure: { H1: { trend: "down", label: "LH/LL", event: { kind: "BOS", dir: "down", tier: "swing", bars_ago: 4 } } } };
  for (const channel of ["threads", "telegram", "instagram", "x"]) assert.match(chartMapText(withStructure, MAP, { channel }), /No supply area \(order block, breaker or fair value gap\) above price on H1 right now\./, channel);
});
