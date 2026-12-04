// Structure first, older key levels as validation (owner 2026-12-04, through the orchestrator: "jangan bawa nama smc/ict
// di post. gunakan seperti di market structure supply/demand, Order Block, Demand/Supply Breaker. Area to watch
// premium/discount. Pada area tersebut baru validasi dengan info dari key level lama"): zones named by structure term and
// chart, grouped by premium and discount once xauusd marks them, one "Validation:" line per zone, never "SMC/ICT".
import test from "node:test";
import assert from "node:assert/strict";
import { chartMapText, keyLevelsText, zoneBasis, zoneLabel, zoneValidators, validationLine, noSideLine, NO_CONFLUENCE_LINE, ZONE_SET_CONFLUENCE } from "../src/analysis-drafts.mjs";
import { carouselSlides } from "../src/agent/carousel.mjs";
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
  assert.equal(zoneLabel({ basis: "sd_confirmed", tf: "1D", side: "supply" }), "D1 Supply (confirmed)");
  assert.equal(zoneLabel({ basis: "camarilla", tf: "4H", side: "supply" }), null);
});

test("MA2 no post says SMC or ICT: neutral lines, one-sided lines, grouped and fallback maps, the daily map, the carousel", () => {
  for (const s of [NO_CONFLUENCE_LINE, noSideLine("supply", "H1"), noSideLine("demand", "H4")]) assert.doesNotMatch(s, /SMC|ICT/);
  const empty = { ...CONF, zones: [], zones_by_chart: { H1: [], H4: [], D1: [] } };
  const onlyDemand = { ...CONF, zones_by_chart: { H1: [demand], H4: [], D1: [] } };
  for (const a of [CONF, PD, empty, onlyDemand]) for (const channel of CHANNELS) {
    for (const t of [chartMapText(a, H1, { channel }), keyLevelsText(a, { channel })]) {
      if (t == null) continue;
      assert.doesNotMatch(t, /SMC|ICT|smc|ict\b/, channel);
      assert.equal(guard(t).pass, true, `${channel}: ${JSON.stringify(guard(t).failures)}`);
    }
  }
  const slides = JSON.stringify(carouselSlides(PD, { now: NOW }) ?? []);
  assert.doesNotMatch(slides, /SMC|ICT/);
});

test("MA3 without pd: today's #151 layout, the new labels inside the zone line", () => {
  const t = chartMapText(CONF, H1, { channel: "telegram" });
  assert.match(t, /H1:\nStructure: down · last BOS down \(swing, 3 bars ago\)\n• Supply \(sell area\) 3712\.10–3715\.60 \(strong: H1 Order Block\)\n• Demand \(buy area\) 3690\.00–3693\.30 \(medium: H1 Demand Breaker\)/);
  assert.doesNotMatch(t, /Area to watch|Validation/);
});

test("MA4 with pd: grouped by area, supply under premium and demand under discount; equilibrium marked; validation under each zone", () => {
  const t = chartMapText(PD, H1, { channel: "telegram" });
  assert.match(t, new RegExp([
    "H1:",
    "Structure: down · last BOS down \\(swing, 3 bars ago\\)",
    "Area to watch: premium \\(supply\\)",
    "• H1 Order Block \\(supply\\) 3712\\.10–3715\\.60 \\(strong\\)",
    "Validation: EQH, swing high, Camarilla H4",
    "Area to watch: discount \\(demand\\)",
    "• H1 Demand Breaker 3690\\.00–3693\\.30 \\(medium, equilibrium\\)",
    "Validation: EQL"].join("\\n")));
  // an empty side keeps its area heading and says so
  const one = { ...PD, zones_by_chart: { H1: [PD.zones_by_chart.H1[0]], H4: [], D1: [] } };
  assert.match(chartMapText(one, H1, { channel: "telegram" }), /Area to watch: discount \(demand\)\nNo demand area \(order block or breaker\) below price on H1 right now\./);
});

test("MA5 validators: names only, at most four, no price-like number, no odd character", () => {
  assert.deepEqual(zoneValidators({ validators: ["EQH", " swing  high ", "Camarilla H4", "PDH", "Camarilla R3"] }), ["EQH", "swing high", "Camarilla H4", "PDH"]);
  assert.deepEqual(zoneValidators({ validators: ["level 3712.10", "R 3712", "<b>x</b>", "", 5, null, "EQH", "EQH"] }), ["EQH"]);
  assert.equal(validationLine({ validators: [] }), null);
  assert.equal(validationLine({}), null);
  // the fallback layout shows them too when xauusd gives them without pd
  const v = { ...CONF, zones_by_chart: { H1: [{ ...supply, validators: ["EQH"] }, demand], H4: [], D1: [] } };
  assert.match(chartMapText(v, H1, { channel: "telegram" }), /\(strong: H1 Order Block\)\nValidation: EQH\n• Demand/);
});

test("MA6 a short channel drops structure lines, then validation lines, then area headings, before any zone line", () => {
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
    // X's 280 characters never held four zones on a two-chart map (today's layout shows one); every other channel does
    if (channel === "x") assert.ok(zoneLines(t).length >= 1, t); else assert.equal(zoneLines(t).length, 4, `${channel}: every zone line kept\n${t}`);
    // validation lines go only once the structure lines are gone, area headings only after both
    if (/^Area to watch: /m.test(t) === false) assert.doesNotMatch(t, /^(Structure|Validation): /m, channel);
    if (/^Structure: /m.test(t)) assert.match(t, /^Validation: /m, `${channel}: structure kept means validation kept`);
    assert.equal(guard(t).pass, true, `${channel}: ${JSON.stringify(guard(t).failures)}`);
  }
  // X is the shortest: no structure, validation or area heading, zone lines only
  const x = chartMapText(big, two, { channel: "x" });
  assert.doesNotMatch(x, /^(Structure|Validation|Area to watch): /m);
});

test("MA7 a layout is kept only whole: never a validation line cut while a structure line stays", () => {
  for (const channel of CHANNELS) {
    const t = chartMapText(PD, H1, { channel });
    const validations = (t.match(/^Validation: /gm) ?? []).length;
    if (/^Structure: /m.test(t)) assert.equal(validations, 2, `${channel}\n${t}`);
    else assert.ok(validations === 2 || validations === 0, `${channel}\n${t}`);
  }
});
