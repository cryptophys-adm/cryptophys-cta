// The chart's market structure on its key-level map (owner 2026-12-04: "kenapa tidak ada market structure di key
// level ?"): one line under each chart's heading from xauusd's analysis.structure[chart], a description only.
import test from "node:test";
import assert from "node:assert/strict";
import { chartMapText, structureLine, ZONE_SET_CONFLUENCE } from "../src/analysis-drafts.mjs";
import { checkContentDraft } from "../src/guardian.mjs";

const CLOSE = "2026-12-04T05:00:00.000Z";
const NOW = Date.parse("2026-12-04T05:09:00Z");
const guard = (text) => checkContentDraft({ text, chart: false, decisionTimes: [], allowLevels: true, now: NOW });
const zone = (role, low, high, metrics) => ({ role, low, high, strength: "strong", metrics });
const BASE = {
  at: "2026-12-04T05:09:00Z", price: 3700.4, closed: { D1: "2026-12-03T22:00:00.000Z", H4: CLOSE, H1: CLOSE },
  zones: [],
  zones_by_chart: {
    H1: [zone("supply", 3712.1, 3715.6, ["1H swing high"]), zone("demand", 3690, 3693.3, ["1H swing low"])],
    H4: [zone("supply", 3730, 3734.5, ["4H Camarilla H4"]), zone("demand", 3670, 3674, ["4H pivot"])],
    D1: [zone("supply", 3760, 3765, ["daily pivot R1"])]
  }
};
const H1 = { charts: ["H1"], closed: CLOSE };
const CHANNELS = ["threads", "telegram", "instagram", "x", "youtube", "tiktok"];

test("MS1 structureLine: trend and label, the event when xauusd gives it, nothing without a readable trend or event", () => {
  assert.equal(structureLine({ trend: "up", label: "HH/HL" }), "Structure: up (HH/HL)");
  assert.equal(structureLine({ trend: "range", label: null }), "Structure: sideways");
  assert.equal(structureLine({ trend: "down", label: "LH/LL", event: { kind: "BOS", dir: "down", tier: "swing", bars_ago: 3 } }), "Structure: down · last BOS down (swing, 3 bars ago)");
  assert.equal(structureLine({ trend: null, event: { kind: "CHoCH", dir: "up", tier: "internal", bars_ago: 1 } }), "Structure: last CHoCH up (internal, 1 bar ago)");
  assert.equal(structureLine({ trend: "up", event: { kind: "CHoCH+", dir: "up", bars_ago: 0 } }), "Structure: up · last CHoCH+ up (this bar)");
  // unreadable: no line, and an unknown event is ignored (the trend alone)
  for (const s of [null, undefined, {}, { trend: null, label: "BOS" }, { trend: "sideways" }, "up"]) assert.equal(structureLine(s), null, JSON.stringify(s));
  assert.equal(structureLine({ trend: "up", label: "HH/HL", event: { kind: "SWEEP", dir: "up" } }), "Structure: up (HH/HL)");
  assert.equal(structureLine({ trend: "up", label: "<script>" }), "Structure: up");
  // xauusd's final shape (kYjx, 2026-12-04): every label it gives, and protected_level never printed (a protected swing
  // reads as a stop reference: rule 3)
  for (const label of ["HH/HL", "LH/LL", "HH/LL", "LH/HL"]) assert.equal(structureLine({ trend: "range", label }), `Structure: sideways (${label})`);
  const withLevel = structureLine({ trend: "up", label: "HH/HL", event: { kind: "BOS", dir: "up", tier: "swing", bars_ago: 0, protected_level: 3650.25 } });
  assert.equal(withLevel, "Structure: up · last BOS up (swing, this bar)");
  assert.doesNotMatch(withLevel, /3650/);
});

test("MS2 structure present: one line under the chart's heading, before its zones; passes the guardian on every channel", () => {
  const a = { ...BASE, structure: { H1: { trend: "up", label: "HH/HL" }, H4: { trend: "down", label: "LH/LL" } } };
  const t = chartMapText(a, H1, { channel: "telegram" });
  assert.match(t, /H1:\nStructure: up \(HH\/HL\)\n• Supply \(sell area\) 3712\.10–3715\.60/);
  assert.doesNotMatch(t, /down \(LH\/LL\)/, "only the map's own charts");
  const merged = chartMapText(a, { charts: ["H4", "H1"], closed: CLOSE }, { channel: "telegram" });
  assert.match(merged, /H4:\nStructure: down \(LH\/LL\)\n• Supply/);
  assert.match(merged, /H1:\nStructure: up \(HH\/HL\)\n• Supply/);
  for (const channel of CHANNELS) {
    const x = chartMapText(a, H1, { channel });
    assert.equal(guard(x).pass, true, `${channel}: ${JSON.stringify(guard(x).failures)}`);
    assert.doesNotMatch(x, /\b(buy now|sell now|entry|stop loss|take profit|target|bullish|bearish)\b/i, channel);
  }
});

test("MS3 structure absent (and D1 missing, as xauusd gives it today): the map is as before, byte for byte", () => {
  const today = { ...BASE, structure: { H4: { trend: "down", label: "LH/LL" }, H1: { trend: "up", label: "HH/HL" }, "15m": { trend: "up", label: "HH/HL" } } };
  const none = { ...BASE };
  delete none.structure;
  const d1 = { charts: ["D1"], closed: BASE.closed.D1 };
  for (const channel of CHANNELS) {
    // D1 has no structure from xauusd yet: no line
    assert.equal(chartMapText(today, d1, { channel }), chartMapText(none, d1, { channel }), channel);
    assert.doesNotMatch(chartMapText(today, d1, { channel }), /Structure/, channel);
    assert.doesNotMatch(chartMapText(none, H1, { channel }), /Structure/, channel);
    assert.equal(chartMapText({ ...BASE, structure: { H1: { trend: null, label: null } } }, H1, { channel }), chartMapText(none, H1, { channel }), channel);
  }
  // with D1's structure once xauusd adds it
  assert.match(chartMapText({ ...today, structure: { ...today.structure, D1: { trend: "up", label: "HH/HL", event: { kind: "BOS", dir: "up", tier: "swing", bars_ago: 2 } } } }, d1, { channel: "telegram" }),
    /D1:\nStructure: up · last BOS up \(swing, 2 bars ago\)\n• Supply/);
});

test("MS4 event present: the last BOS or CHoCH, and an empty confluence chart keeps its structure", () => {
  const a = { ...BASE, structure: { H1: { trend: "down", label: "LH/LL", event: { kind: "CHoCH", dir: "down", tier: "internal", bars_ago: 1 } } } };
  const t = chartMapText(a, H1, { channel: "telegram" });
  assert.match(t, /H1:\nStructure: down · last CHoCH down \(internal, 1 bar ago\)\n• Supply/);
  assert.equal(guard(t).pass, true);
  const empty = { ...a, zone_set: ZONE_SET_CONFLUENCE, zones_by_chart: { H1: [], H4: [], D1: [] } };
  const e = chartMapText(empty, H1, { channel: "telegram" });
  assert.match(e, /H1:\nStructure: down · last CHoCH down \(internal, 1 bar ago\)\n\nNo supply or demand area \(order block, breaker or fair value gap\) near price right now\./);
  assert.equal(guard(e).pass, true);
});

test("MS5 a channel short of room drops the structure lines before any zone line", () => {
  const long = (n) => Array.from({ length: n }, (_, i) => `metric ${i}`);
  const a = { ...BASE, structure: { H4: { trend: "down", label: "LH/LL", event: { kind: "BOS", dir: "down", tier: "swing", bars_ago: 12 } }, H1: { trend: "up", label: "HH/HL", event: { kind: "CHoCH", dir: "up", tier: "internal", bars_ago: 2 } }, D1: { trend: "up", label: "HH/HL" } },
    zones_by_chart: { H1: [zone("supply", 3712.1, 3715.6, long(3)), zone("demand", 3690, 3693.3, long(3))], H4: [zone("supply", 3730, 3734.5, long(3)), zone("demand", 3670, 3674, long(3))], D1: [zone("supply", 3760, 3765, long(3)), zone("demand", 3640, 3645, long(3))] } };
  const none = { ...a, structure: {} };
  const m = { charts: ["D1", "H4", "H1"], closed: CLOSE };
  const zoneLines = (t) => (t ?? "").split("\n").filter((l) => /^• /.test(l));
  let dropped = 0;
  for (const channel of CHANNELS) {
    const t = chartMapText(a, m, { channel }), bare = chartMapText(none, m, { channel });
    assert.deepEqual(zoneLines(t), zoneLines(bare), `${channel}: the zone lines the map keeps without structure`);
    if (!/Structure/.test(t)) dropped += 1;
  }
  assert.ok(dropped >= 1, "at least one short channel (X) dropped the structure lines");
  assert.match(chartMapText(a, m, { channel: "telegram" }), /Structure: up · last CHoCH up/, "a channel with room keeps them");
});
