// The structure map from xauusd's structure_map (xauusd #874; owner 2026-12-04, through the orchestrator: "area to watch
// jangan cuma premium & discount, tapi apa yang ada di hadapannya atau apa yang sudah dilewati misal order block juga
// harus menjadi perhatian. apa yang tidak diantaranya cukup masuk ke liquidity to watch."), and its chart-only card
// ("gambar baiknya tidak diisi detail penjelasan detail cukup gambar dan judulnya karena detailnya ada di caption").
import test from "node:test";
import assert from "node:assert/strict";
import { chartMapText, analysisDrafts, structureOverlay, smZones, smLevels, passedScenario, SM_STEPS, NO_CONFLUENCE_LINE, ZONE_SET_CONFLUENCE } from "../src/analysis-drafts.mjs";
import { cardHtml, cardTitle, cardChartBox, chartOnly, overlayLabels, overlayPrices, overlayExtraPrices, overlaySvg, CHART_ONLY_FOOTER, STRUCTURE_BARS } from "../src/card.mjs";
import { checkContentDraft } from "../src/guardian.mjs";
import { BRANDS } from "../src/brands.mjs";

const CLOSE = "2026-12-04T17:00:00.000Z";
const NOW = Date.parse("2026-12-04T17:09:00Z");
const H1 = { charts: ["H1"], closed: CLOSE };
const CHANNELS = ["threads", "telegram", "instagram", "x", "youtube", "tiktok"];
const guard = (text) => checkContentDraft({ text, chart: false, decisionTimes: [], allowLevels: true, now: NOW });
const z = (o) => ({ chart: "H1", type: "Order Block", strength: "medium", freshness: "fresh", validators: [], ...o });
const SMAP = {
  version: "cryptophys.structure-map.v1",
  zones_by_chart: {
    H1: [
      z({ name: "H1 Supply Order Block", side: "supply", low: 3786.78, high: 3796.19, strength: "strong", pd: "premium", where: "above", validators: ["1H EQH", "1H swing high", "daily Camarilla H4"] }),
      z({ name: "H1 Supply Fair Value Gap", type: "Fair Value Gap", side: "supply", low: 3805, high: 3809.5, strength: "weak", pd: "premium", where: "above" }),
      z({ name: "H1 Demand Breaker", type: "Breaker", side: "demand", low: 3735.96, high: 3745.37, pd: "discount", where: "below", validators: ["1H EQL"] }),
      z({ name: "H1 Supply Order Block", side: "supply", low: 3748.2, high: 3752.9, pd: "discount", where: "passed", passed: { dir: "up", bars_ago: 4 }, validators: ["round number"] })
    ],
    H4: [], D1: []
  },
  range: { H1: { pd_of_price: "equilibrium", high: 3810, low: 3720, eq: 3765 } },
  levels_to_watch: [{ name: "1H swing high", price: 3801.1, side: "above" }, { name: "previous day low", price: 3712.4, side: "below" }, { name: "daily pivot S1", price: 3725.5, side: "below" }, { name: "level 3700.50", price: 3700.5, side: "below" }]
};
const A = {
  at: "2026-12-04T17:09:00Z", price: 3764.19, zone_set: ZONE_SET_CONFLUENCE, closed: { H1: CLOSE, H4: "2026-12-04T12:00:00.000Z", D1: "2026-12-03T22:00:00.000Z" },
  zones: [], zones_by_chart: { H1: [], H4: [], D1: [] },
  structure: { H1: { trend: "down", label: "LH/LL", event: { kind: "BOS", dir: "down", tier: "swing", bars_ago: 6, level: 3757.4, protected_level: 3799.9 } } },
  structure_map: SMAP,
  liquidity_targets: [{ kind: "PDH", low: 3805.6, high: 3805.6, side: "above" }, { kind: "EQH", low: 3801.1, high: 3801.1, side: "above" }, { kind: "PWH", low: 3700, high: 3700, side: "below" }]
};

test("SM1 ahead above, ahead below, passed (retest): each zone by xauusd's name with strength, pd and names; liquidity one line a side", () => {
  const t = chartMapText(A, H1, { channel: "telegram" });
  assert.match(t, new RegExp([
    "H1:",
    "Structure: down · last BOS down \\(swing, 6 bars ago\\)",
    "Area to watch, ahead \\(above price\\):",
    "• 3786\\.78–3796\\.19 \\(strong, premium: H1 Supply Order Block · 1H EQH, 1H swing high, daily Camarilla H4\\)",
    "  Confirmation: price reaches the zone and is rejected \\(a long upper wick or an H1 close back below 3786\\.78\\), then a 15m CHoCH down\\.",
    "  Invalidation: an H1 close above 3796\\.19\\. The zone stops acting as supply and may act as demand on a retest\\.",
    "• 3805\\.00–3809\\.50 \\(weak, premium: H1 Supply Fair Value Gap\\)",
    "  Confirmation: rejection inside the zone and an H1 close back below 3805\\.00\\.",
    "  Invalidation: an H1 close above 3809\\.50\\.",
    "Area to watch, ahead \\(below price\\):",
    "• 3735\\.96–3745\\.37 \\(medium, discount: H1 Demand Breaker · 1H EQL\\)",
    "  Confirmation: price reaches the zone and is rejected \\(a long lower wick or an H1 close back above 3745\\.37\\), then a 15m CHoCH up\\.",
    "  Invalidation: an H1 close below 3735\\.96\\. The zone stops acting as demand and may act as supply on a retest\\.",
    "Area to watch, passed \\(retest\\):",
    "• 3748\\.20–3752\\.90 \\(medium, discount: H1 Supply Order Block, closed through upward 4 bars ago\\)",
    "  Confirmation: a retest from above that holds \\(an H1 close back above 3752\\.90\\) suggests the zone has flipped to demand\\.",
    "  Invalidation: an H1 close back below 3748\\.20\\.",
    "",
    "Liquidity to watch \\(levels, not trade objectives\\):",
    "• 1H swing high 3801\\.10 \\(above price\\) · Previous day high 3805\\.60 \\(above price\\)",
    "• Daily pivot S1 3725\\.50 \\(below price\\) · Previous day low 3712\\.40 \\(below price\\)"].join("\\n")));
  // deduped by price (EQH at the swing high's price), a taken level (PWH below) and a name holding a price left out
  assert.doesNotMatch(t, /Equal highs|Previous week high|level 3700/);
  assert.doesNotMatch(t, /SMC|ICT|Validation|3799\.90/);
  for (const channel of CHANNELS) assert.equal(guard(chartMapText(A, H1, { channel })).pass, true, channel);
});

test("SM2 a zone price is inside comes first; a passed zone downward flips to supply", () => {
  const inside = { ...A, structure_map: { ...SMAP, zones_by_chart: { H1: [z({ name: "H1 Demand Order Block", side: "demand", low: 3760, high: 3768, where: "inside", validators: ["1H EQL"] }), ...SMAP.zones_by_chart.H1] } } };
  assert.match(chartMapText(inside, H1, { channel: "telegram" }), /H1:\nStructure: [^\n]*\nPrice is inside 3760\.00–3768\.00 \(medium: H1 Demand Order Block · 1H EQL\)\.\n  Confirmation: rejection inside the zone and an H1 close back above 3768\.00\.\n  Invalidation: an H1 close below 3760\.00\.\nArea to watch, ahead/);
  assert.deepEqual(passedScenario({ low: 3700, high: 3710, passed: { dir: "down" } }, "H4"),
    ["  Confirmation: a retest from below that holds (an H4 close back below 3700.00) suggests the zone has flipped to supply.", "  Invalidation: an H4 close back above 3710.00."]);
});

test("SM3 a short channel gives up scenarios, passed zones, names, structure, liquidity, headings; ahead zones last", () => {
  assert.equal(SM_STEPS.length, 11);
  const th = chartMapText(A, H1, { channel: "threads" });
  assert.doesNotMatch(th, /Confirmation|Invalidation|passed|Structure|· 1H/);
  assert.match(th, /• 3786\.78–3796\.19 \(strong, premium: H1 Supply Order Block\)/);
  const x = chartMapText(A, H1, { channel: "x" });
  assert.match(x, /^• 3786\.78–3796\.19/m);
  assert.doesNotMatch(x, /Area to watch|Liquidity|Structure/);
  for (const channel of CHANNELS) {
    const t = chartMapText(A, H1, { channel });
    if (/Confirmation/.test(t)) assert.match(t, /passed \(retest\)/, `${channel}: scenarios kept, passed kept`);
    if (/passed \(retest\)/.test(t)) assert.match(t, /· 1H EQL/, `${channel}: passed kept, names kept`);
    if (/· 1H EQL/.test(t)) assert.match(t, /^Structure: /m, `${channel}: names kept, structure kept`);
    if (/^Structure: /m.test(t)) assert.match(t, /Liquidity to watch/, `${channel}: structure kept, liquidity kept`);
  }
});

test("SM4 no zone on a chart: its structure and the neutral line; xauusd's zones only through structure_map", () => {
  const empty = { ...A, structure_map: { ...SMAP, zones_by_chart: { H1: [], H4: [], D1: [] }, levels_to_watch: [] }, liquidity_targets: [] };
  const t = chartMapText(empty, H1, { channel: "telegram" });
  assert.match(t, /H1:\nStructure: down · last BOS down \(swing, 6 bars ago\)\n\nNo supply or demand area/);
  assert.ok(t.includes(NO_CONFLUENCE_LINE));
  assert.deepEqual(smZones({ structure_map: { zones_by_chart: { H1: [{ where: "above", low: "x", high: 2 }, { where: "nowhere", low: 1, high: 2 }] } } }, "H1"), { inside: [], above: [], below: [], passed: [] });
  assert.deepEqual(smLevels(A).map((l) => l.name), ["1H swing high", "Previous day high", "Daily pivot S1", "Previous day low"]);
});

test("SM5 the card: the dealing range (premium and discount halves, equilibrium band, its high and low), the text's zones, the BOS the standard way; no liquidity", () => {
  const [d] = analysisDrafts(A, { now: NOW, channels: ["telegram"], patternCharts: [] }).filter((x) => x.kind === "key_levels" && /^levels:H1:/.test(x.id));
  const o = d.overlay;
  assert.deepEqual(o.zones.map((x) => [x.label, x.passed === true]), [
    ["H1 Supply Order Block", false], ["H1 Supply Fair Value Gap", false], ["H1 Demand Breaker", false], ["H1 Supply Order Block", true]]);
  assert.deepEqual(o.range, { high: 3810, low: 3720, eq: 3765 });
  // the pivot's bar: 10 bars before the break until xauusd gives pivot_time
  assert.deepEqual(o.event, { kind: "BOS", dir: "down", chart: "H1", time: "2026-12-04T11:00:00.000Z", pivot_time: "2026-12-04T01:00:00.000Z", level: 3757.4 });
  const withPivot = analysisDrafts({ ...A, structure: { H1: { ...A.structure.H1, event: { ...A.structure.H1.event, pivot_time: "2026-12-04T05:00:00Z" } } } }, { now: NOW, channels: ["telegram"], patternCharts: [] }).find((x) => /^levels:H1:/.test(x.id));
  assert.equal(withPivot.overlay.event.pivot_time, "2026-12-04T05:00:00.000Z");
  assert.equal("liquidity" in o, false);
  // the scale: the dealing range, the zones, the price and the event level (the last 12 candles join in the chart)
  assert.deepEqual([...overlayPrices(o)].sort((a, b) => a - b), [3720, 3735.96, 3745.37, 3748.2, 3752.9, 3757.4, 3764.19, 3786.78, 3796.19, 3805, 3809.5, 3810]);
  assert.deepEqual(overlayExtraPrices(o), []);
  assert.deepEqual(STRUCTURE_BARS, { H1: 60, H4: 60, D1: 60 });
  const labels = overlayLabels(o);
  for (const w of ["H1 Supply Order Block · medium · passed", "Swing high (range)", "Swing low (range)", "Premium", "Discount", "Equilibrium", "BOS"]) assert.ok(labels.includes(w), `${w}: ${labels.join(" | ")}`);
  assert.ok(!labels.includes("invalidation") && !labels.includes("EQ"));
  const g = checkContentDraft({ text: `Education. Not financial advice. Chart by TradingView.\n${labels.join("\n")}`, chart: true, allowLevels: true });
  assert.ok(g.pass, JSON.stringify(g.failures));
  const prices = overlayPrices(o), from = 3715, to = 3815, h = 700, py = (p) => ((to - p) / (to - from)) * h;
  const svg = overlaySvg(o, { pane: { x: 1, y: 1, w: 1000, h }, xLast: 800, xs: [700, 520], ys: prices.map(py), yx: [], range: { from, to } });
  const Y = (p) => (1 + py(p)).toFixed(1);
  assert.ok(svg.includes(`y1="${Y(3810)}"`) && svg.includes(`y1="${Y(3720)}"`), "the range's high and low lines");
  // premium from EQ up to the high, discount from EQ down to the low, under the zones
  assert.ok(svg.includes(`y="${Y(3810)}" width="1000.0" height="${(py(3765) - py(3810)).toFixed(1)}" fill="#f23645" fill-opacity="0.07"`), "premium half");
  assert.ok(svg.includes(`y="${Y(3765)}" width="1000.0" height="${(py(3720) - py(3765)).toFixed(1)}" fill="#089981" fill-opacity="0.07"`), "discount half");
  assert.ok(svg.indexOf('fill-opacity="0.07"') < svg.indexOf("url(#passed)"), "the shading under the zone bands");
  // BOS: dashed from the pivot's bar (x 521) to the break's bar (x 701) at its level, in the direction's colour
  assert.ok(svg.includes(`<line x1="521.0" y1="${Y(3757.4)}" x2="701.0" y2="${Y(3757.4)}" stroke="#f23645" stroke-width="2" stroke-dasharray="6 4"/>`), "the BOS line");
  assert.match(svg, />BOS<\/text>/);
  assert.doesNotMatch(svg, /marker-end|invalidation|\b(BUY|SELL|entry|stop|target)\b/i);
  // xauusd's high_kind / low_kind (kYjx, SM2): "Strong high" / "Weak low"; anything else reads "Swing"
  const kinds = analysisDrafts({ ...A, structure_map: { ...SMAP, range: { H1: { ...SMAP.range.H1, high_kind: "strong", low_kind: "weak" } } } }, { now: NOW, channels: ["telegram"], patternCharts: [] }).find((x) => /^levels:H1:/.test(x.id)).overlay;
  assert.deepEqual(kinds.range, { high: 3810, low: 3720, eq: 3765, high_kind: "strong", low_kind: "weak" });
  assert.ok(overlayLabels(kinds).includes("Strong high (range)") && overlayLabels(kinds).includes("Weak low (range)"));
  const odd = analysisDrafts({ ...A, structure_map: { ...SMAP, range: { H1: { ...SMAP.range.H1, high_kind: "<b>", low_kind: null } } } }, { now: NOW, channels: ["telegram"], patternCharts: [] }).find((x) => /^levels:H1:/.test(x.id)).overlay;
  assert.deepEqual(odd.range, { high: 3810, low: 3720, eq: 3765 });
  assert.match(overlaySvg(kinds, { pane: { x: 1, y: 1, w: 1000, h }, xLast: 800, xs: [700, 520], ys: overlayPrices(kinds).map(py), yx: [], range: { from, to } }), />Strong high \(range\)<\/text>/);
  // no range from xauusd: no shading, no range lines
  const bare = { ...o };
  delete bare.range;
  const p2 = overlayPrices(bare);
  assert.doesNotMatch(overlaySvg(bare, { pane: { x: 1, y: 1, w: 1000, h }, xLast: 800, xs: [700, 520], ys: p2.map(py), yx: [], range: { from, to } }), /Premium|Discount|Equilibrium|Swing high/);
});

test("SM6 a key-level map's card is chart-only: a short title, no text panel, TradingView's credit and the education footer", () => {
  const [d] = analysisDrafts(A, { now: NOW, channels: ["telegram"], patternCharts: [] }).filter((x) => x.kind === "key_levels" && /^levels:H1:/.test(x.id));
  assert.equal(chartOnly(d), true);
  assert.equal(cardTitle(d), "XAUUSD · H1 key-level map · 4 Dec 2026 17:00 UTC");
  assert.equal(cardTitle({ id: "levels:H4+H1:20261204T160000Z:x" }), "XAUUSD · H4 + H1 key-level map · 4 Dec 2026 16:00 UTC");
  assert.deepEqual(cardChartBox(d), { top: 186, height: 700 });
  const html = cardHtml(d, BRANDS["xauusd-ai-cta"]);
  assert.doesNotMatch(html, /class="panel"|Price when read|Confirmation|Liquidity to watch|3786\.78/);
  assert.match(html, /XAUUSD · H1 key-level map · 4 Dec 2026 17:00 UTC/);
  assert.ok(html.includes(CHART_ONLY_FOOTER) && html.includes("Chart by TradingView") && html.includes('data-fit="ok"'));
  const words = `Education · Key-level map\n${cardTitle(d)}\nChart by TradingView · ${CHART_ONLY_FOOTER}\n${overlayLabels(d.overlay).join("\n")}`;
  assert.equal(checkContentDraft({ text: words, chart: true, allowLevels: true }).pass, true);
  // the War Room reading keeps its panel
  assert.equal(chartOnly({ kind: "warroom" }), false);
  assert.match(cardHtml({ kind: "warroom", id: "warroom:x", text: "Education · War Room\nline\n" }, BRANDS["xauusd-ai-cta"]), /class="panel"/);
});

test("SM7 pattern, harmonic and daily-recap cards are chart-only too, with a short title; the details stay in the caption", () => {
  const brand = BRANDS["xauusd-ai-cta"];
  const pattern = { id: "pattern:H1:falling_wedge:confirmed:x:telegram", kind: "pattern", text: "Education · XAUUSD H1 chart pattern\nUpper line 3801.20\nMeasured projection 3840.00\n",
    overlay: { chart: "H1", zones: [], pattern: { name: "Falling wedge", chart: "H1", status: "confirmed", upper: 3801.2, lower: 3780, projection: 3840 } } };
  const cases = [
    [pattern, "XAUUSD · H1 Falling wedge · confirmed"],
    [{ ...pattern, kind: "pattern_invalidated", overlay: { ...pattern.overlay, pattern: { ...pattern.overlay.pattern, status: "invalidated" } } }, "XAUUSD · H1 Falling wedge · invalidated"],
    [{ ...pattern, overlay: { ...pattern.overlay, pattern: { ...pattern.overlay.pattern, status: "forming", name: "Ascending <b>triangle</b>" } } }, "XAUUSD · H1 Ascending triangle · forming"],
    [{ id: "harmonic:H4:g1:telegram", kind: "harmonic", text: "Education · harmonic\nPRZ 3700.00–3710.00\n", overlay: { chart: "H4", zones: [], harmonic: { chart: "H4", name: "Bat", status: "active" } } }, "XAUUSD · H4 Bat · harmonic pattern"],
    [{ id: "hinvalid:H4:g1:telegram", kind: "harmonic_invalidated", text: "Education · harmonic\n", overlay: { chart: "H4", zones: [], harmonic: { chart: "H4", name: "Bat", status: "invalidated" } } }, "XAUUSD · H4 Bat · invalidated"],
    [{ id: "daily:2026-12-04:telegram", kind: "daily_recap", text: "Education · Daily recap\nHigh 3810.00\n" }, "XAUUSD · daily recap · 4 Dec 2026"]
  ];
  for (const [d, title] of cases) {
    assert.equal(chartOnly(d), true, d.kind);
    assert.equal(cardTitle(d), title, d.kind);
    assert.deepEqual(cardChartBox(d), { top: 186, height: 700 }, d.kind);
    const html = cardHtml(d, brand);
    assert.doesNotMatch(html, /class="panel"|Upper line|Measured projection|PRZ 3700|High 3810|<b>triangle/, d.kind);
    assert.ok(html.includes(CHART_ONLY_FOOTER) && html.includes("Chart by TradingView"), d.kind);
    assert.equal(checkContentDraft({ text: `Education\n${title}\nChart by TradingView · ${CHART_ONLY_FOOTER}`, chart: true, allowLevels: true }).pass, true, d.kind);
  }
});
