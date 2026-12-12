// Structure first, older key levels as validation (owner 2026-12-04, through the orchestrator: "jangan bawa nama smc/ict
// di post. gunakan seperti di market structure supply/demand, Order Block, Demand/Supply Breaker. Area to watch
// premium/discount. Pada area tersebut baru validasi dengan info dari key level lama"): zones named by structure term and
// chart, grouped by premium and discount once xauusd marks them, the older key-level names inline (owner: "tidak perlu
// pakai kata validation, zone atau harga harus tetap ditampilkan"), then the zone's confirmation and invalidation (owner:
// "jangan lupa zona zona / level harganya, termasuk konfirmasi dan invalidasi"); never "SMC/ICT".
import test from "node:test";
import assert from "node:assert/strict";
import { chartMapText, keyLevelsText, zoneBasis, zoneLabel, zoneValidators, zoneScenario, noSideLine, NO_CONFLUENCE_LINE, ZONE_SET_CONFLUENCE, STRUCTURE_MAP_STEPS } from "../src/analysis-drafts.mjs";
import { carouselSlides } from "../src/agent/carousel.mjs";
import { analysisDrafts, structureOverlay } from "../src/analysis-drafts.mjs";
import { overlayLabels, overlayPrices, overlayTimes, overlaySvg } from "../src/card.mjs";
import { checkContentDraft } from "../src/guardian.mjs";

const CLOSE = "2026-12-04T05:00:00.000Z";
const NOW = Date.parse("2026-12-04T05:09:00Z");
const guard = (text) => checkContentDraft({ text, chart: false, decisionTimes: [], allowLevels: true, now: NOW });
const H1 = { charts: ["H1"], closed: CLOSE };
const CHANNELS = ["threads", "telegram", "instagram", "x", "youtube", "tiktok"];
const supply = { role: "supply", low: 3712.1, high: 3715.6, strength: "strong", metrics: ["1H swing high"], basis: "ob", tf: "1H", side: "supply" };
const demand = { role: "demand", low: 3690, high: 3693.3, strength: "medium", metrics: ["1H swing low"], basis: "breaker", tf: "1H", side: "demand" };
// Today's confluence feed (no pd, no validators), and the same with xauusd's premium/discount fields.
const CONF = {
  at: "2026-12-04T05:09:00Z", price: 3700.4, closed: { D1: "2026-12-03T22:00:00.000Z", H4: "2026-12-04T04:00:00.000Z", H1: CLOSE },
  zone_set: ZONE_SET_CONFLUENCE, zones: [supply, demand],
  zones_by_chart: { H1: [supply, demand], H4: [], D1: [] },
  structure: { H1: { trend: "down", label: "LH/LL", event: { kind: "BOS", dir: "down", tier: "swing", bars_ago: 3 } } }
};
const PD = {
  ...CONF,
  zones_by_chart: {
    H1: [{ ...supply, pd: "premium", validators: ["EQH", "swing high", "Camarilla H4"] }, { ...demand, pd: "equilibrium", validators: ["EQL"] }],
    H4: [], D1: []
  }
};

test("MA1 labels: structure term and chart; the side only where it is not the name", () => {
  assert.equal(zoneBasis({ basis: "ob", tf: "4H", side: "supply" }), "H4 Order Block");
  assert.equal(zoneLabel({ basis: "ob", tf: "1H", side: "supply" }), "H1 Order Block (supply)");
  assert.equal(zoneLabel({ basis: "fvg", tf: "1H", side: "demand" }), "H1 Fair Value Gap (demand)");
  assert.equal(zoneLabel({ basis: "breaker", tf: "4H", side: "demand" }), "H4 Demand Breaker");
  assert.equal(zoneLabel({ basis: "breaker", tf: "4H", role: "supply" }), "H4 Supply Breaker");
  assert.equal(zoneLabel({ basis: "sd_confirmed", tf: "1D", side: "supply" }), "D1 S&D-confirmed supply");
  assert.equal(zoneLabel({ basis: "camarilla", tf: "4H", side: "supply" }), null);
});

test("MA2 no post says SMC or ICT: neutral lines, one-sided lines, grouped and fallback maps, the daily map, the carousel", () => {
  for (const s of [NO_CONFLUENCE_LINE, noSideLine("supply", "H1"), noSideLine("demand", "H4")]) assert.doesNotMatch(s, /SMC|ICT/);
  const empty = { ...CONF, zones: [], zones_by_chart: { H1: [], H4: [], D1: [] } };
  const onlyDemand = { ...CONF, zones_by_chart: { H1: [demand], H4: [], D1: [] } };
  for (const a of [CONF, PD, empty, onlyDemand]) for (const channel of CHANNELS) {
    for (const t of [chartMapText(a, H1, { channel }), keyLevelsText(a, { channel })]) {
      if (t == null) continue;
      assert.doesNotMatch(t, /SMC|ICT|smc|\bict\b|Validation/, channel);
      assert.equal(guard(t).pass, true, `${channel}: ${JSON.stringify(guard(t).failures)}`);
    }
  }
  assert.doesNotMatch(JSON.stringify(carouselSlides(PD, { now: NOW }) ?? []), /SMC|ICT/);
});

test("MA3 without pd: \"Area to watch: supply\" and \"…: demand\", each zone with its range, then its confirmation and invalidation", () => {
  const t = chartMapText(CONF, H1, { channel: "telegram" });
  assert.match(t, new RegExp([
    "H1:",
    "Structure: down · last BOS down \\(swing, 3 bars ago\\)",
    "Area to watch: supply",
    "• 3712\\.10–3715\\.60 \\(strong: H1 Order Block\\)",
    "  Confirmation: price reaches the zone and is rejected \\(a long upper wick or an H1 close back below 3712\\.10\\), then a 15m CHoCH down\\.",
    "  Invalidation: an H1 close above 3715\\.60\\. The zone stops acting as supply and may act as demand on a retest\\.",
    "Area to watch: demand",
    "• 3690\\.00–3693\\.30 \\(medium: H1 Demand Breaker\\)",
    "  Confirmation: price reaches the zone and is rejected \\(a long lower wick or an H1 close back above 3693\\.30\\), then a 15m CHoCH up\\.",
    "  Invalidation: an H1 close below 3690\\.00\\. The zone stops acting as demand and may act as supply on a retest\\."].join("\\n")));
});

test("MA4 with pd: premium and discount headings, names inline, equilibrium marked; the zone nearest the price has the long form, a further one the short form", () => {
  const t = chartMapText(PD, H1, { channel: "telegram" });
  assert.match(t, /Area to watch: premium \(supply\)\n• 3712\.10–3715\.60 \(strong: H1 Order Block · EQH, swing high, Camarilla H4\)\n  Confirmation: /);
  assert.match(t, /Area to watch: discount \(demand\)\n• 3690\.00–3693\.30 \(medium, equilibrium: H1 Demand Breaker · EQL\)\n  Confirmation: /);
  // a second supply zone, further from the price: the short form; the nearer keeps the long form
  const two = { ...PD, zones_by_chart: { H1: [...PD.zones_by_chart.H1, { ...supply, low: 3725, high: 3727.5, strength: "weak", pd: "premium", validators: ["PDH"] }], H4: [], D1: [] } };
  const t2 = chartMapText(two, H1, { channel: "telegram" });
  assert.match(t2, /• 3725\.00–3727\.50 \(weak: H1 Order Block · PDH\)\n  Confirmation: rejection inside the zone and an H1 close back below 3725\.00\.\n  Invalidation: an H1 close above 3727\.50\.\n• 3712\.10–3715\.60 \(strong: H1 Order Block · EQH, swing high, Camarilla H4\)\n  Confirmation: price reaches the zone and is rejected/);
  // an empty side keeps its heading and says so
  const one = { ...PD, zones_by_chart: { H1: [PD.zones_by_chart.H1[0]], H4: [], D1: [] } };
  assert.match(chartMapText(one, H1, { channel: "telegram" }), /Area to watch: discount \(demand\)\nNo demand zone \(order block, breaker or fair value gap\) below price on H1 right now\./);
});

test("MA5 the close is on the map's chart, the CHoCH one chart lower; the invalidation names only the zone's edge", () => {
  assert.match(zoneScenario(supply, "H4")[0], /an H4 close back below 3712\.10\), then an H1 CHoCH down\.$/);
  assert.match(zoneScenario(demand, "D1")[0], /a D1 close back above 3693\.30\), then an H4 CHoCH up\.$/);
  assert.deepEqual(zoneScenario(demand, "H1", { long: false }), ["  Confirmation: rejection inside the zone and an H1 close back above 3693.30.", "  Invalidation: an H1 close below 3690.00."]);
  for (const chart of ["H1", "H4", "D1"]) for (const z of [supply, demand]) for (const long of [true, false]) {
    const [, inv] = zoneScenario(z, chart, { long });
    assert.deepEqual(inv.match(/\d+\.\d{2}/g), [z.role === "supply" ? "3715.60" : "3690.00"], "one price: the far edge");
    assert.doesNotMatch(zoneScenario(z, chart, { long }).join(" "), /\b(entry|stop[- ]?loss|SL|TP|target|take profit|lot|buy|sell)\b/i);
  }
  assert.deepEqual(zoneScenario({ low: 1, high: 2 }, "H1"), [], "no side: no lines");
});

test("MA6 validators: names only, at most four, no price-like number, no odd character", () => {
  assert.deepEqual(zoneValidators({ validators: ["EQH", " swing  high ", "Camarilla H4", "PDH", "Camarilla R3"] }), ["EQH", "swing high", "Camarilla H4", "PDH"]);
  assert.deepEqual(zoneValidators({ validators: ["level 3712.10", "R 3712", "<b>x</b>", "", 5, null, "EQH", "EQH"] }), ["EQH"]);
  assert.deepEqual(zoneValidators({ validators: ["EQH", "PDH", "PWH"] }, 2), ["EQH", "PDH"]);
});

test("MA7 a short channel gives up further zones' lines, then names, structure, the long form, the lines, the headings, before any zone line", () => {
  assert.equal(STRUCTURE_MAP_STEPS.length, 8);
  const two = { charts: ["H4", "H1"], closed: CLOSE };
  const big = {
    ...PD, closed: { ...PD.closed, H4: CLOSE },
    zones_by_chart: { ...PD.zones_by_chart, H4: [{ ...supply, low: 3730, high: 3734.5, tf: "4H", pd: "premium", validators: ["EQH", "swing high", "Camarilla H4", "PWH"] }, { ...demand, low: 3670, high: 3674, tf: "4H", pd: "discount", validators: ["EQL", "swing low", "Camarilla L4", "PWL"] }] },
    structure: { ...PD.structure, H4: { trend: "down", label: "LH/LL", event: { kind: "CHoCH", dir: "down", tier: "internal", bars_ago: 1 } } }
  };
  const zoneLines = (t) => t.split("\n").filter((l) => /^• |^No (supply|demand) area/.test(l));
  for (const channel of CHANNELS) {
    const t = chartMapText(big, two, { channel });
    assert.ok(t, channel);
    // X's 280 characters never held four zones on a two-chart map; every other channel does
    if (channel === "x") assert.ok(zoneLines(t).length >= 1, t); else assert.equal(zoneLines(t).length, 4, `${channel}: every zone line kept\n${t}`);
    // the order: a structure line kept means every name kept; a confirmation kept means the structure kept or gone only after
    if (/^Structure: /m.test(t)) assert.match(t, /· (EQH|EQL)/, `${channel}: structure kept, names kept`);
    if (/· (EQH|EQL)/.test(t)) assert.ok(/^  Confirmation: /m.test(t), `${channel}: names kept, the first zones' lines kept`);
    if (!/^Area to watch: /m.test(t)) assert.doesNotMatch(t, /^(Structure: |  Confirmation: |  Invalidation: )/m, channel);
    assert.equal(guard(t).pass, true, `${channel}: ${JSON.stringify(guard(t).failures)}`);
  }
  assert.doesNotMatch(chartMapText(big, two, { channel: "x" }), /^(Structure|Area to watch): |Confirmation|Invalidation/m);
  // Telegram's 4096: everything
  const tg = chartMapText(big, two, { channel: "telegram" });
  assert.equal((tg.match(/^  Confirmation: /gm) ?? []).length, 4);
  assert.match(tg, /^H4:\nStructure: down · last CHoCH down \(internal, 1 bar ago\)\nArea to watch: premium \(supply\)\n• 3730\.00–3734\.50 \(strong: H4 Order Block · EQH, swing high, Camarilla H4, PWH\)\n  Confirmation: price reaches the zone and is rejected \(a long upper wick or an H4 close back below 3730\.00\), then an H1 CHoCH down\./m);
});

test("MA8 a layout is kept only whole: never a line cut at the end while an earlier step's line stays", () => {
  for (const channel of CHANNELS) {
    const t = chartMapText(PD, H1, { channel });
    const conf = (t.match(/^  Confirmation: /gm) ?? []).length, inv = (t.match(/^  Invalidation: /gm) ?? []).length;
    assert.equal(conf, inv, `${channel}\n${t}`);
    assert.ok(conf === 0 || conf === 2, `${channel}\n${t}`);
  }
});

test("MA9 the card draws the text's zones with label and strength, and the event's bar; no liquidity, no invalidation line (owner: \"fokus hanya zone dan smc\")", () => {
  const A = {
    ...PD, at: "2026-12-04T05:09:00Z",
    structure: { H1: { trend: "down", label: "LH/LL", event: { kind: "BOS", dir: "down", tier: "swing", bars_ago: 3, level: 3698.5, protected_level: 3722.2 } } },
    liquidity_targets: [{ kind: "PDH", low: 3731.25, high: 3731.25, tf: "1D", side: "above" }, { kind: "EQL", low: 3671.4, high: 3672.9, tf: "1H", side: "below" }]
  };
  // the H1 close's map (H4's 04:00 close, still fresh, has its own map with no zone)
  const drafts = analysisDrafts(A, { now: NOW, channels: ["telegram", "threads", "x"], patternCharts: [] }).filter((d) => d.kind === "key_levels" && /^levels:H1:/.test(d.id));
  assert.equal(drafts.length, 3);
  for (const d of drafts) {
    const o = d.overlay;
    assert.equal(o.structure, true, d.channel);
    // exactly the zones the text lists
    assert.deepEqual(o.zones.map((z) => `• ${z.low.toFixed(2)}–${z.high.toFixed(2)}`).filter((l) => d.text.includes(l)).length, o.zones.length, d.channel);
    assert.equal(o.zones.length, (d.text.match(/^• \d/gm) ?? []).length, d.channel);
    for (const z of o.zones) assert.equal(z.invalidation, z.role === "supply" ? z.high : z.low, "the far side");
    assert.equal("range" in o, false, "no EQ without xauusd's structure_map range");
    assert.deepEqual(o.event, { kind: "BOS", dir: "down", chart: "H1", time: "2026-12-04T02:00:00.000Z", pivot_time: "2026-12-03T16:00:00.000Z", level: 3698.5 });
    assert.deepEqual(overlayTimes(o), ["2026-12-04T02:00:00.000Z", "2026-12-03T16:00:00.000Z"]);
    assert.ok(!overlayPrices(o).includes(3722.2), "the protected level is never drawn");
    const labels = overlayLabels(o);
    assert.ok(labels.includes("H1 Order Block (supply) · strong") && labels.includes("H1 Demand Breaker · medium") && !labels.includes("invalidation"), labels.join(" | "));
    assert.ok(labels.includes("BOS") && !labels.includes("Premium"), "no dealing range without xauusd's structure_map range");
    const g = checkContentDraft({ text: `Education. Not financial advice. Chart by TradingView.\n${labels.join("\n")}`, chart: true, allowLevels: true });
    assert.ok(g.pass, JSON.stringify(g.failures));
    // the SVG: no arrow, no BUY/SELL; no separate invalidation line (the zone's edge shows it)
    const prices = overlayPrices(o);
    const from = Math.min(...prices) - 10, to = Math.max(...prices) + 10, h = 600;
    const geo = { pane: { x: 1, y: 1, w: 1000, h }, xLast: 700, xs: [640], ys: prices.map((p) => ((to - p) / (to - from)) * h), range: { from, to } };
    const svg = overlaySvg(o, geo);
    assert.doesNotMatch(svg, /marker-end|<marker|\b(BUY|SELL|entry|stop|target)\b/i);
    assert.doesNotMatch(svg, /stroke-dasharray="6 5"|invalidation/);
  }
  // the liquidity stays in the caption, never on the card
  for (const d of drafts) assert.equal("liquidity" in d.overlay, false, d.channel);
  // without the range or the event: no EQ, no marker; today's maps keep today's overlay
  const bare = structureOverlay({ ...A, structure: {} }, { charts: ["H1"] }, drafts[0].text);
  assert.ok(!("range" in bare) && !("event" in bare));
  assert.equal(structureOverlay({ ...A, zone_set: undefined }, { charts: ["H1"] }, drafts[0].text), null);
});

test("MA-M1 the empty-side and no-zone lines say zone, never area (owner 2026-12-11: supply zone / demand zone)", () => {
  const lines = [NO_CONFLUENCE_LINE, noSideLine("supply", "H1"), noSideLine("demand", "H4")];
  assert.equal(lines[0], "No supply or demand zone (order block, breaker or fair value gap) near price right now.");
  assert.equal(lines[1], "No supply zone (order block, breaker or fair value gap) above price on H1 right now.");
  assert.equal(lines[2], "No demand zone (order block, breaker or fair value gap) below price on H4 right now.");
  for (const s of lines) assert.doesNotMatch(s, /\barea\b/i);
  const empty = { ...CONF, zones: [], zones_by_chart: { H1: [], H4: [], D1: [] } };
  for (const channel of ["threads", "telegram"]) assert.doesNotMatch(chartMapText(empty, H1, { channel }), /(supply|demand) area/i, channel);
});
