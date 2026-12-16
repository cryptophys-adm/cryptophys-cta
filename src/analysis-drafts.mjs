// Real-time analysis drafts (owner 2026-11-14 for the Threads account xauusd-ai-cta: "fokus pada hasil analytics
// dan key level. Tidak boleh ada advices buy/sell, kecuali info buy/sell zone"; "Real-time, hanya analisa").
// From the AI Worker's public analysis (src/public-analysis.mjs) only, in fixed English templates (owner 2026-11-15:
// "Semua content in english"; no model writes public text):
//   - the key-level map per chart at each H1, H4 and D1 close, merged when they close together (chartMapText below, from
//     xauusd KM1's zones_by_chart; owner 2026-11-25); before KM1, once a weekday at 06:09 UTC (13:09 WIB, before London): the demand zones ("buy area")
//     and supply zones ("sell area") as information, the price when read, the structure per chart;
//   - a pattern post when an M15, H1, H4 or D1 pattern is confirmed (its breakout; M15 since 2026-11-27, owner "tambah
//     content per 1h jika ada pattern 15m confirmed juga diposting", read at the hourly run, no daily cap); the scheduled
//     run drafts confirmed ones only
//     (owner 2026-11-25: "Only confirmed"), while Create still offers an H4 or D1 pattern forming to a person:
//     its name (no catalogue reference: owner 2026-11-15), its lines, what undoes it, the measured projection as analysis.
// Never the system's decision, an entry, a stop, a take profit or BUY/SELL as a signal: the content guardian's
// signal_words rule refuses them. Price levels are allowed here (allowLevels): they are the analysis itself.
// Each draft also carries its `overlay`: the numbers the Instagram card draws on TradingView's chart (src/card.mjs).
import { IG_CHANNEL, igMapAllowed } from "./ig-budget.mjs";
import { structureDirs, dirsText, zoneWhy, rankAhead, chartHasRead, rangeLine, sessionLine, liquidityPools, poolStatusText, POOL_NAME, patternContext, projectionZone, recapRead, readChart } from "./market-read.mjs";
/** The market read of a reading (material plan M3): the fast pass keeps it under `read`; a full analysis() is its own. */
const readOf = (analysis) => analysis?.read ?? analysis;
import { checkContentDraft, saneProjection, PROJECTION_MAX_SHARE } from "./guardian.mjs";
import { dateId, clock12, SHORT_DISCLAIMER, CHART_CREDIT } from "./drafts.mjs";
import { CHANNELS, TEXT_LIMITS, initialStatus } from "./channels.mjs";

export const ANALYSIS_DISCLAIMER = "Educational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.";
export { HASHTAGS as ANALYSIS_HASHTAGS } from "./channels.mjs";
import { HASHTAGS as ANALYSIS_HASHTAGS } from "./channels.mjs";
/** At most this many pattern drafts a day per channel (the queue stays readable; each still needs approval). */
export const MAX_PATTERN_DRAFTS_PER_DAY = 4;
const TREND_ID = { up: "up", down: "down", range: "sideways" };
const STRENGTH_ID = { strong: "strong", moderate: "moderate", medium: "medium", weak: "weak" };
const f2 = (x) => (Number.isFinite(Number(x)) ? Number(x).toFixed(2) : "?");
/**
 * A zone's price range as posts show it: "low–high", or one price when both round to the same two decimals (owner
 * 2026-11-25: "1. Yes" to showing a zero-width zone as a single price; rendering only, the data is xauusd's).
 */
export const zoneRange = (low, high) => (f2(low) === f2(high) ? f2(low) : `${f2(low)}–${f2(high)}`);
/** "an H4", "a D1". */
const an = (chart) => `${/^[HM]/.test(String(chart)) ? "an" : "a"} ${chart}`;

/**
 * The closing block of an analysis post, one for every kind: a blank line, TradingView's credit where the post is the
 * card (`chart`; Instagram, YouTube and TikTok always), the disclaimer (X: the short one) and the hashtag line.
 */
export function closingLines(channel, { chart = false } = {}) {
  return ["", ...(chart || ["instagram", "youtube", "tiktok"].includes(channel) ? [CHART_CREDIT] : []), channel === "x" ? SHORT_DISCLAIMER : ANALYSIS_DISCLAIMER, ...[ANALYSIS_HASHTAGS[channel] ?? ""].filter(Boolean)];
}

export function finish(lines, channel, { chart = false } = {}) {
  // X: the short disclaimer, so the analysis keeps its lines within 280 characters.
  // Instagram, YouTube, TikTok: the post is the card (or its video) with TradingView's chart, so the caption names it
  // (the guardian's attribution); `chart`: every channel names it (a carousel of chart cards).
  const tail = closingLines(channel, { chart });
  const max = TEXT_LIMITS[channel] ?? 500;
  // Too long: drop body lines from the end (never the title or the disclaimer).
  let body = [...lines];
  const cut = body.length;
  while (body.length > 1 && [...body, ...tail].join("\n").length > max) body.pop();
  // No blank line left over where a dropped line was, and no heading ("H4:", "Zones ahead, above price:") left with
  // every line under it cut (orchestrator 2026-12-08: the Threads top-down carousel ended on an empty "H4:").
  const trimmed = body.length < cut;
  for (;;) {
    while (body.length > 1 && body.at(-1) === "") body.pop();
    if (trimmed && body.length > 1 && /:$/.test(body.at(-1))) body.pop(); else break;
  }
  const text = [...body, ...tail].join("\n");
  return text.length <= max ? text : null;
}

/**
 * How many of a zone's metric names each channel shows (owner 2026-11-15: "tidak perlu dicantumkan sumber playbook,
 * cukup nama metrics sumbernya"): the names, not a count; fewer where the text limit is short.
 */
export const METRICS_PER_ZONE = Object.freeze({ threads: 1, instagram: 3, x: 0, telegram: 3, youtube: 3, tiktok: 3 });
// ---- KEY_LEVEL_SET smc_ict (xauusd #864; orchestrator 2026-12-04: the owner wants only SMC/ICT supply and demand key
// levels in posts and charts once KEY_LEVEL_SET is "smc_ict"). Under it, xauusd's public analysis carries
// `key_level_set: "smc_ict"`, each zone's basis (ob | breaker | fvg | sd_confirmed), tf (15m | 1H | 4H | 1D) and side
// (demand | supply), and `liquidity_targets` (EQH, EQL, PDH, PDL, PWH, PWL; low, high, tf, side above | below): levels
// to watch, never an entry reference. Without the field every post and card is what it was, byte for byte.
// The SMC/ICT confluence filter under KEY_LEVEL_SET "record" (owner 2026-12-04, through the orchestrator: "cta post juga
// pakai filter supply/demmand yang bertemu smc/ict"): xauusd's zones are then only the Key Level candidates that overlap
// an SMC/ICT zone (order block, breaker, FVG, confirmed supply or demand), each with its basis, tf and side, and the
// analysis says so with `zone_set: "smc_ict_confluence"`. The posts word them as under smc_ict; liquidity only if given.
export const ZONE_SET_CONFLUENCE = "smc_ict_confluence";
/** Whether xauusd filtered the zones to SMC/ICT confluence (an empty list then means none near the price, not unread). */
export const smcConfluence = (analysis) => analysis?.zone_set === ZONE_SET_CONFLUENCE;
/** Whether the zones are worded by their SMC/ICT basis: xauusd's SMC/ICT set, or its confluence filter. */
export const smcIct = (analysis) => analysis?.key_level_set === "smc_ict" || smcConfluence(analysis);
// The posts never name SMC/ICT (owner 2026-12-04, through the orchestrator: "jangan bawa nama smc/ict di post. gunakan
// seperti di market structure supply/demand, Order Block, Demand/Supply Breaker"): each zone is named by its structure
// term and chart, and the neutral lines say what is missing in the same words.
/** A map's line when the confluence filter leaves no supply or demand near the price: no level list then. */
export const NO_CONFLUENCE_LINE = "No supply or demand zone (order block, breaker or fair value gap) near price right now.";
const noConfluenceOn = (charts) => `No supply or demand zone (order block, breaker or fair value gap) near price on ${charts.join(", ")} right now.`;
/** A chart with zones on one side only: the line for the other side. */
export const noSideLine = (side, chart) => side === "supply"
  ? `No supply zone (order block, breaker or fair value gap) above price on ${chart} right now.`
  : `No demand zone (order block, breaker or fair value gap) below price on ${chart} right now.`;
/** A zone's basis in words: what the zone is, not how to trade it. */
export const BASIS_NAME = Object.freeze({ ob: "Order Block", breaker: "Breaker", fvg: "Fair Value Gap" });
/** xauusd's chart names as the posts write them (the map's "H1:", "H4:", "D1:"). */
const TF_LABEL = Object.freeze({ "15m": "15m", "1H": "H1", "4H": "H4", "1D": "D1" });
const zoneSide = (z) => z?.side === "demand" || z?.side === "supply" ? z.side : z?.role === "demand" || z?.role === "supply" ? z.role : null;
const capital = (w) => w.charAt(0).toUpperCase() + w.slice(1);
const withTf = (z, name) => { const tf = TF_LABEL[z?.tf]; return tf ? `${tf} ${name}` : name; };
/**
 * Pure: a zone's basis in structure terms, "H4 Order Block", "H4 Demand Breaker", "H1 Fair Value Gap", "D1 Demand
 * (confirmed)", or null when the zone has no basis xauusd names (today's zones). The side only where it is the name.
 */
export function zoneBasis(z) {
  const side = zoneSide(z);
  const name = z?.basis === "breaker" ? (side ? `${capital(side)} Breaker` : BASIS_NAME.breaker)
    : z?.basis === "sd_confirmed" ? (side ? `S&D-confirmed ${side}` : null)
    : BASIS_NAME[z?.basis] ?? null;
  return name ? withTf(z, name) : null;
}
/**
 * Pure: a zone's label on a map grouped by area, "H1 Order Block (supply)", "H1 Fair Value Gap (demand)", "H4 Demand
 * Breaker", "D1 Supply (confirmed)"; null without a named basis.
 */
export function zoneLabel(z) {
  const basis = zoneBasis(z), side = zoneSide(z);
  if (!basis) return null;
  return (z.basis === "ob" || z.basis === "fvg") && side ? `${basis} (${side})` : basis;
}
// Premium and discount (owner 2026-12-04: "Area to watch premium/discount. Pada area tersebut baru validasi dengan info
// dari key level lama"; then "tidak perlu pakai kata validation, zone atau harga harus tetap ditampilkan seperti versi
// sebelumnya"): xauusd marks each zone's place in the dealing range (`pd`: premium | discount | equilibrium) and the older
// key levels that agree with it (`validators`: names such as "EQH", "swing high", "Camarilla H4"). The names go inline
// in the zone line's parentheses after its structure term, names only, never a price.
export const PD_AREAS = Object.freeze(["premium", "discount", "equilibrium"]);
const AREA_OF = Object.freeze({ supply: "premium", demand: "discount" });
export const VALIDATORS_PER_ZONE = 4;
/** Pure: a zone's validator names, at most `max` (four), or [] (names only: no price-like number, no odd character). */
export function zoneValidators(z, max = VALIDATORS_PER_ZONE) {
  const list = Array.isArray(z?.validators) ? z.validators : [];
  const out = [];
  for (const v of list) {
    if (out.length >= max) break;
    const n = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
    // "EQH", "swing high", "daily Camarilla H4", "1H EQH": a name, never a price (no two digits in a row, no decimal)
    if (!/^[A-Za-z0-9][A-Za-z0-9 /().+-]{0,29}$/.test(n) || !/[A-Za-z]{2}/.test(n) || /\d{2,}|\d[.,]\d/.test(n) || out.includes(n)) continue;
    out.push(n);
  }
  return out;
}
/** A liquidity level's kind in words. */
export const LIQUIDITY_NAME = Object.freeze({ EQH: "Equal highs", EQL: "Equal lows", PDH: "Previous day high", PDL: "Previous day low", PWH: "Previous week high", PWL: "Previous week low" });
/**
 * Pure: the liquidity levels a map shows (smc_ict only): the nearest above the price and the nearest below, `perSide`
 * of each, above first (highest first) then below; [] without the set or without a readable level.
 */
// A pool of highs is liquidity above the price, a pool of lows below it: one on the other side was already taken
// (owner 2026-12-04, "Apa yang salah ?", on the 16:00 H1 map: a previous-week high and an equal-highs pool printed
// "(below price)"). Such a level is never printed, nor one whose band is not on its side of the price when read.
const HIGH_SIDE = new Set(["EQH", "PDH", "PWH"]), LOW_SIDE = new Set(["EQL", "PDL", "PWL"]);
const untaken = (l, price) => {
  if ((HIGH_SIDE.has(l.kind) && l.side !== "above") || (LOW_SIDE.has(l.kind) && l.side !== "below")) return false;
  if (!Number.isFinite(price)) return true;
  return l.side === "above" ? Number(l.low) > price : Number(l.high) < price;
};
export function mapLiquidity(analysis, { perSide = 1 } = {}) {
  if (!smcIct(analysis)) return [];
  const price = analysis.price == null ? NaN : Number(analysis.price);
  const list = (Array.isArray(analysis.liquidity_targets) ? analysis.liquidity_targets : [])
    .filter((l) => LIQUIDITY_NAME[l?.kind] && (l.side === "above" || l.side === "below") && Number.isFinite(Number(l.low)) && Number.isFinite(Number(l.high)) && Number(l.low) > 0 && Number(l.high) >= Number(l.low))
    .filter((l) => untaken(l, price));
  const above = list.filter((l) => l.side === "above").sort((a, b) => a.low - b.low).slice(0, perSide).sort((a, b) => b.high - a.high);
  const below = list.filter((l) => l.side === "below").sort((a, b) => b.high - a.high).slice(0, perSide);
  return [...above, ...below];
}
/** "• Previous day high 3712.40 (above price)". */
export const liquidityLine = (l) => `• ${LIQUIDITY_NAME[l.kind]} ${zoneRange(l.low, l.high)} (${l.side} price)`;
/** The liquidity block of a map: a blank line, its heading and its lines; [] when there is none. */
const liquidityBlock = (analysis, perSide) => {
  const list = mapLiquidity(analysis, { perSide });
  return list.length ? ["", "Liquidity to watch (levels, not trade objectives):", ...list.map(liquidityLine)] : [];
};

/** "• 3898.00–3902.40 (strong: 4H Camarilla H4, daily pivot)"; under smc_ict, "• 3898.00–3902.40 (strong: H4 Order Block)". */
export function zoneLine(z, { channel = "threads", smc = false, names: max = VALIDATORS_PER_ZONE } = {}) {
  const basis = smc ? zoneBasis(z) : null;
  // the older key levels that agree with the zone, inline after its structure term: "(strong: H4 Order Block · EQH)"
  const v = basis ? zoneValidators(z, max) : [];
  const names = basis ? [`${basis}${v.length ? ` · ${v.join(", ")}` : ""}`] : (Array.isArray(z.metrics) ? z.metrics : []).filter((n) => typeof n === "string" && n.trim()).slice(0, METRICS_PER_ZONE[channel] ?? 2);
  const strength = STRENGTH_ID[z.strength] ?? null;
  const meta = strength && names.length ? `${strength}: ${names.join(", ")}` : strength ?? names.join(", ");
  return `• ${zoneRange(z.low, z.high)}${meta ? ` (${meta})` : ""}`;
}

/** Pure: the key-level map text for one channel, or null when there is no zone. */
export function keyLevelsText(analysis, { channel = "threads" } = {}) {
  const zones = analysis?.zones ?? [];
  const supply = zones.filter((z) => z.role === "supply").slice(-3);
  const demand = zones.filter((z) => z.role === "demand").slice(0, 3);
  const none = !supply.length && !demand.length;
  if (none && !smcConfluence(analysis)) return null;
  const lines = [`Education · XAUUSD key-level map · ${dateId(analysis.at)} ${clock12(analysis.at)} UTC`];
  if (analysis.price != null) lines.push(`Price when read: ${f2(analysis.price)}`);
  const line = (z) => zoneLine(z, { channel, smc: smcIct(analysis) });
  if (supply.length) lines.push("", "Supply zones:", ...supply.map(line));
  const at = zones.find((z) => z.role === "at_price");
  if (at) lines.push("", `Price is inside the zone ${zoneRange(at.low, at.high)}.`);
  if (demand.length) lines.push("", "Demand zones:", ...demand.map(line));
  if (none) lines.push("", NO_CONFLUENCE_LINE);
  const st = Object.entries(analysis.structure ?? {}).filter(([, s]) => s.trend).map(([c, s]) => `${c} ${TREND_ID[s.trend] ?? s.trend}${s.label ? ` (${s.label})` : ""}`);
  if (st.length) lines.push("", `Structure: ${st.join(" · ")}`);
  lines.push(...liquidityBlock(analysis, 2));
  return finish(lines, channel);
}

// ---- Key-level maps per chart (owner 2026-11-25: "pull keymap dari xauusd per 1h dan 4h dan 1D"; "Jika waktunya sama
// berarti digabung"). From PublicProjection.analysis().zones_by_chart and .closed (xauusd KM1): each chart's map is
// posted once per new close of that chart, and the charts that closed at the same time share one post. A close older than
// MAP_FRESH_MINUTES is not posted (no catch-up after a pause). Without zones_by_chart the daily map of 06:09 UTC stays.
export const MAP_CHARTS = Object.freeze(["D1", "H4", "H1"]);
export const MAP_FRESH_MINUTES = 70;
// Always the full "YYYYMMDDTHHMMSSZ" (orchestrator review of #87: one width, so ids compare as times).
const compactIso = (iso) => { const t = Date.parse(String(iso)); return (Number.isFinite(t) ? new Date(t).toISOString() : String(iso)).replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z"); };
/** A chart map's draft id: "levels:H4+H1:20261125T0400Z:threads". */
export const chartMapId = (charts, closed, channel) => `levels:${charts.join("+")}:${compactIso(closed)}:${channel}`;
/**
 * The charts and close a chart map's id names, or null for another id: `closed` in the full six-digit form (an older
 * "T0900Z" reads as "T090000Z") and `at`, the close as milliseconds, for comparing.
 */
export function chartsOfId(id) {
  const m = /^levels:((?:D1|H4|H1)(?:\+(?:D1|H4|H1))*):(\d{8})T(\d{4}|\d{6})Z:/.exec(String(id ?? ""));
  if (!m) return null;
  const hms = m[3].length === 4 ? `${m[3]}00` : m[3];
  const at = Date.UTC(+m[2].slice(0, 4), +m[2].slice(4, 6) - 1, +m[2].slice(6, 8), +hms.slice(0, 2), +hms.slice(2, 4), +hms.slice(4, 6));
  return { charts: m[1].split("+"), closed: `${m[2]}T${hms}Z`, at };
}
/**
 * The chart maps due now: for each chart with a fresh close not posted yet (`known`: the levels draft ids), grouped by
 * close, so charts that closed together go out as one post. Largest chart first within a post.
 */
export function dueChartMaps(analysis, { now = Date.now(), known = new Set() } = {}) {
  const byChart = analysis?.zones_by_chart, closed = analysis?.closed;
  if (!byChart || !closed) return [];
  const posted = new Set();
  for (const id of known) { const c = chartsOfId(id); if (c) for (const ch of c.charts) posted.add(`${ch}@${c.closed}`); }
  const groups = new Map();
  for (const chart of MAP_CHARTS) {
    const at = closed[chart], t = Date.parse(at ?? "");
    if (!Number.isFinite(t) || now - t > MAP_FRESH_MINUTES * 60_000 || t > now + 60_000) continue;
    if (posted.has(`${chart}@${compactIso(new Date(t).toISOString())}`)) continue;
    // Under the confluence filter a chart read with no zone still has its map (it says none meets confluence); a chart
    // xauusd did not give at all has none.
    const smHas = hasStructureMap(analysis) && (analysis.structure_map.zones_by_chart[chart] ?? []).length > 0;
    if (!smHas && !(byChart[chart] ?? []).length && !(smcConfluence(analysis) && Array.isArray(byChart[chart]))) continue;
    const key = new Date(t).toISOString();
    groups.set(key, [...(groups.get(key) ?? []), chart]);
  }
  return [...groups.entries()].map(([closedAt, charts]) => ({ charts, closed: closedAt }));
}
/** One chart's zones for a map: the nearest above and below the price, candidates first, `perSide` of each. */
export function mapZones(zones, price, perSide) {
  const list = (zones ?? []).filter((z) => Number.isFinite(Number(z.low)) && Number.isFinite(Number(z.high)));
  const rank = (a, b) => (b.candidate === true) - (a.candidate === true);
  const p = Number(price);
  const supply = list.filter((z) => z.role === "supply").sort((a, b) => rank(a, b) || (Number.isFinite(p) ? Math.abs(a.low - p) - Math.abs(b.low - p) : a.low - b.low)).slice(0, perSide);
  const demand = list.filter((z) => z.role === "demand").sort((a, b) => rank(a, b) || (Number.isFinite(p) ? Math.abs(a.high - p) - Math.abs(b.high - p) : b.high - a.high)).slice(0, perSide);
  return { supply: supply.sort((a, b) => b.low - a.low), demand: demand.sort((a, b) => b.high - a.high) };
}
// ---- The chart's market structure on its map (owner 2026-12-04: "kenapa tidak ada market structure di key level ?"):
// xauusd's analysis.structure[chart] ({ trend up | down | range, label "HH/HL"…, and, when xauusd gives it, event
// { kind BOS | CHoCH | CHoCH+, dir up | down, tier internal | swing, bars_ago } }) as one line under the chart's heading.
// A description of what the chart did, never a call: no bias, BUY/SELL, entry, stop or target. A chart without a
// readable trend or event has no line. The event's optional protected_level (the leg's protected swing) is never printed:
// it reads as a stop reference (rule 3). xauusd reports a CHoCH+ as "CHoCH" (kYjx 2026-12-04); both are accepted.
const EVENT_KINDS = new Set(["BOS", "CHoCH", "CHoCH+"]);
const EVENT_TIERS = new Set(["internal", "swing"]);
/** Pure: "Structure: up (HH/HL)", "Structure: up · last BOS up (swing, 3 bars ago)", or null. */
export function structureLine(s) {
  if (!s || typeof s !== "object") return null;
  // R6 (material plan M2): with xauusd's swing_dir / internal_dir, "swing down, internal up" in place of the one trend
  const dirs = structureDirs(s), trend = dirs ? dirsText(dirs) : TREND_ID[s.trend] ?? null;
  const e = s.event && EVENT_KINDS.has(s.event.kind) && (s.event.dir === "up" || s.event.dir === "down") ? s.event : null;
  const label = typeof s.label === "string" && /^[A-Za-z/+ -]{1,20}$/.test(s.label.trim()) ? s.label.trim() : null;
  if (!trend && !e) return null;
  if (!e) return `Structure: ${trend}${label ? ` (${label})` : ""}`;
  const ago = Number.isInteger(e.bars_ago) && e.bars_ago >= 0 ? (e.bars_ago === 0 ? "this bar" : `${e.bars_ago} bar${e.bars_ago === 1 ? "" : "s"} ago`) : null;
  const meta = [EVENT_TIERS.has(e.tier) ? e.tier : null, ago].filter(Boolean).join(", ");
  return `Structure: ${trend ? `${trend} · ` : ""}last ${e.kind} ${e.dir}${meta ? ` (${meta})` : ""}`;
}

// ---- The structure map (owner 2026-12-04, through the orchestrator; the owner reviewed the sample: "jangan lupa zona
// zona / level harganya, termasuk konfirmasi dan invalidasi"): under each chart, its structure line, then "Area to watch:
// premium (supply)" and "Area to watch: discount (demand)" (without xauusd's `pd` yet, "Area to watch: supply" and
// "Area to watch: demand"), each zone on one line with its price range, strength, structure term and validator names,
// then what would confirm it and what would invalidate it. Information, never a call: the invalidation names only the
// zone's edge and a close beyond it on the map's chart; no entry, stop, target or lot (rule 3). The zone of a side nearest
// the price has the long form, a further zone the short one. The close is on the map's chart, the CHoCH one chart lower.
const CHOCH_TF = Object.freeze({ H1: "15m", H4: "H1", D1: "H4" });
/** Pure: a zone's two lines, "  Confirmation: …" and "  Invalidation: …" (`long`: the wording for the zone nearest the price). */
export function zoneScenario(z, chart, { long = true } = {}) {
  const side = zoneSide(z), lo = f2(z.low), hi = f2(z.high), c = an(chart), k = an(CHOCH_TF[chart] ?? "15m");
  if (side !== "supply" && side !== "demand") return [];
  const up = side === "demand", other = up ? "supply" : "demand";
  const back = up ? `back above ${hi}` : `back below ${lo}`, beyond = up ? `below ${lo}` : `above ${hi}`;
  return long
    ? [`  Confirmation: price reaches the zone and is rejected (a long ${up ? "lower" : "upper"} wick or ${c} close ${back}), then ${k} CHoCH ${up ? "up" : "down"}.`,
      `  Invalidation: ${c} close ${beyond}. The zone stops acting as ${side} and may act as ${other} on a retest.`]
    : [`  Confirmation: rejection inside the zone and ${c} close ${back}.`, `  Invalidation: ${c} close ${beyond}.`];
}
const hasPd = (z) => PD_AREAS.includes(z?.pd);
/** "• 3712.10–3715.60 (strong: H1 Order Block · EQH, swing high)"; off its side's area, "(medium, equilibrium: …)". */
const structureZoneLine = (z, names) => {
  const side = zoneSide(z), basis = zoneBasis(z), v = zoneValidators(z, names);
  const strength = [STRENGTH_ID[z.strength] ?? null, hasPd(z) && z.pd !== AREA_OF[side] ? z.pd : null].filter(Boolean).join(", ");
  const what = [basis, v.length ? v.join(", ") : null].filter(Boolean).join(" · ");
  const meta = strength && what ? `${strength}: ${what}` : strength || what;
  return `• ${zoneRange(z.low, z.high)}${meta ? ` (${meta})` : ""}`;
};
/**
 * A short channel's steps, each giving up a little more before any zone line (orchestrator 2026-12-04): the further zones'
 * confirmation and invalidation, then the validator names (two, then none), the structure line, the nearest zones' long
 * form, their confirmation and invalidation, then the area headings; past the last, the text's end is trimmed.
 */
export const STRUCTURE_MAP_STEPS = Object.freeze([
  { further: true, names: 4, structure: true, long: true, first: true, headings: true },
  { further: false, names: 4, structure: true, long: true, first: true, headings: true },
  { further: false, names: 2, structure: true, long: true, first: true, headings: true },
  { further: false, names: 0, structure: true, long: true, first: true, headings: true },
  { further: false, names: 0, structure: false, long: true, first: true, headings: true },
  { further: false, names: 0, structure: false, long: false, first: true, headings: true },
  { further: false, names: 0, structure: false, long: false, first: false, headings: true },
  { further: false, names: 0, structure: false, long: false, first: false, headings: false }
]);
/** The zones a map shows per chart: `mapZones`, `perSide` of each side (one when charts merge). */
export const mapPicks = (analysis, charts) => charts.map((chart) => [chart, mapZones(analysis?.zones_by_chart?.[chart], analysis?.price, charts.length > 1 ? 1 : 2)]);
function structureMapBody(analysis, charts, step) {
  const conf = smcConfluence(analysis);
  const picks = mapPicks(analysis, charts);
  const grouped = picks.some(([, { supply, demand }]) => [...supply, ...demand].some(hasPd));
  const body = [], empty = [];
  for (const [chart, { supply, demand }] of picks) {
    const st = step.structure ? structureLine(analysis?.structure?.[chart]) : null;
    if (!supply.length && !demand.length) {
      empty.push(chart);
      if (conf && st) body.push("", `${chart}:`, st);
      continue;
    }
    const area = (side, list) => {
      const heading = step.headings ? [`Area to watch: ${grouped ? `${AREA_OF[side]} (${side})` : side}`] : [];
      if (!list.length) return [...heading, noSideLine(side, chart)];
      // the long form for the zone nearest the price (supply is listed highest first, demand highest first)
      const near = side === "supply" ? list.length - 1 : 0;
      return [...heading, ...list.flatMap((z, i) => [structureZoneLine(z, step.names),
        ...(i === near ? (step.first ? zoneScenario(z, chart, { long: step.long }) : []) : step.further ? zoneScenario(z, chart, { long: false }) : [])])];
    };
    body.push("", `${chart}:`, ...(st ? [st] : []), ...area("supply", supply), ...area("demand", demand));
  }
  if (conf && empty.length) body.push("", body.some((l) => /^• /.test(l)) ? noConfluenceOn(empty) : NO_CONFLUENCE_LINE);
  return body;
}

// ---- The structure map from xauusd's `structure_map` (xauusd #874; owner 2026-12-04, through the orchestrator: "area to
// watch jangan cuma premium & discount, tapi apa yang ada di hadapannya atau apa yang sudah dilewati misal order block juga
// harus menjadi perhatian. apa yang tidak diantaranya cukup masuk ke liquidity to watch."). Per chart: "Price is inside …"
// first, then "Area to watch, ahead (above price)", "Area to watch, ahead (below price)" and "Area to watch, passed
// (retest)" (`where` above | below | inside | passed; `passed` { dir, bars_ago }), each zone by xauusd's own `name`, with
// its strength, pd and validator names; then "Liquidity to watch" from `levels_to_watch` and the untaken
// `liquidity_targets`, deduped, the nearest three a side, one line a side. No SMC/ICT word: xauusd's fields carry none.
const SM_NAME = /^[A-Za-z0-9][A-Za-z0-9 /().+-]{0,40}$/;
const smName = (z) => {
  const n = typeof z?.name === "string" ? z.name.trim().replace(/\s+/g, " ") : "";
  if (SM_NAME.test(n) && !/\d{3,}|\d[.,]\d/.test(n)) return n;
  const chart = MAP_CHARTS.includes(z?.chart) || z?.chart === "15m" ? z.chart : null, side = z?.side === "supply" || z?.side === "demand" ? z.side : null;
  // a supply-and-demand zone xauusd confirmed (type "Supply/Demand"): "H1 S&D-confirmed demand" (material plan M1, owner 2026-12-11)
  if (z?.type === "Supply/Demand") return [chart, side ? `S&D-confirmed ${side}` : "S&D-confirmed zone"].filter(Boolean).join(" ");
  const type = ["Order Block", "Breaker", "Fair Value Gap"].includes(z?.type) ? z.type : "Zone";
  return [chart, side === "supply" ? "Supply" : side === "demand" ? "Demand" : null, type].filter(Boolean).join(" ");
};
const SM_WHERE = new Set(["above", "below", "inside", "passed"]);
/** Pure: one chart's zones from `structure_map`, readable ones only, grouped by where they are. */
export function smZones(analysis, chart) {
  const list = (analysis?.structure_map?.zones_by_chart?.[chart] ?? [])
    .filter((z) => SM_WHERE.has(z?.where) && Number.isFinite(Number(z.low)) && Number.isFinite(Number(z.high)) && Number(z.low) > 0 && Number(z.high) >= Number(z.low))
    .map((z) => ({ ...z, low: Number(z.low), high: Number(z.high) }));
  const of = (w) => list.filter((z) => z.where === w);
  return { inside: of("inside"), above: of("above"), below: of("below"), passed: of("passed").filter((z) => z.passed && (z.passed.dir === "up" || z.passed.dir === "down")) };
}
// The zone's reason (R1, material plan M2) after its name, then at most one member name where a reason is given.
const smMeta = (z, names, extra = null, why = false) => {
  const strength = [STRENGTH_ID[z.strength] ?? null, PD_AREAS.includes(z.pd) ? z.pd : null].filter(Boolean).join(", ");
  const name = smName(z), reason = why ? zoneWhy(z, { detail: why === "detail", named: name }) : null;
  const v = zoneValidators(z, reason ? Math.min(names, 1) : names);
  const what = [name, reason, v.length ? v.join(", ") : null].filter(Boolean).join(" · ") + (extra ? `, ${extra}` : "");
  return strength ? `${strength}: ${what}` : what;
};
/** A passed zone's scenario: a retest that holds says the zone flipped; a close back through says it did not. */
export function passedScenario(z, chart) {
  const c = an(chart), up = z.passed?.dir === "up", lo = f2(z.low), hi = f2(z.high);
  return up
    ? [`  Confirmation: a retest from above that holds (${c} close back above ${hi}) suggests the zone has flipped to demand.`, `  Invalidation: ${c} close back below ${lo}.`]
    : [`  Confirmation: a retest from below that holds (${c} close back below ${lo}) suggests the zone has flipped to supply.`, `  Invalidation: ${c} close back above ${hi}.`];
}
const passedNote = (z) => {
  const n = Number.isInteger(z.passed?.bars_ago) && z.passed.bars_ago >= 0 ? (z.passed.bars_ago === 0 ? "this bar" : `${z.passed.bars_ago} bar${z.passed.bars_ago === 1 ? "" : "s"} ago`) : null;
  return `closed through ${z.passed.dir === "up" ? "upward" : "downward"}${n ? ` ${n}` : ""}`;
};
/** Pure: the levels to watch (old key levels in no listed zone, untaken liquidity), nearest `perSide` a side, deduped. */
export function smLevels(analysis, perSide = 3) {
  const price = Number(analysis?.price);
  const out = [];
  for (const l of Array.isArray(analysis?.structure_map?.levels_to_watch) ? analysis.structure_map.levels_to_watch : []) {
    const name = typeof l?.name === "string" ? l.name.trim().replace(/\s+/g, " ") : "", p = Number(l?.price);
    if (!SM_NAME.test(name) || /\d{3,}|\d[.,]\d/.test(name) || !Number.isFinite(p) || p <= 0 || (l.side !== "above" && l.side !== "below")) continue;
    out.push({ name: name.charAt(0).toUpperCase() + name.slice(1), low: p, high: p, side: l.side });
  }
  // R2 (material plan M2): xauusd's pools, each with its status (intact, swept, swept then reclaimed)
  const pools = liquidityPools(analysis), status = new Map(pools.map((p) => [f2(p.price), poolStatusText(p)]));
  for (const p of pools) if (Number.isFinite(price)) out.push({ name: POOL_NAME[p.kind], code: p.kind, low: p.price, high: p.price, side: p.price > price ? "above" : "below" });
  for (const l of mapLiquidity(analysis, { perSide: 99 })) out.push({ name: LIQUIDITY_NAME[l.kind], code: l.kind, low: Number(l.low), high: Number(l.high), side: l.side });
  const seen = new Set(), list = [];
  for (const l of out) {
    if (Number.isFinite(price) && (l.side === "above" ? !(l.low > price) : !(l.high < price))) continue;
    // one line per price: the first name given (xauusd's levels_to_watch before the liquidity targets)
    const key = `${l.side}@${f2(l.low)}`;
    if (seen.has(key)) continue;
    seen.add(key); list.push(status.has(f2(l.low)) && f2(l.low) === f2(l.high) ? { ...l, status: status.get(f2(l.low)) } : l);
  }
  const near = (side) => list.filter((l) => l.side === side).sort((a, b) => (side === "above" ? a.low - b.low : b.high - a.high)).slice(0, perSide);
  return [...near("above"), ...near("below")];
}
const levelText = (l) => `${l.name} ${zoneRange(l.low, l.high)} (${l.side} price${l.status ? `, ${l.status}` : ""})`;
/** The liquidity block: one line a side, "• Equal highs 3712.40 (above price) · Swing high 3720.00 (above price)". */
const smLiquidityBlock = (levels) => {
  const line = (side) => { const l = levels.filter((x) => x.side === side); return l.length ? [`• ${l.map(levelText).join(" · ")}`] : []; };
  const lines = [...line("above"), ...line("below")];
  return lines.length ? ["", "Liquidity to watch (levels, not trade objectives):", ...lines] : [];
};
/**
 * A short channel's steps for the structure map from `structure_map` (orchestrator 2026-12-04): the scenario lines go
 * first (a further zone's, then all), then the passed zones, the validator names (two, then none), the structure line,
 * the liquidity, the area headings; the ahead zones last. The market read (material plan M2, owner 2026-12-11; nothing
 * without xauusd's R1–R6): the volume shares go with the further scenarios, then the session line; the range line and
 * the zones' reasons stay until after the headings. Without the read, a step reads as the one before it, so the first
 * fitting text is the same as before.
 */
export const SM_STEPS = Object.freeze([
  { further: true, scenarios: true, passed: true, names: 4, structure: true, liquidity: true, headings: true, read: "detail", session: true },
  { further: false, scenarios: true, passed: true, names: 4, structure: true, liquidity: true, headings: true, read: true, session: true },
  { further: false, scenarios: true, passed: true, names: 4, structure: true, liquidity: true, headings: true, read: true, session: false },
  { further: false, scenarios: false, passed: true, names: 4, structure: true, liquidity: true, headings: true, read: true, session: false },
  { further: false, scenarios: false, passed: false, names: 4, structure: true, liquidity: true, headings: true, read: true, session: false },
  { further: false, scenarios: false, passed: false, names: 2, structure: true, liquidity: true, headings: true, read: true, session: false },
  { further: false, scenarios: false, passed: false, names: 0, structure: true, liquidity: true, headings: true, read: true, session: false },
  { further: false, scenarios: false, passed: false, names: 0, structure: false, liquidity: true, headings: true, read: true, session: false },
  { further: false, scenarios: false, passed: false, names: 0, structure: false, liquidity: false, headings: true, read: true, session: false },
  { further: false, scenarios: false, passed: false, names: 0, structure: false, liquidity: false, headings: false, read: true, session: false },
  // the short range line outlasts the zones' reasons (a long-reason chart on Threads, 2026-12-14 01:00 map)
  { further: false, scenarios: false, passed: false, names: 0, structure: false, liquidity: false, headings: false, read: "range", session: false },
  { further: false, scenarios: false, passed: false, names: 0, structure: false, liquidity: false, headings: false, read: false, session: false }
]);
function smMapBody(analysis, charts, step) {
  const body = [], empty = [];
  for (const chart of charts) {
    const z0 = smZones(analysis, chart), ranked = chartHasRead(analysis, chart);
    const why = step.read === "range" ? false : step.read; // "range": the range line, no zone reasons
    // R1 present on the chart: the far zones dropped, the rest ranked by their read (market-read.mjs rankAhead)
    const { inside, passed } = z0, at = { chart, price: analysis?.price, atr: analysis?.atr_h1, ranked };
    const above = rankAhead(z0.above, { ...at, where: "above" }), below = rankAhead(z0.below, { ...at, where: "below" });
    const st = step.structure ? structureLine(analysis?.structure?.[chart]) : null;
    const rl = step.read ? rangeLine(analysis, chart) : null;
    if (!inside.length && !above.length && !below.length && !passed.length) {
      empty.push(chart);
      if (st || rl) body.push("", `${chart}:`, ...[st, rl].filter(Boolean));
      continue;
    }
    const lines = [];
    for (const z of inside) lines.push(`Price is inside ${zoneRange(z.low, z.high)} (${smMeta(z, step.names, null, why)}).`, ...(step.scenarios ? zoneScenario({ ...z, side: z.side }, chart, { long: false }) : []));
    // ahead: above acts as supply would, below as demand would (the scenario follows where the zone is)
    const ahead = (list, where) => {
      const heading = step.headings ? [`Area to watch, ahead (${where} price):`] : [];
      if (!list.length) return [...heading, noSideLine(where === "above" ? "supply" : "demand", chart)];
      return [...heading, ...list.flatMap((z, i) => [`• ${zoneRange(z.low, z.high)} (${smMeta(z, step.names, null, why)})`,
        ...(step.scenarios && (i === 0 || step.further) ? zoneScenario({ ...z, side: where === "above" ? "supply" : "demand" }, chart, { long: i === 0 }) : [])])];
    };
    lines.push(...ahead(above, "above"), ...ahead(below, "below"));
    if (step.passed && passed.length) {
      lines.push(...(step.headings ? ["Area to watch, passed (retest):"] : []),
        ...passed.flatMap((z) => [`• ${zoneRange(z.low, z.high)} (${smMeta(z, 0, passedNote(z), why)})`, ...(step.scenarios ? passedScenario(z, chart) : [])]));
    }
    body.push("", `${chart}:`, ...(st ? [st] : []), ...(rl ? [rl] : []), ...lines);
  }
  // a chart xauusd read with no zone near the price: the neutral line, as under the confluence filter
  if (empty.length) body.push("", body.some((l) => /^• |^Price is inside /.test(l)) ? noConfluenceOn(empty) : NO_CONFLUENCE_LINE);
  const sl = step.session ? sessionLine(analysis) : null;
  return [...body, ...(sl ? ["", sl] : []), ...(step.liquidity ? smLiquidityBlock(smLevels(analysis)) : [])];
}
/** The latest BOS or CHoCH of a chart, for the card: its bar's close time, and its level when xauusd gives one. */
function eventMark(analysis, chart) {
  const e = analysis?.structure?.[chart]?.event, closedAt = Date.parse(analysis?.closed?.[chart] ?? "");
  if (!e || !["BOS", "CHoCH", "CHoCH+"].includes(e.kind) || (e.dir !== "up" && e.dir !== "down") || !Number.isInteger(e.bars_ago) || e.bars_ago < 0 || !Number.isFinite(closedAt) || !BAR_MS[chart]) return null;
  const level = Number(e.level), at = closedAt - e.bars_ago * BAR_MS[chart];
  // the broken pivot's bar (xauusd's `pivot_time`, ms or ISO, before the break); until it is given, 10 bars before the break
  const given = typeof e.pivot_time === "number" ? e.pivot_time : Date.parse(e.pivot_time ?? "");
  const pivot = Number.isFinite(given) && given < at && at - given <= 500 * BAR_MS[chart] ? given : at - 10 * BAR_MS[chart];
  return { kind: e.kind, dir: e.dir, chart, time: new Date(at).toISOString(), pivot_time: new Date(pivot).toISOString(), ...(Number.isFinite(level) && level > 0 ? { level } : {}) };
}
/**
 * Pure: the card overlay of a map from `structure_map`: exactly the zones its text lists (a passed zone hatched, labelled
 * "passed"), each with its invalidation edge; the levels its text lists; the EQ line only when xauusd gives
 * `range[chart].eq`; the latest BOS or CHoCH at `event.level`.
 */
function smOverlay(analysis, charts, text) {
  const shown = String(text ?? "");
  const zones = charts.flatMap((chart) => {
    const { inside, above, below, passed } = smZones(analysis, chart);
    const edge = (z, as) => (as === "supply" ? z.high : z.low);
    return [...inside.map((z) => [z, z.side === "supply" ? "supply" : "demand"]), ...above.map((z) => [z, "supply"]), ...below.map((z) => [z, "demand"]),
      ...passed.map((z) => [z, z.passed.dir === "up" ? "demand" : "supply", true])]
      .filter(([z]) => shown.includes(`• ${zoneRange(z.low, z.high)} (`) || shown.includes(`Price is inside ${zoneRange(z.low, z.high)} (`))
      .map(([z, as, passedZone]) => ({ role: z.side === "supply" || z.side === "demand" ? z.side : as, low: z.low, high: z.high, strength: z.strength ?? null,
        label: smName(z), invalidation: edge(z, as), chart, ...(passedZone ? { passed: true } : {}) }));
  });
  const chart = charts[0];
  const out = { price: analysis.price == null ? null : Number(analysis.price), structure: true, zones };
  // the dealing range (owner 2026-12-04: "kenapa premium dan discount nempel di 1 garis ? coba kamu lihat dulu market
  // structure itu seperti apa ?"): its high and low, premium above its equilibrium and discount below
  const r = analysis?.structure_map?.range?.[chart], hi = Number(r?.high), lo = Number(r?.low), eq0 = Number(r?.eq);
  if (r && r.high != null && r.low != null && Number.isFinite(hi) && Number.isFinite(lo) && lo > 0 && hi > lo) {
    const eq = r.eq != null && Number.isFinite(eq0) && eq0 > lo && eq0 < hi ? eq0 : Math.round(((hi + lo) / 2) * 100) / 100;
    const kind = (k) => (k === "strong" || k === "weak" ? k : null);
    out.range = { high: hi, low: lo, eq, ...(kind(r.high_kind) ? { high_kind: kind(r.high_kind) } : {}), ...(kind(r.low_kind) ? { low_kind: kind(r.low_kind) } : {}) };
  }
  const ev = eventMark(analysis, chart);
  if (ev) out.event = ev;
  return out;
}
/** Whether a map is built from xauusd's `structure_map`. */
export const hasStructureMap = (analysis) => Boolean(analysis?.structure_map && typeof analysis.structure_map.zones_by_chart === "object" && analysis.structure_map.zones_by_chart);

/**
 * Pure: a structure map's card overlay (owner 2026-12-04: "sesuaikan juga gambarnya"): exactly the zones the text shows
 * (each with its label, strength and invalidation edge, the far side of the band), the liquidity the text kept and the
 * latest BOS or CHoCH of the map's chart (its bar from `bars_ago`; at its `level` when xauusd gives one, never the
 * protected level). Null for a map that is not a structure map (today's overlay then).
 */
export function structureOverlay(analysis, { charts }, text, liquidity = []) {
  if (hasStructureMap(analysis)) return smOverlay(analysis, charts, text);
  if (!smcIct(analysis)) return null;
  const shown = String(text ?? "");
  const zones = mapPicks(analysis, charts).flatMap(([chart, { supply, demand }]) => [...supply, ...demand]
    .filter((z) => shown.includes(`• ${zoneRange(z.low, z.high)}`))
    .map((z) => ({ role: z.role, low: Number(z.low), high: Number(z.high), strength: z.strength ?? null,
      label: zoneLabel(z) ?? capital(zoneSide(z) ?? "zone"), invalidation: z.role === "supply" ? Number(z.high) : Number(z.low), chart })));
  const chart = charts[0];
  const out = { price: analysis.price == null ? null : Number(analysis.price), structure: true, zones };
  // the EQ line and premium/discount shading come only with xauusd's structure_map (smOverlay)
  const ev = eventMark(analysis, chart);
  if (ev) out.event = ev;
  return out;
}

/** Pure: a chart map's text (one chart, or the charts that closed together) for one channel, or null without a zone. */
export function chartMapText(analysis, { charts, closed }, { channel = "threads" } = {}) {
  const perSide = charts.length > 1 ? 1 : 2;
  const head = [`Education · XAUUSD key-level map · ${charts.join(" + ")} close · ${dateId(closed)} ${clock12(closed)} UTC`];
  if (analysis.price != null) head.push(`Price when read: ${f2(analysis.price)}`);
  // smc_ict: the nearest liquidity above and below, after the zones (the first lines dropped when a channel runs short).
  const text = (b) => finish([...head, ...b, ...liquidityBlock(analysis, perSide)], channel);
  // a layout counts only whole: every line of it kept (the liquidity block after it may go)
  const whole = (t, b) => t && b.every((l) => l === "" || t.split("\n").includes(l));
  if (hasStructureMap(analysis)) {
    let last = null;
    for (const step of SM_STEPS) {
      const b = smMapBody(analysis, charts, step);
      if (!b.length) return null;
      // the liquidity is part of the layout here (dropped by its own step, not by the text's end)
      const t = finish([...head, ...b], channel);
      if (t && b.every((l) => l === "" || t.split("\n").includes(l))) return t;
      last = b;
    }
    return finish([...head, ...last], channel);
  }
  if (smcIct(analysis)) {
    let last = null;
    for (const step of STRUCTURE_MAP_STEPS) {
      const b = structureMapBody(analysis, charts, step);
      if (!b.length) return null;
      const t = text(b);
      if (whole(t, b)) return t;
      last = b;
    }
    return text(last);
  }
  // Today's maps (no basis): the side lists, the structure line dropped first when a channel runs short.
  const line = (z, side) => zoneLine(z, { channel }).replace(/^• /, `• ${side} `);
  const body = [];
  for (const [chart, { supply, demand }] of mapPicks(analysis, charts)) {
    if (!supply.length && !demand.length) continue;
    const st = structureLine(analysis?.structure?.[chart]);
    body.push("", `${chart}:`, ...(st ? [st] : []), ...supply.map((z) => line(z, "Supply zone")), ...demand.map((z) => line(z, "Demand zone")));
  }
  if (!body.length) return null;
  const full = text(body);
  if (whole(full, body)) return full;
  return text(body.filter((l) => !/^Structure: /.test(l)));
}

// saneProjection and PROJECTION_MAX_SHARE live in the guardian (src/guardian.mjs), so the drafter and the guardian's
// projection_not_sane check use one rule; re-exported here for the drafter's callers.
export { saneProjection, PROJECTION_MAX_SHARE };

/**
 * Pure: whether the price when read already reached a confirmed pattern's measured projection (owner 2026-11-27,
 * "setuju": up, the price at or above it; down, at or below it). Such a pattern is not posted (the move is done; the
 * run logs it as `projection_reached`), and the recap writes "measured projection reached" in place of the number.
 * Only a sane projection counts; one that is not sane is never shown anyway.
 */
export function projectionReached(p, price) {
  const x = saneProjection(p, price), pr = Number(price);
  if (x == null || p?.status !== "confirmed" || !Number.isFinite(pr)) return false;
  return p.direction === "up" ? pr >= x : p.direction === "down" ? pr <= x : false;
}

/**
 * A breakout is posted only while fresh (owner 2026-11-27: "setuju aturan breakout maksimal 2 candle"): its confirming
 * candle is the chart's latest closed candle or the one before (closed-bar age 0 or 1, as xauusd counts it; review of
 * #119). The age is counted against the chart's latest closed candle at the reading (xauusd's `closed`, else the bar
 * boundary at or before the reading), never wall-clock time, so a read during a forming candle does not shift it. Older:
 * not posted ("breakout_stale"; it stays in the recap). Without `confirmed_at_ms`, or with one after that latest close
 * (a future time): not posted ("breakout_time_unknown"), so nothing stale or wrong slips through.
 */
export const BREAKOUT_FRESH_BARS = 2;
const BAR_MS = Object.freeze({ M15: 900_000, H1: 3_600_000, H4: 4 * 3_600_000, D1: 24 * 3_600_000 });
/** Gold's daily candle closes at 22:00 UTC: the D1 boundaries are offset from midnight. */
const BAR_OFFSET_MS = Object.freeze({ D1: 22 * 3_600_000 });
const msOf = (x) => (typeof x === "number" ? x : Date.parse(x ?? ""));
/** Pure: the chart's latest closed candle at `readMs`: `closed` (ms or ISO) when given and not after the read, else the bar boundary at or before it. */
export function latestClose(chart, readMs, closed = null) {
  const c = msOf(closed);
  if (Number.isFinite(c) && c > 0 && c <= readMs) return c;
  const bar = BAR_MS[chart], off = BAR_OFFSET_MS[chart] ?? 0;
  return bar && Number.isFinite(readMs) ? Math.floor((readMs - off) / bar) * bar + off : NaN;
}
/**
 * Pure: "fresh" (closed-bar age 0 or 1), "stale" (2 or more) or "unknown" (no time, a time after the latest close, or
 * no chart) for a breakout confirmed at `confirmedAtMs` (the confirming candle's close) on `chart`, read at `readMs`.
 */
export function breakoutState(chart, confirmedAtMs, readMs, closed = null) {
  const t = Number(confirmedAtMs), bar = BAR_MS[chart];
  if (confirmedAtMs == null || !Number.isFinite(t) || t <= 0 || !bar || !Number.isFinite(readMs)) return "unknown";
  const last = latestClose(chart, readMs, closed);
  if (!Number.isFinite(last) || t > last) return "unknown";
  const age = Math.round((last - t) / bar);
  return age < BREAKOUT_FRESH_BARS ? "fresh" : "stale";
}
export const BREAKOUT_SKIP = Object.freeze({ stale: "breakout_stale", unknown: "breakout_time_unknown" });

/** Pure: one pattern's text for one channel. */
export function patternText(p, analysis, { channel = "threads" } = {}) {
  const lines = [];
  if (p.status === "forming") {
    lines.push(`Education · Pattern forming · XAUUSD ${p.chart}`, `${p.name}`, "",
      `Upper line ${f2(p.upper)} · lower line ${f2(p.lower)}`,
      `The pattern confirms upward on ${an(p.chart)} close above ${f2(p.upper)}, or downward on a close below ${f2(p.lower)}.`);
  } else {
    const up = p.direction === "up";
    const line = up ? p.upper : p.lower, undo = up ? p.lower : p.upper;
    lines.push(`Education · Pattern breakout · XAUUSD ${p.chart}`, `${p.name} · direction ${up ? "up" : p.direction === "down" ? "down" : "unclear"}`, "",
      `Breakout line ${f2(line)}`,
      `The pattern fails if ${an(p.chart)} candle closes back ${up ? "below" : "above"} ${f2(undo)}.`);
    const projection = saneProjection(p, analysis?.price);
    if (projection != null) lines.push(`Measured projection: ${f2(projection)} (analysis, not a trade objective).`);
    // the market read (material plan M3): the range the price sits in, the zone the projection ends in
    const context = patternContext(p.chart, readOf(analysis), projection);
    if (context) lines.push(context);
  }
  if (analysis?.price != null) lines.push(`Price when read: ${f2(analysis.price)} · ${clock12(analysis.at)} UTC`);
  return finish(lines, channel);
}

/** The patterns the scheduled run drafts: confirmed only (owner 2026-11-25: "Only confirmed"). */
export const draftedPatterns = (analysis) => postablePatterns(analysis).filter((p) => p.status === "confirmed");
/** Which patterns may be posted (Create's choice too): confirmed on M15, H1, H4, D1; forming on H4 and D1. */
export function postablePatterns(analysis) {
  return (analysis?.patterns ?? []).filter((p) => (p.status === "confirmed" && ["M15", "H1", "H4", "D1"].includes(p.chart)) || (p.status === "forming" && ["H4", "D1"].includes(p.chart)));
}
/** The charts whose confirmed patterns have no daily cap (owner 2026-11-27: "Tanpa batas khusus"): each new one is posted. */
export const UNCAPPED_PATTERN_CHARTS = Object.freeze(["M15"]);
/**
 * Whether a draft is outside the channel's daily maximum (`max_per_day`) too: a confirmed pattern post of an uncapped
 * chart (owner 2026-12-01, "sesuai rekomendasimu", option (a): the M15 pattern posts are truly "Tanpa batas khusus").
 * Its invalidated post, the maps and the other charts' patterns still count against the 32 (the recap until 2026-12-16).
 */
// The harmonic pattern alert and its follow-up too (owner 2026-12-03: "tidak terbatas waktu"; no daily cap).
// The daily reel too (owner 2026-12-04: "reel tidak termasuk batas harian"): the hourly maps had filled Instagram's
// max_per_day before the D1 close, so its reel was dropped; it keeps its own cap, one in REEL_GAP_HOURS (src/app.mjs).
export const outsideDailyMax = (d) => (d?.kind === "pattern" && UNCAPPED_PATTERN_CHARTS.some((c) => String(d?.id ?? "").startsWith(`pattern:${c}:`)))
  || ((d?.kind === "harmonic" || d?.kind === "harmonic_invalidated") && /^(harmonic|hinvalid):/.test(String(d?.id ?? "")))
  || (d?.kind === "reel" && /^reel:/.test(String(d?.id ?? "")))
  // The pattern recap too (owner 2026-12-16: "keluarkan rekap pola dari hitungan kuota"): a map and a recap at each H1
  // close spent the 32 in 16 hours, so from about 09:00 UTC to the WIB day's end no map went out. Text only.
  || (d?.kind === "pattern_recap" && /^precap:/.test(String(d?.id ?? "")));
/** The id prefixes `outsideDailyMax` leaves out of the channel's daily count (the Desk's `channelCountsSince`). */
export const DAILY_MAX_EXEMPT_PREFIXES = Object.freeze([...UNCAPPED_PATTERN_CHARTS.map((c) => `pattern:${c}:`), "harmonic:", "hinvalid:", "reel:", "precap:"]);
export const patternKey = (p) => `${p.chart}:${p.pattern}:${p.status}:${Math.round(p.upper)}:${Math.round(p.lower)}`;

/**
 * A confirmed pattern is posted once (owner 2026-11-25: "chart pattern kalau sudah dipost jangan dipost ulang, dia
 * ditrigger oleh xauusd ketika ada confirmed jadi tidak mengikuti tiap jam"). xauusd moves a fitted line's end every
 * bar, so the id's rounded upper and lower change while it is the same pattern (H1 rounding top 3690:3571 at 15:15 and
 * 3690:3575 at 17:09). Same pattern = the same chart, catalogue name, status and channel, with an overlapping band,
 * drafted within PATTERN_REPEAT_BARS bars of its chart (the longest xauusd follows a breakout).
 */
export const PATTERN_REPEAT_BARS = 120;
const CHART_HOURS = Object.freeze({ M15: 0.25, H1: 1, H4: 4, D1: 24 });
export const patternLookbackMs = (chart) => PATTERN_REPEAT_BARS * (CHART_HOURS[chart] ?? 24) * 3_600_000;
/** The longest lookback of any chart: how far back the scheduled run reads its pattern drafts. */
export const PATTERN_LOOKBACK_MS = Math.max(...Object.keys(CHART_HOURS).map(patternLookbackMs));
/**
 * A pattern is posted when it becomes confirmed, not again while it stays so (owner 2026-11-25: "dia ditrigger oleh
 * xauusd ketika ada confirmed jadi tidak mengikuti tiap jam"). A rising or falling wedge moves its whole band each bar,
 * so the band check alone missed it (H1 rising wedge on Threads at 06:09, 3618:3606, and 07:09, 3622:3620, on 26 Nov):
 * each run keeps the chart:pattern:status keys it saw (studio setting PATTERN_SEEN_KEY), and a pattern the previous
 * run already saw is not drafted again, whatever its band.
 */
export const PATTERN_SEEN_KEY = "analysis_patterns_seen";
export const patternSeenKey = (p) => `${p.chart}:${p.pattern}:${p.status}`;
/** Pure: the keys of the confirmed patterns this run read on `charts` (all when null): what the next run compares with. */
export const seenPatternKeys = (analysis, charts = null) => [...new Set(draftedPatterns(analysis).filter((p) => !charts || charts.includes(p.chart)).map(patternSeenKey))].sort();
/**
 Every chart's confirmed patterns are read by one pass with one seen set (PATTERN_SEEN_KEY): the hourly run's, or
 * the 5-minute pass's while it is switched on (owner 2026-11-27: "jika bisa ditrigger langsung ketika pattern 15m
 * confirmed tanpa menunggu jadwal 1H", then "berlaku juga untuk 1H/4H/1D"; `fastPassOn` in src/app.mjs).
 */
export const PATTERN_CHARTS = Object.freeze(["M15", "H1", "H4", "D1"]);
/**
 * No duplicate content (owner 2026-11-27: "pastikan tidak duplikasi content", then "berlaku juga untuk 1H/4H/1D"): a
 * pattern of the same chart, catalogue name and status is not posted again on a channel within 16 of its chart's bars
 * of its last draft (PATTERN_COOLDOWN_MS: 4 hours on M15, 16 on H1, 64 on H4, 16 days on D1), whatever its band (a
 * pattern that drops out of one reading and comes back, or slides its lines, is the same post).
 */
export const PATTERN_COOLDOWN_MS = Object.freeze({ M15: 16 * 900_000, H1: 16 * 3_600_000, H4: 16 * 4 * 3_600_000, D1: 16 * 24 * 3_600_000 });
/** Pure: whether `p` (a chart with a cooldown) was drafted for `channel`, under its name and status, within the cooldown. */
export function patternCooling(p, channel, history, now = Date.now()) {
  const ms = PATTERN_COOLDOWN_MS[p?.chart];
  if (!ms) return false;
  return (history ?? []).some((h) => {
    const o = patternOfId(h?.id);
    if (!o || o.channel !== channel || o.chart !== p.chart || o.pattern !== p.pattern || o.status !== p.status) return false;
    const at = Date.parse(h?.created_at);
    return !Number.isFinite(at) || at >= now - ms;
  });
}
/** Pure: a pattern draft id read back (pattern:<chart>:<pattern>:<status>:<upper>:<lower>:<channel>), or null. */
export function patternOfId(id) {
  const m = /^pattern:(M15|H1|H4|D1):([a-z0-9_]+):(forming|confirmed):(-?\d+):(-?\d+):([a-z0-9_]+)$/.exec(String(id ?? ""));
  return m ? { chart: m[1], pattern: m[2], status: m[3], upper: Number(m[4]), lower: Number(m[5]), channel: m[6] } : null;
}
/** Pure: whether `p` was already drafted for `channel`: `history` holds { id, created_at } of earlier pattern drafts. */
export function patternDrafted(p, channel, history, now = Date.now()) {
  const up = Math.round(Number(p?.upper)), low = Math.round(Number(p?.lower));
  const since = now - patternLookbackMs(p?.chart);
  return (history ?? []).some((h) => {
    const o = patternOfId(h?.id);
    if (!o || o.channel !== channel || o.chart !== p.chart || o.pattern !== p.pattern || o.status !== p.status) return false;
    const at = Date.parse(h?.created_at);
    if (Number.isFinite(at) && at < since) return false;
    return Math.max(Math.min(o.lower, o.upper), Math.min(low, up)) <= Math.min(Math.max(o.lower, o.upper), Math.max(low, up));
  });
}

/**
 * One pattern post per chart and breakout band (owner 2026-11-26: "Ya jangan ada duplikasi"; 27 Nov: H4
 * measured_move_up and diamond_bottom, two catalogue names on the same lines 3607.25 / 3552.14, went out on Threads in
 * the same minute). Two confirmed patterns of one chart share a band when their upper lines and their lower lines are
 * each within PATTERN_BAND_SHARE of the pattern's height (at least 1, the id's rounding); the first by catalogue order
 * (`chapter`) is posted, the others are not, in the same run and against the chart's drafts within its lookback.
 */
export const PATTERN_BAND_SHARE = 0.1;
/** Pure: whether two patterns (or a pattern and a draft id read back) sit on the same band of the same chart and status. */
export function sameBand(a, b) {
  if (!a || !b || a.chart !== b.chart || a.status !== b.status) return false;
  const au = Number(a.upper), al = Number(a.lower), bu = Number(b.upper), bl = Number(b.lower);
  if (![au, al, bu, bl].every(Number.isFinite)) return false;
  const tol = Math.max(1, PATTERN_BAND_SHARE * Math.max(Math.abs(au - al), Math.abs(bu - bl)));
  return Math.abs(au - bu) <= tol && Math.abs(al - bl) <= tol;
}
/** Pure: whether a pattern of any catalogue name on `p`'s band was already drafted for `channel` within the chart's lookback. */
export function bandDrafted(p, channel, history, now = Date.now()) {
  const since = now - patternLookbackMs(p?.chart);
  return (history ?? []).some((h) => {
    const o = patternOfId(h?.id);
    if (!o || o.channel !== channel || o.pattern === p?.pattern) return false;
    const at = Date.parse(h?.created_at);
    if (Number.isFinite(at) && at < since) return false;
    return sameBand(o, p);
  });
}
/** Catalogue order: a pattern's chapter, lowest first; a pattern without one after those with one, in its given order. */
const byCatalogue = (list) => list.map((p, i) => ({ p, i })).sort((a, b) => (Number(a.p.chapter) || Infinity) - (Number(b.p.chapter) || Infinity) || a.i - b.i).map((x) => x.p);

function draft({ id, kind, channel, text, now, overlay = null }) {
  const guardian = checkContentDraft({ text, chart: false, decisionTimes: [], allowLevels: true, now });
  return { id, kind, channel, text, image_url: null, window: null, decision_times: [], guardian, overlay, status: !guardian.pass ? "blocked" : initialStatus(channel) };
}

const num = (x) => (Number.isFinite(Number(x)) ? Math.round(Number(x) * 100) / 100 : null);
const zoneOf = (z) => ({ role: z.role, low: num(z.low), high: num(z.high), strength: z.strength ?? null });
/**
 * Pure: what the Instagram card draws on TradingView's chart (src/card.mjs). The same numbers as the text, never
 * more: the price when read, the zones nearest to it (at most two supply above and two demand below, and the zone the
 * price is in), and for a pattern post its lines and measured projection. Only for channels with an image.
 */
export function overlayOf(analysis, { pattern = null, maxZones = 2, liquidity = null } = {}) {
  const price = num(analysis?.price);
  const zones = (analysis?.zones ?? []).filter((z) => num(z.low) != null && num(z.high) != null);
  const by = (role, sort) => zones.filter((z) => z.role === role).sort(sort).slice(0, maxZones).map(zoneOf);
  const out = {
    price,
    zones: [...by("supply", (a, b) => a.low - b.low), ...by("at_price", () => 0).slice(0, 1), ...by("demand", (a, b) => b.high - a.high)]
  };
  // smc_ict: the liquidity levels the map's text shows (`liquidity`), drawn as levels to watch; never on a pattern card.
  if (!pattern && Array.isArray(liquidity) && liquidity.length) out.liquidity = liquidity.map((l) => ({ kind: l.kind, low: num(l.low), high: num(l.high), side: l.side }));
  if (pattern) {
    out.pattern = { name: String(pattern.name ?? "").slice(0, 60), chart: pattern.chart, status: pattern.status, direction: pattern.direction ?? null,
      upper: num(pattern.upper), lower: num(pattern.lower), projection: pattern.status === "confirmed" && saneProjection(pattern, price) != null ? num(saneProjection(pattern, price)) : null,
      ...(linesOf(pattern) ? { lines: linesOf(pattern) } : {}) };
  }
  return out;
}
/** The liquidity levels a map's text kept (a channel short of room drops them first): the card draws no more than that. */
export const shownLiquidity = (analysis, text, perSide) => mapLiquidity(analysis, { perSide }).filter((l) => String(text ?? "").includes(liquidityLine(l)));
/** Channels whose post is media made from the card (Instagram: the card; YouTube and TikTok: the video). */
export const hasImage = (channel) => initialStatus(channel) === "needs_image" || initialStatus(channel) === "needs_video";
/** A pattern's two lines as the xauusd analysis gives them ({ from, to, upper: [start, end], lower: [...] }), checked. */
function linesOf(p) {
  const l = p?.lines;
  const pair = (v) => Array.isArray(v) && v.length === 2 && v.every((x) => num(x) != null) ? v.map(num) : null;
  if (!l || !Number.isFinite(Date.parse(l.from)) || !Number.isFinite(Date.parse(l.to)) || Date.parse(l.from) >= Date.parse(l.to)) return null;
  const upper = pair(l.upper), lower = pair(l.lower);
  return upper && lower ? { from: new Date(Date.parse(l.from)).toISOString(), to: new Date(Date.parse(l.to)).toISOString(), upper, lower } : null;
}

/**
 * Pure: the drafts of one run. `postedToday` is how many pattern drafts each channel already has today;
 * `known` the pattern keys already drafted, `history` the recent pattern drafts ({ id, created_at }), so a confirmed
 * pattern is posted once while xauusd keeps it, even as its lines move (patternDrafted).
 */
export function analysisDrafts(analysis, { now = Date.now(), channels = CHANNELS, levelsRun = false, postedToday = {}, known = new Set(), knownLevels = new Set(), history = [], seenBefore = new Set(), patternCharts = null, maps: withMaps = true, skipped = null } = {}) {
  const day = new Date(now).toISOString().slice(0, 10);
  const out = [];
  const perChart = Boolean(analysis?.zones_by_chart && analysis?.closed);
  const maps = perChart && withMaps ? dueChartMaps(analysis, { now, known: knownLevels }) : [];
  for (const channel of channels.filter((c) => CHANNELS.includes(c))) {
    for (const m of maps) {
      // Instagram: maps at H4 and D1 closes only (src/ig-budget.mjs; owner 2026-12-08).
      if (channel === IG_CHANNEL && !igMapAllowed(m.charts)) continue;
      const text = chartMapText(analysis, m, { channel });
      const zones = m.charts.flatMap((c) => analysis.zones_by_chart[c] ?? []);
      const liquidity = shownLiquidity(analysis, text, m.charts.length > 1 ? 1 : 2);
      // a structure map's card draws what its text shows (owner 2026-12-04: "sesuaikan juga gambarnya")
      const overlay = structureOverlay(analysis, m, text, liquidity) ?? overlayOf({ ...analysis, zones }, { maxZones: 3, liquidity });
      if (text) out.push(draft({ id: chartMapId(m.charts, m.closed, channel), kind: "key_levels", channel, text, now, overlay: { ...overlay, chart: m.charts[0] } }));
    }
    if (levelsRun && withMaps && !perChart) {
      const text = keyLevelsText(analysis, { channel });
      if (text) out.push(draft({ id: `levels:${day}:${channel}`, kind: "key_levels", channel, text, now, overlay: overlayOf(analysis, { maxZones: 3, liquidity: shownLiquidity(analysis, text, 2) }) }));
    }
    let room = MAX_PATTERN_DRAFTS_PER_DAY - (Number(postedToday[channel]) || 0);
    const bands = [];
    for (const p of byCatalogue(draftedPatterns(analysis).filter((x) => !patternCharts || patternCharts.includes(x.chart)))) {
      const capped = !UNCAPPED_PATTERN_CHARTS.includes(p.chart);
      if (capped && room <= 0) continue;
      const id = `pattern:${patternKey(p)}:${channel}`;
      // one post per chart and band: a pattern earlier in the catalogue on the same lines takes it, this run or before
      if (bands.some((b) => sameBand(b, p))) continue;
      bands.push(p);
      if (known.has(id) || seenBefore.has(patternSeenKey(p)) || patternDrafted(p, channel, history, now) || bandDrafted(p, channel, history, now) || patternCooling(p, channel, history, now)) continue;
      // Only a fresh breakout (owner 2026-11-27: "setuju aturan breakout maksimal 2 candle").
      const fresh = breakoutState(p.chart, p.confirmed_at_ms, Number.isFinite(Date.parse(analysis?.at ?? "")) ? Date.parse(analysis.at) : now, analysis?.closed?.[p.chart]);
      if (fresh !== "fresh") { skipped?.push({ id, channel, reason: BREAKOUT_SKIP[fresh] }); continue; }
      // The move is done before the post would go out: not posted (owner 2026-11-27, "setuju"; 18:09 M15 wedge).
      if (projectionReached(p, analysis?.price)) { skipped?.push({ id, channel, reason: "projection_reached" }); continue; }
      const text = patternText(p, analysis, { channel });
      if (!text) continue;
      out.push(draft({ id, kind: "pattern", channel, text, now, overlay: overlayOf(analysis, { pattern: p }) }));
      if (capped) room -= 1;
    }
  }
  return out;
}

// ---- Live patterns (owner 2026-11-27): every chart read every 5 minutes, an invalidated pattern posted, an hourly recap ----
// "berlaku juga untuk 1H/4H/1D termasuk jika ada pattern invalidated tertrigger, dan setiap jam perlu recap pattern apa
// yang sedang aktif dengan target harganya dan pattern apa yang invalidated. karena recap jadi tidak perlu gambar."
// The two new kinds are text only, in the owner's approved words (the templates of 2026-11-27, "Setuju template"),
// on the text channels; they count as the Chart pattern kind for a channel's kinds and auto-approve ("Ya, auto-approve").

/** The text-only kinds of the pattern family: never a card, whatever the channel's format. */
export const PATTERN_INVALIDATED = "pattern_invalidated";
export const PATTERN_RECAP = "pattern_recap";
export const TEXT_ONLY_KINDS = Object.freeze([PATTERN_RECAP]);
/** The kind a channel's settings' kinds read for a draft's kind. */
// cta-repurpose's weekly review (owner 2026-12-02: "Weekly review series", "Auto-approve both") is a review of the record:
// it follows the Daily recap kind. cta-carousel's daily carousel and cta-story's daily story are kinds of their own in a
// channel's kinds (owner 2026-12-04: "Pisahkan saklarnya"; KINDS in src/settings.mjs), not the Key-level map's.
export const KIND_FAMILY = Object.freeze({ [PATTERN_INVALIDATED]: "pattern", [PATTERN_RECAP]: "pattern", weekly_review: "daily_recap", reel: "key_levels", harmonic_invalidated: "harmonic" });
/**
 * The kind a channel's auto-approve reads for a draft's kind: KIND_FAMILY. The carousel, the story and the reel are
 * approved only by their own auto kinds (owner 2026-12-04: "carousel dan reel belum ada pilihan di auto approve";
 * AUTO_KINDS, AUTO_SPLIT in src/settings.mjs keeps what a row saved before had).
 */
export const AUTO_FAMILY = KIND_FAMILY;
/** Kinds never approved through their family's auto-approve, only by their own (E4: Instagram's reel, "reel"). */
export const MANUAL_KINDS = Object.freeze(["reel"]);
export const kindFamily = (kind) => KIND_FAMILY[kind] ?? kind;
/** The hourly recap goes to these channels (owner 2026-11-27: "Threads + Telegram"). */
export const PATTERN_RECAP_CHANNELS = Object.freeze(["threads", "telegram"]);
/** The ledger of posted confirmed patterns (studio setting): what an invalidation is checked against. */
export const PATTERN_LEDGER_KEY = "pattern_ledger";
export const PATTERN_RECAP_KEY = "pattern_recap_last";
const CHART_ORDER = ["D1", "H4", "H1", "M15"];

/** Pure: what a confirmed pattern post said fails it: a candle closing back past the other line. */
export function failOf(p) {
  const up = p?.direction === "up";
  return { side: up ? "below" : "above", level: up ? Number(p?.lower) : Number(p?.upper), line: up ? Number(p?.upper) : Number(p?.lower) };
}
/** Pure: a ledger entry for a confirmed pattern as it was drafted (its lines, its fail level, its sane projection). */
export function ledgerEntry(p, analysis, now = Date.now()) {
  const f = failOf(p);
  return { key: `${p.chart}:${p.pattern}`, chart: p.chart, pattern: p.pattern, name: String(p.name ?? p.pattern).slice(0, 60), direction: p.direction,
    upper: num(p.upper), lower: num(p.lower), side: f.side, level: num(f.level), projection: saneProjection(p, analysis?.price), at: new Date(now).toISOString() };
}
/**
 * Pure: the ledger after this reading. A new confirmed draft adds its pattern (one entry per chart and name; a newer
 * one replaces an older); an entry leaves after its chart's lookback. An entry is invalidated, once, when the reading
 * shows its pattern busted, or confirmed the other way: a candle closed back past the line its post named (the
 * post's own words: "The pattern fails if … closes back below …"). Back inside its lines is not a failure; a pattern
 * no longer read (its projection reached, or old) is not one either.
 */
export function updateLedger(ledger, analysis, { drafted = [], now = Date.now() } = {}) {
  const items = new Map((Array.isArray(ledger) ? ledger : []).filter((e) => e?.key && Date.parse(e.at) >= now - patternLookbackMs(e.chart)).map((e) => [e.key, { ...e }]));
  for (const p of drafted) items.set(`${p.chart}:${p.pattern}`, ledgerEntry(p, analysis, now));
  const invalidated = [];
  for (const e of items.values()) {
    if (e.invalidated_at) continue;
    const p = (analysis?.patterns ?? []).find((x) => x.chart === e.chart && x.pattern === e.pattern);
    if (!p) continue;
    if (p.status === "busted" || (p.status === "confirmed" && p.direction && e.direction && p.direction !== e.direction)) {
      e.invalidated_at = new Date(now).toISOString();
      // when the bust was confirmed (xauusd's confirmed_at_ms), for the fresh-breakout rule of its post
      e.bust_at_ms = Number.isFinite(Number(p.confirmed_at_ms)) && Number(p.confirmed_at_ms) > 0 ? Number(p.confirmed_at_ms) : null;
      invalidated.push(e);
    }
  }
  return { ledger: [...items.values()], invalidated };
}

/** Pure: the post of an invalidated pattern, text only (owner's approved template of 2026-11-27). */
export function invalidatedText(e, analysis, { channel = "threads" } = {}) {
  const lines = [`Education · Pattern invalidated · XAUUSD ${e.chart}`, `${e.name} · direction ${e.direction === "up" ? "up" : e.direction === "down" ? "down" : "unclear"}`, "",
    `${an(e.chart).replace(/^a/, "A")} candle closed back ${e.side} ${f2(e.level)}: the breakout did not hold.`];
  if (e.projection != null) lines.push(`Its measured projection ${f2(e.projection)} no longer applies.`);
  // the structure after the failure (R6, material plan M3): only with xauusd's swing and internal directions
  const sc = readChart(e.chart), s = readOf(analysis)?.structure?.[sc];
  if (structureDirs(s) && structureLine(s)) lines.push(`Structure after the failure: ${sc} ${structureLine(s).replace(/^Structure: /, "")}.`);
  if (analysis?.price != null) lines.push(`Price when read: ${f2(analysis.price)} · ${clock12(analysis.at)} UTC`);
  return finish(lines, channel);
}
export const invalidatedId = (e, channel) => `pinvalid:${e.chart}:${e.pattern}:${Math.round(e.upper)}:${Math.round(e.lower)}:${channel}`;

/**
 * Pure: the confirmed patterns active in a reading, largest chart first, then catalogue order; one per chart and band,
 * as the posts are (`sameBand`; 27 Nov 16:09, the first recap listed H4 Diamond Bottom and H4 Measured Move Up on the
 * same 3607.25 breakout).
 */
export function activePatterns(analysis) {
  const list = byCatalogue((analysis?.patterns ?? []).filter((p) => p.status === "confirmed" && CHART_ORDER.includes(p.chart)));
  const kept = [];
  for (const p of list) if (!kept.some((k) => sameBand(k, p))) kept.push(p);
  return kept.sort((a, b) => CHART_ORDER.indexOf(a.chart) - CHART_ORDER.indexOf(b.chart));
}
const activeLine = (p, price, read = null) => {
  const proj = saneProjection(p, price);
  const shown = proj == null ? "" : projectionReached(p, price) ? " · measured projection reached" : ` · measured projection ${f2(proj)}${projectionZone(p.chart, read, proj)}`;
  return `• ${p.chart} ${p.name} · ${p.direction === "up" ? "up" : p.direction === "down" ? "down" : "unclear"} · breakout ${f2(failOf(p).line)}${shown}`;
};
const invalidLine = (e) => `• ${e.chart} ${e.name} · closed back ${e.side} ${f2(e.level)}`;
/** Pure: what a recap says, for the "nothing changed" check: its charts, the active patterns' lines and the invalidated keys. */
export const recapSignature = (active, invalidated, charts = []) => JSON.stringify([charts, active.map((p) => `${p.chart}:${p.pattern}:${p.direction}:${Math.round(p.upper)}:${Math.round(p.lower)}`), invalidated.map((e) => `${e.key}@${e.invalidated_at}`)]);
const CHART_MS = Object.freeze({ M15: 900_000, H1: 3_600_000, H4: 4 * 3_600_000, D1: 24 * 3_600_000 });
/**
 * Pure: the recap at this reading's close (owner 2026-11-27: "Recap ubah per closing candle sesuai timeframe saja
 * kecuali pattern 15m, tetap mengikuti per 1H"; "1A": the charts that close together in one post, as the key-level
 * map): the H1 close, with M15, every hour; H4 and D1 joined at their own closes. Null when the H1 close is not fresh.
 */
export function recapClose(analysis, now = Date.now()) {
  const h1 = Date.parse(analysis?.closed?.H1 ?? "");
  if (!Number.isFinite(h1) || now - h1 > MAP_FRESH_MINUTES * 60_000 || h1 > now + 60_000) return null;
  const closing = MAP_CHARTS.filter((c) => Date.parse(analysis?.closed?.[c] ?? "") === h1);
  return { closeIso: new Date(h1).toISOString(), title: closing, charts: [...closing, "M15"] };
}
/**
 * Pure: the pattern recap at a close, text only (the owner's approved template of 2026-11-27, per close: "1A", and
 * "2A": the invalidated part always shown, "none" when empty): the close's charts' active confirmed patterns with
 * their measured projection, and those invalidated since the last close. Too long for the channel: the active list
 * loses its last lines (the smallest charts), then the invalidated list; never the title, the price, the closing line
 * or the disclaimer.
 */
export function patternRecapText({ active, invalidated, analysis, closeIso, title = ["H1"] }, { channel = "threads" } = {}) {
  const price = analysis?.price, read = readOf(analysis);
  let act = active.map((p) => activeLine(p, price, read)), inv = invalidated.map(invalidLine);
  // the read at the close (material plan M3), given up first when the text is too long
  let top = recapRead(read);
  const build = () => {
    const lines = [`Education · XAUUSD pattern recap · ${title.join(" + ")} close · ${clock12(closeIso)} UTC`];
    if (price != null) lines.push(`Price when read: ${f2(price)}`);
    if (top) lines.push(top);
    if (act.length) lines.push("", "Active (confirmed):", ...act);
    lines.push("", ...(inv.length ? ["Invalidated since the last close:", ...inv] : ["Invalidated since the last close: none"]));
    lines.push("", "Patterns fail often; a measured projection is analysis, not a trade objective.");
    const tail = ["", channel === "x" ? SHORT_DISCLAIMER : ANALYSIS_DISCLAIMER, ...[ANALYSIS_HASHTAGS[channel] ?? ""].filter(Boolean)];
    return [...lines, ...tail].join("\n");
  };
  const max = TEXT_LIMITS[channel] ?? 500;
  let text = build();
  if (text.length > max && top) { top = null; text = build(); }
  while (text.length > max && (act.length || inv.length)) { if (act.length) act = act.slice(0, -1); else inv = inv.slice(0, -1); text = build(); }
  return text.length <= max && (act.length || inv.length) ? text : null;
}
export const patternRecapId = (closeIso, channel) => `precap:${String(closeIso).slice(0, 13).replace(/[-:]/g, "")}:${channel}`;

/** Pure: the invalidation drafts for the channels where the pattern's confirmed post went out. */
export function invalidationDrafts(invalidated, analysis, { channels = [], now = Date.now() } = {}) {
  const out = [];
  for (const e of invalidated) for (const channel of channels) {
    const text = invalidatedText(e, analysis, { channel });
    // With its card (owner 2026-11-27: "dengan gambarnya dan hanya 1x posting termasuk jika terjadi invalidated"): the
    // pattern's lines as read now, no projection (it no longer applies).
    const p = (analysis?.patterns ?? []).find((x) => x.chart === e.chart && x.pattern === e.pattern) ?? e;
    // Only its own lines (orchestrator review of #115): no zone, no projection, no other level.
    const overlay = { ...overlayOf(analysis, { pattern: { ...p, name: e.name, chart: e.chart, status: "invalidated", direction: e.direction, projection: null } }), zones: [] };
    if (text) out.push(draft({ id: invalidatedId(e, channel), kind: PATTERN_INVALIDATED, channel, text, now, overlay }));
  }
  return out;
}
/**
 * Pure: the recap drafts at this reading's close, or none when there is no fresh H1 close, nothing to list (no active
 * pattern and none invalidated: "Lewati"), or the same as the last one. `ledger`: the ledger's entries; an entry of the
 * close's charts invalidated within its chart's last candle is listed.
 */
export function patternRecapDrafts(analysis, { ledger = [], lastSignature = null, channels = PATTERN_RECAP_CHANNELS, now = Date.now() } = {}) {
  const close = recapClose(analysis, now);
  if (!close) return { drafts: [], skipped: "no_close" };
  const end = Date.parse(close.closeIso);
  const active = activePatterns(analysis).filter((p) => close.charts.includes(p.chart));
  const invalidated = (ledger ?? []).filter((e) => close.charts.includes(e.chart) && e.invalidated_at && Date.parse(e.invalidated_at) > end - (CHART_MS[e.chart] ?? 3_600_000) && Date.parse(e.invalidated_at) <= now);
  const sig = recapSignature(active, invalidated, close.charts);
  if ((!active.length && !invalidated.length) || sig === lastSignature) return { drafts: [], signature: sig, skipped: !active.length && !invalidated.length ? "empty" : "unchanged" };
  const drafts = [];
  for (const channel of channels.filter((c) => PATTERN_RECAP_CHANNELS.includes(c))) {
    const text = patternRecapText({ active, invalidated, analysis, closeIso: close.closeIso, title: close.title }, { channel });
    if (text) drafts.push(draft({ id: patternRecapId(close.closeIso, channel), kind: PATTERN_RECAP, channel, text, now }));
  }
  return { drafts, signature: sig, charts: close.charts };
}

/**
 * Pure: whether a reading would make a pattern draft: a confirmed pattern of a pattern chart not in the seen set, or a
 * ledger entry it shows busted or confirmed the other way. The 5-minute pass reads the price only then.
 */
export function patternsDue(analysis, { seen = [], ledger = [], now = Date.now() } = {}) {
  const was = new Set(seen);
  if (draftedPatterns(analysis).some((p) => PATTERN_CHARTS.includes(p.chart) && !was.has(patternSeenKey(p)))) return true;
  return updateLedger(ledger, analysis, { now }).invalidated.length > 0;
}
