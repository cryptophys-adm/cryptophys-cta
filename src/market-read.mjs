// The market read: xauusd's PublicProjection fields that describe what the chart did (material plan M2/M3, owner
// 2026-12-11 through the orchestrator: "cta content juga mengikuti sesuai update perubahan desain dan arsitektur
// sekarang"; "yang diubah di cta itu materi postingnya bukan visualnya"; "Setujui semua, sekaligus saat data siap").
// Bound to xauusd #971's shapes (the `public` surface of AL_INTEGRATION; head 904b4259): buyer shares 0–1, pools with
// `tf`, range and swing/internal structure on 15m and H1, R4 status "ok" the only reading. Every field is optional and
// feature-detected: without it every reader here returns null (or the input unchanged), so a
// post reads byte for byte as before until xauusd sends it. The fields, as requested of xauusd (R1–R6):
//   R1 structure_map.zones_by_chart[chart][i].volume { pattern, formation_buy_pct, retest_buy_pct, retest_holds,
//      retest_touches, rel_vol_ratio, source }, .sd_confirmed, .sd_sources[]
//   R2 structure_map.liquidity.pools[{ kind PDH|PDL|EQH|EQL|PWH|PWL, side, status intact|swept|reclaimed, touches,
//      swept_bars_ago, price }]
//   R3 structure_map.range[chart].pd_pct (0–100), .location (premium | discount | equilibrium)
//   R4 session.orb.{ london, new_york } { status, width_class compression|balanced|rotation, breakout { way, held,
//      invalidated, bars_ago } }
//   R5 amd { state ACCUMULATION|MANIPULATION|DISTRIBUTION|INVALIDATED (NONE, EXPIRED, INSUFFICIENT_DATA: no reading), direction, since_ms }
//   R6 structure[chart].swing_dir, .internal_dir
// Information only (AGENTS rule 3): what the chart did, never a call. No validator pass/fail, veto, guard, witness,
// boost, score, entry or target is read or written here, and no internal system name.

const PD = new Set(["premium", "discount", "equilibrium"]);
const DIR = Object.freeze({ up: "up", down: "down", range: "sideways" });
const VOLUME_PATTERN = Object.freeze({
  support_confluence: "support confluence", resistance_confluence: "resistance confluence",
  bullish_divergence: "bullish divergence", bearish_divergence: "bearish divergence"
});
const POOL_KINDS = new Set(["PDH", "PDL", "EQH", "EQL", "PWH", "PWL"]);
export const POOL_NAME = Object.freeze({ PDH: "Previous day high", PDL: "Previous day low", EQH: "Equal highs", EQL: "Equal lows", PWH: "Previous week high", PWL: "Previous week low" });
const POOL_STATUS = Object.freeze({ intact: "intact", swept: "swept", reclaimed: "swept, then reclaimed" });
const WIDTH = Object.freeze({ compression: "tight (compression)", balanced: "balanced", rotation: "wide (rotation)" });
const ORB_NAME = Object.freeze({ london: "London range", new_york: "New York range" });
// xauusd #971 sends the state upper-case; NONE, EXPIRED and INSUFFICIENT_DATA are no reading.
const AMD = Object.freeze({
  ACCUMULATION: "accumulation (a range building)",
  MANIPULATION: "manipulation (a sweep, no structure shift yet)",
  DISTRIBUTION: "distribution (the move away from the range)",
  INVALIDATED: "invalidated (the cycle broke)"
});
const ZONE_TYPE = Object.freeze({ "Order Block": "order block", Breaker: "breaker", "Fair Value Gap": "fair value gap" });
const CHARTS = ["15m", "H1", "H4", "D1"];
const num = (x) => (x === null || x === undefined || x === "" ? NaN : Number(x));
const pct = (x) => { const n = num(x); return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n) : null; };
// xauusd #971 sends the buyers' shares 0–1; the posts say a percent
const share = (x) => { const n = num(x); return Number.isFinite(n) && n >= 0 && n <= 1 ? Math.round(n * 100) : null; };
const agoText = (n) => (Number.isInteger(n) && n >= 0 ? (n === 0 ? "this bar" : `${n} bar${n === 1 ? "" : "s"} ago`) : null);

// ---- R3: where the price sits in the chart's range
/** Pure: { pct, location } of the price in the chart's dealing range, or null without `pd_pct`. */
export function rangeRead(analysis, chart) {
  const r = analysis?.structure_map?.range?.[chart];
  const p = pct(r?.pd_pct);
  if (p === null) return null;
  const location = PD.has(r?.location) ? r.location : PD.has(r?.pd_of_price) ? r.pd_of_price : p > 50 ? "premium" : p < 50 ? "discount" : "equilibrium";
  // xauusd clamps a price beyond the range to 0 or 100: said as the edge, not as a half
  return { pct: p, location, edge: p >= 100 ? "high" : p <= 0 ? "low" : null };
}
const edgeText = (r, of = "the range") => (r.edge === "high" ? `at or above ${of} high` : `at or below ${of} low`);
/** "discount half (32% of the range)", "at equilibrium (50% of the range)", "at or above the range high". */
export const rangeText = (r) => (!r ? null : r.edge ? edgeText(r) : `${r.location === "equilibrium" ? "at equilibrium" : `${r.location} half`} (${r.pct}% of the range)`);
/** "in the discount half (32% of the range)", "at equilibrium (50% of the range)", "at or above the range high". */
const rangePhrase = (r) => (!r.edge && r.location !== "equilibrium" ? `in the ${rangeText(r)}` : rangeText(r));
/** Pure: the map's range line under a chart's heading, "Range: discount half (32% of the range)", or null. */
export const rangeLine = (analysis, chart) => { const r = rangeRead(analysis, chart); return r ? `Range: ${rangeText(r)}` : null; };

// ---- R6: swing and internal structure
/** Pure: { swing, internal } directions ("up", "down", "sideways"), or null when xauusd gives neither. */
export function structureDirs(s) {
  const swing = DIR[s?.swing_dir] ?? null, internal = DIR[s?.internal_dir] ?? null;
  return swing || internal ? { swing, internal } : null;
}
/** "swing down, internal up", "swing up"; null without R6. */
export const dirsText = (d) => (d ? [d.swing ? `swing ${d.swing}` : null, d.internal ? `internal ${d.internal}` : null].filter(Boolean).join(", ") : null);

// ---- R1: a zone's volume read and supply-and-demand confirmation
/** Pure: the zone's volume read, normalised, or null (none given, or no volume behind it). */
export function zoneVolume(z) {
  const v = z?.volume;
  if (!v || typeof v !== "object" || v.source === "no_volume") return null;
  const pattern = VOLUME_PATTERN[v.pattern] ? v.pattern : null;
  const touches = Number.isInteger(v.retest_touches) && v.retest_touches > 0 ? v.retest_touches : null;
  const holds = typeof v.retest_holds === "boolean" && touches ? v.retest_holds : null;
  const ratio = num(v.rel_vol_ratio);
  const out = { pattern, formation_buy_pct: share(v.formation_buy_pct), retest_buy_pct: share(v.retest_buy_pct), retest_holds: holds, retest_touches: touches, rel_vol_ratio: Number.isFinite(ratio) && ratio > 0 && ratio < 100 ? ratio : null };
  return out.pattern || out.retest_holds !== null || out.formation_buy_pct !== null ? out : null;
}
const sdConfirmed = (z) => z?.sd_confirmed === true;
/** Pure: whether a zone carries any R1 field. */
export const zoneHasRead = (z) => sdConfirmed(z) || zoneVolume(z) !== null;
/**
 * Pure: why the zone is on the map, from its R1 fields, or null: "S&D-confirmed (2 sources) · volume: support
 * confluence, retest held". `detail`: also the buyers' share at formation and on the retest (the long form). The S&D
 * part is left out where the zone's name already says it.
 */
export function zoneWhy(z, { detail = false, named = "" } = {}) {
  const parts = [];
  if (sdConfirmed(z) && !/S&D/.test(named)) {
    const n = Array.isArray(z.sd_sources) ? z.sd_sources.filter((s) => typeof s === "string" && s.trim()).length : 0;
    parts.push(`S&D-confirmed${n >= 2 ? ` (${n} sources)` : ""}`);
  }
  const v = zoneVolume(z);
  if (v) {
    const bits = [v.pattern ? VOLUME_PATTERN[v.pattern] : null,
      v.retest_holds === true ? `retest held${v.retest_touches > 1 ? ` (${v.retest_touches} touches)` : ""}` : v.retest_holds === false ? "retest did not hold" : null];
    if (detail) {
      const shares = [v.formation_buy_pct !== null ? `buyers ${v.formation_buy_pct}% of the volume at formation` : null, v.retest_buy_pct !== null ? `${v.retest_buy_pct}% on the retest` : null].filter(Boolean);
      if (shares.length) bits.push(shares.join(", "));
    }
    const said = bits.filter(Boolean);
    if (said.length) parts.push(`volume: ${said.join(", ")}`);
  }
  return parts.length ? parts.join(" · ") : null;
}
/** Pure: a zone's rank from its R1 fields (higher first): S&D-confirmed, volume on its side, a retest that held. */
export function zoneScore(z, side) {
  const v = zoneVolume(z), s = side ?? z?.side;
  const aligned = v?.pattern && (s === "demand" ? ["support_confluence", "bullish_divergence"] : ["resistance_confluence", "bearish_divergence"]).includes(v.pattern);
  return (sdConfirmed(z) ? 2 : 0) + (aligned ? 2 : 0) + (v?.retest_holds === true ? 1 : 0) - (v?.retest_holds === false ? 1 : 0);
}
/** How far a chart's zone may sit from the price, in H1 ATRs, once R1 ranks the zones; D1 keeps its nearest a side. */
export const FAR_ATR = Object.freeze({ "15m": 3, H1: 3, H4: 10 });
/**
 * Pure: the zones ahead of the price once R1 is present on the chart (`list` all above or all below): the far ones
 * dropped (FAR_ATR × atr_h1; D1 the nearest only), the rest ranked by `zoneScore`, `perSide` kept, nearest first.
 * Without R1 on the chart, or without a price, the list as given.
 */
export function rankAhead(list, { chart, where, price, atr, perSide = 2, ranked = true } = {}) {
  const p = num(price);
  if (!ranked || !Array.isArray(list) || !list.length || !Number.isFinite(p)) return list;
  const dist = (z) => (where === "above" ? z.low - p : p - z.high);
  const a = num(atr), cap = FAR_ATR[chart];
  let keep = list.filter((z) => !(Number.isFinite(a) && a > 0 && cap && dist(z) > cap * a));
  if (chart === "D1") keep = [...keep].sort((x, y) => dist(x) - dist(y)).slice(0, 1);
  return [...keep].sort((x, y) => zoneScore(y, where === "above" ? "supply" : "demand") - zoneScore(x, where === "above" ? "supply" : "demand") || dist(x) - dist(y))
    .slice(0, perSide).sort((x, y) => dist(x) - dist(y));
}
/** Pure: whether any zone of the chart carries R1 (the map then ranks and trims its zones). */
export const chartHasRead = (analysis, chart) => (analysis?.structure_map?.zones_by_chart?.[chart] ?? []).some(zoneHasRead);

/** "H1 demand breaker", "H4 S&D-confirmed supply": a zone's plain name for one line of text. */
export function zoneTitle(z) {
  const chart = CHARTS.includes(z?.chart) ? z.chart : null, side = z?.side === "supply" || z?.side === "demand" ? z.side : null;
  if (z?.type === "Supply/Demand") return [chart, side ? `S&D-confirmed ${side}` : "S&D-confirmed zone"].filter(Boolean).join(" ");
  return [chart, side, ZONE_TYPE[z?.type] ?? "zone"].filter(Boolean).join(" ");
}
/** Pure: the structure_map zone that holds `price` (the given chart first, then H1, H4, D1), or null. */
export function zoneAt(analysis, price, { chart = null, low = price, high = price } = {}) {
  const lo = num(low), hi = num(high);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
  const by = analysis?.structure_map?.zones_by_chart ?? {};
  for (const c of [chart, "H1", "H4", "D1"].filter((x, i, a) => x && a.indexOf(x) === i)) {
    const z = (by[c] ?? []).find((x) => Number.isFinite(num(x?.low)) && Number.isFinite(num(x?.high)) && num(x.low) <= hi && num(x.high) >= lo);
    if (z) return { ...z, chart: z.chart ?? c };
  }
  return null;
}

// ---- R2: liquidity pools
/** Pure: xauusd's liquidity pools, readable ones only. */
export function liquidityPools(analysis) {
  const list = analysis?.structure_map?.liquidity?.pools;
  if (!Array.isArray(list)) return [];
  return list.filter((p) => POOL_KINDS.has(p?.kind) && POOL_STATUS[p?.status] && Number.isFinite(num(p?.price)) && num(p.price) > 0)
    .map((p) => ({ kind: p.kind, status: p.status, price: num(p.price), side: p.side === "above" || p.side === "below" ? p.side : null, swept_bars_ago: Number.isInteger(p.swept_bars_ago) ? p.swept_bars_ago : null }));
}
export const poolStatusText = (p) => POOL_STATUS[p?.status] ?? null;
/** "Previous day low swept, then reclaimed" */
export const poolText = (p) => `${POOL_NAME[p.kind]} ${poolStatusText(p)}`;
/** Pure: the previous day's high and low, "Previous day high intact · Previous day low swept, then reclaimed", or null. */
export function dayPoolsText(analysis) {
  const pools = liquidityPools(analysis);
  const out = ["PDH", "PDL"].map((k) => pools.find((p) => p.kind === k)).filter(Boolean).map(poolText);
  return out.length ? out.join(" · ") : null;
}

// ---- R4, R5: the session's opening ranges and the AMD cycle
/** "London range balanced, broke up and held"; null when xauusd gives nothing readable. */
export function orbText(key, o) {
  // only status "ok" is a reading (xauusd #971: range_incomplete, session_clock_mismatch, range_event, not_formed,
  // window_over, market_paused, or anything else: the line is left out, never guessed; orchestrator 2026-12-11)
  if (!o || typeof o !== "object" || o.status !== "ok") return null;
  const width = WIDTH[o.width_class] ?? null;
  const b = o.breakout && (o.breakout.way === "up" || o.breakout.way === "down") ? o.breakout : null;
  const move = b ? (b.invalidated === true ? `broke ${b.way}, then failed` : b.held === true ? `broke ${b.way} and held` : `broke ${b.way}`)
    : width ? "no breakout yet" : null;
  const said = [width, move].filter(Boolean);
  return said.length ? `${ORB_NAME[key]} ${said.join(", ")}` : null;
}
/** "AMD cycle: manipulation (a sweep, no structure shift yet)"; null for NONE, EXPIRED, INSUFFICIENT_DATA or nothing. */
export const amdText = (analysis) => (AMD[analysis?.amd?.state] ? `AMD cycle: ${AMD[analysis.amd.state]}` : null);
/** Pure: "London range balanced, broke up and held; New York range still forming" or null. */
export function sessionText(analysis) {
  const orb = analysis?.session?.orb;
  const out = ["london", "new_york"].map((k) => orbText(k, orb?.[k])).filter(Boolean);
  return out.length ? out.join("; ") : null;
}
/** Pure: the map's session line, "Session: London range …; New York range …. AMD cycle: …." or null. */
export function sessionLine(analysis) {
  const s = sessionText(analysis), a = amdText(analysis);
  if (!s && !a) return null;
  return [s ? `Session: ${s}.` : null, a ? `${a}.` : null].filter(Boolean).join(" ");
}

// ---- Short reads for captions, frames, recaps and patterns
/** Pure: one chart's short read, "discount half (32% of the range) · swing down", or null. */
export function chartRead(analysis, chart) {
  const r = rangeText(rangeRead(analysis, chart)), d = structureDirs(analysis?.structure?.[chart]);
  const out = [r, d?.swing ? `swing ${d.swing}` : null].filter(Boolean);
  return out.length ? out.join(" · ") : null;
}
/**
 * Pure: the read at the close, for the daily recap and the pattern recap: "D1 swing down, H1 in the discount half (32%
 * of the range). London range balanced, broke up and held. AMD cycle: distribution (…)." or null.
 */
export function closeRead(analysis) {
  // the swing of the highest chart xauusd gives it on (#971: 15m and H1 today)
  const sc = ["D1", "H4", "H1"].find((c) => structureDirs(analysis?.structure?.[c])?.swing), sw = sc ? structureDirs(analysis.structure[sc]).swing : null;
  const h1 = rangeRead(analysis, "H1");
  const first = [sw ? `${sc} swing ${sw}` : null, h1 ? `${sc === "H1" ? "" : "H1 "}${rangePhrase(h1)}` : null].filter(Boolean).join(", ");
  const s = sessionText(analysis), a = amdText(analysis);
  const out = [first ? `${first}.` : null, s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}.` : null, a ? `${a}.` : null].filter(Boolean);
  return out.length ? out.join(" ") : null;
}
/** Pure: whether the analysis carries any of R1–R6. */
export function hasRead(analysis) {
  if (!analysis || typeof analysis !== "object") return false;
  return CHARTS.some((c) => rangeRead(analysis, c) || structureDirs(analysis?.structure?.[c]) || chartHasRead(analysis, c))
    || liquidityPools(analysis).length > 0 || sessionText(analysis) !== null || amdText(analysis) !== null;
}
export { agoText };

// ---- Pattern and harmonic context (material plan M3)
/** The chart whose range and structure a pattern of `chart` is read against: M15 and lower on H1. */
export const readChart = (chart) => (["H1", "H4", "D1"].includes(chart) ? chart : "H1");
const article = (t) => `${/^[HM]/.test(t) ? "an" : "a"} ${t}`;
/** "the discount half of the H1 range (32%)", "the equilibrium of the H1 range (50%)" */
const rangeOf = (r, chart) => (r.edge ? edgeText(r, `the ${chart} range`) : `${r.location === "equilibrium" ? "at the equilibrium" : `in the ${r.location} half`} of the ${chart} range (${r.pct}%)`);
/**
 * Pure: the pattern post's context line, "Context: price in the discount half of the H1 range (32%); the projection sits
 * inside an H1 demand breaker." Null without R1–R6 (the zones xauusd sends today are already on the map, not repeated).
 */
export function patternContext(chart, analysis, projection = null) {
  if (!hasRead(analysis)) return null;
  // the pattern's own chart's range, else H1's (#971 gives the range on 15m and H1 only)
  const own = readChart(chart), c = rangeRead(analysis, own) ? own : "H1", r = rangeRead(analysis, c);
  const z = projection != null ? zoneAt(analysis, projection, { chart: c }) : null;
  const parts = [r ? `price ${rangeOf(r, c)}` : null, z ? `the projection sits inside ${article(zoneTitle(z))}` : null].filter(Boolean);
  return parts.length ? `Context: ${parts.join("; ")}.` : null;
}
/** Pure: " · inside an H4 demand order block" for a recap's line, or "" (no read, or no zone holds the projection). */
export function projectionZone(chart, analysis, projection) {
  if (projection == null || !hasRead(analysis)) return "";
  const z = zoneAt(analysis, projection, { chart: readChart(chart) });
  return z ? ` · inside ${article(zoneTitle(z))}` : "";
}
/** Pure: the recap's read line, "At the close: H1 discount half (32% of the range) · swing down · London range …", or null. */
export function recapRead(analysis) {
  if (!hasRead(analysis)) return null;
  const h1 = chartRead(analysis, "H1"), parts = [h1 ? `H1 ${h1}` : null, sessionText(analysis)].filter(Boolean);
  return parts.length ? `At the close: ${parts.join(" · ")}` : null;
}
/** Pure: the PRZ's overlap with a zone, "The PRZ overlaps an H1 demand order block (volume: support confluence).", or null. */
export function przZoneLine(chart, analysis, low, high) {
  if (!hasRead(analysis)) return null;
  const z = zoneAt(analysis, null, { chart: readChart(chart), low, high });
  if (!z) return null;
  const why = zoneWhy(z, { named: zoneTitle(z) });
  return `The PRZ overlaps ${article(zoneTitle(z))}${why ? ` (${why})` : ""}.`;
}
/** Pure: the nearest pool beyond the PRZ, "Liquidity below the PRZ: Previous day low 3650.00 (intact).", or null. */
export function przPoolLine(analysis, { low, high, below = true }) {
  const lo = num(low), hi = num(high);
  const list = liquidityPools(analysis).filter((p) => (below ? p.price < lo : p.price > hi)).sort((a, b) => (below ? b.price - a.price : a.price - b.price));
  const p = list[0];
  return p ? `Liquidity ${below ? "below" : "above"} the PRZ: ${POOL_NAME[p.kind]} ${p.price.toFixed(2)} (${poolStatusText(p)}).` : null;
}
