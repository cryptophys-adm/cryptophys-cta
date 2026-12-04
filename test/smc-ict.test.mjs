// KEY_LEVEL_SET smc_ict (xauusd #864; orchestrator 2026-12-04: the owner wants only SMC/ICT supply and demand key levels
// in posts and charts once KEY_LEVEL_SET is "smc_ict"): each zone labelled by its basis and chart, the liquidity levels
// shown as levels to watch, and today's rendering, byte for byte, without the field.
import test from "node:test";
import assert from "node:assert/strict";
import { chartMapText, keyLevelsText, analysisDrafts, overlayOf, zoneBasis, mapLiquidity, liquidityLine, smcIct, shownLiquidity } from "../src/analysis-drafts.mjs";
import { overlayPrices, overlayLabels, overlaySvg } from "../src/card.mjs";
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
    ["H4 order block", "D1 confirmed demand", "H1 fair value gap", "H1 breaker block"]);
  assert.equal(zoneBasis({ role: "supply", basis: "sd_confirmed", tf: "15m" }), "15m confirmed supply", "the side from the role when xauusd gives none");
  assert.equal(zoneBasis({ role: "supply", basis: "ob", tf: null }), "order block", "no chart: the basis alone");
  assert.equal(zoneBasis({ role: "supply", basis: "camarilla", tf: "4H" }), null, "a basis xauusd does not name: none");
  const text = chartMapText(SMC, MAP, { channel: "telegram" });
  assert.match(text, /^• Supply \(sell area\) 3712\.10–3715\.60 \(strong: H1 fair value gap\)$/m);
  assert.match(text, /^• Demand \(buy area\) 3690\.00–3693\.30 \(medium: H1 breaker block\)$/m);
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
  assert.match(daily, /• 3720\.20–3724\.80 \(strong: H4 order block\)/);
  assert.match(daily, /• 3680\.50–3684\.00 \(medium: D1 confirmed demand\)/);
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

test("KLS4 the card: the map's liquidity as dashed lines with their names, the same levels the text kept (a channel short of room drops them from both)", () => {
  const [tg] = analysisDrafts(SMC, { now: NOW, channels: ["telegram"] }).filter((d) => d.kind === "key_levels");
  assert.deepEqual(tg.overlay.liquidity, [{ kind: "PWH", low: 3790, high: 3790, side: "above" }, { kind: "PDH", low: 3731.25, high: 3731.25, side: "above" },
    { kind: "EQL", low: 3671.4, high: 3672.9, side: "below" }, { kind: "PDL", low: 3650, high: 3650, side: "below" }]);
  assert.equal(tg.guardian.pass, true);
  const labels = overlayLabels(tg.overlay);
  assert.ok(labels.includes("Previous day high 3731.25") && labels.includes("Equal lows 3671.40–3672.90"), labels.join(" | "));
  assert.ok(overlayPrices(tg.overlay).includes(3790) && overlayPrices(tg.overlay).includes(3672.9));
  const g = checkContentDraft({ text: `Education. Not financial advice. Chart by TradingView.\n${labels.join("\n")}`, chart: true, allowLevels: true });
  assert.ok(g.pass, JSON.stringify(g.failures));
  // the SVG: a dashed line at each level's pixel, labelled
  const prices = overlayPrices(tg.overlay);
  const from = Math.min(...prices) - 10, to = Math.max(...prices) + 10, h = 670;
  const geo = { pane: { x: 1, y: 1, w: 1000, h }, xLast: 700, ys: prices.map((p) => ((to - p) / (to - from)) * h), range: { from, to } };
  const svg = overlaySvg(tg.overlay, geo, { frame: { x: 0, y: 0 } });
  const y = (p) => (1 + ((to - p) / (to - from)) * h).toFixed(1);
  assert.ok(svg.includes(`y1="${y(3731.25)}"`) && svg.includes(`y1="${y(3650)}"`), "each level at its own pixel");
  assert.match(svg, /stroke-dasharray="10 6"/);
  assert.match(svg, /Previous week high 3790\.00/);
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
  assert.deepEqual(d1.body, ["Supply (sell area) 3720.20–3724.80 (H4 order block)", "Demand (buy area) 3680.50–3684.00 (D1 confirmed demand)"]);
  const d = carouselDraft(A, CLOSE, "threads", { mapText: chartMapText(A, { charts: ["D1", "H1"], closed: CLOSE }, { channel: "threads" }), check: guardChart });
  assert.ok(d && d.guardian.pass, JSON.stringify(d?.guardian?.failures));
  const text = chartMapText(SMC, MAP, { channel: "instagram" });
  const script = videoScript({ kind: "key_levels", text }, BRANDS.cryptophys ?? Object.values(BRANDS)[0]);
  assert.ok(!script.lines.some((l) => /^Liquidity to watch/i.test(l.trim())), script.lines.join(" | "));
});
