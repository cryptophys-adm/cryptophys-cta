// Harmonic pattern alerts (owner 2026-12-03: "buatkan signal harmonic pattern untuk CTA dan akan mengirimkan signal
// otomatis tidak terbatas waktu untuk semua timeframe, untuk setiap pattern yang terbentuk fit, lengkap dengan informasi
// PRZ & Risk Boundaries."). From xauusd's read-only `PublicProjection.harmonics()` (xauusd PR 848's field list), in a
// fixed English template (no model text, cta-write stays out), always with its card (owner 2026-12-03: "contentnya harus
// disertai gambar tidak hanya text"): TradingView's chart with our overlay (the XABCD legs, the PRZ box, the invalidation
// line, T1/T2; src/card.mjs). The post is analysis and education (AGENTS.md rule 3): the PRZ as a zone, information only;
// the risk boundary as the pattern's own invalidation (the detector's level, never re-derived: "the pattern is invalid if
// a candle closes below …"); T1/T2 as the pattern's own measured levels; never an entry, stop, take profit,
// BUY/SELL/LONG/SHORT, lot or rating.
//
// Once per pattern (its stable id), when D has formed in the PRZ (state D_IN_PRZ, or REVERSAL_CONFIRMED when that is the
// first state seen with D); never PRZ_PROJECTED (D not formed, the score provisional). One follow-up when that pattern is
// invalidated, on the channels where its post went out. Off in every channel until an approver ticks the kind (settings
// `kinds`); the charts per channel (`harmonic_charts`; 1m off by default). No daily cap (outsideDailyMax) and no posting
// window; each draft expires after its chart's HARMONIC_TTL_MINUTES.
//
// Fail closed: an answer that is not the expected shape, or not in mode "on", drafts nothing; a pattern with an unknown
// chart, state or field, a missing or impossible number, a chart whose status is not "ok", or a D without its levels
// drafts nothing for that pattern.
import { checkContentDraft } from "./guardian.mjs";
import { clock12 } from "./drafts.mjs";
import { TEXT_LIMITS } from "./channels.mjs";
import { closingLines } from "./analysis-drafts.mjs";
import { przZoneLine, przPoolLine } from "./market-read.mjs";

export const HARMONIC = "harmonic";
export const HARMONIC_INVALIDATED = "harmonic_invalidated";
export const HARMONICS_VERSION = "cryptophys.public-harmonics.v1";

/**
 * The one chart table: the RPC's name → this Worker's code (the pattern posts' M15/H1/H4/D1), the label posts show, the
 * candle's words, and its bar length.
 */
export const CHART_TABLE = Object.freeze({
  "1m": Object.freeze({ code: "M1", label: "1m", candle: "a 1m candle", bar: 60_000 }),
  "5m": Object.freeze({ code: "M5", label: "5m", candle: "a 5m candle", bar: 300_000 }),
  "15m": Object.freeze({ code: "M15", label: "15m", candle: "a 15m candle", bar: 900_000 }),
  "1H": Object.freeze({ code: "H1", label: "H1", candle: "an H1 candle", bar: 3_600_000 }),
  "4H": Object.freeze({ code: "H4", label: "H4", candle: "an H4 candle", bar: 4 * 3_600_000 }),
  daily: Object.freeze({ code: "D1", label: "daily", candle: "a daily candle", bar: 24 * 3_600_000 })
});
const BY_CODE = Object.freeze(Object.fromEntries(Object.values(CHART_TABLE).map((c) => [c.code, c])));
export const HARMONIC_CHART_OF = Object.freeze(Object.fromEntries(Object.entries(CHART_TABLE).map(([k, c]) => [k, c.code])));
/**
 * The charts this kind posts from: 5m up (owner 2026-12-03: "koreksi untuk menghindari noise content harmonic invalidated,
 * hanya posting yang didukung trend dan TF mulai 5m saja"), then 15m up (owner 2026-12-04: "ternyata terlalu noise kalau
 * harmonic 5m diposting di CTA karena terlambat 10menit. Jadi tidak perlu di post saja"). The RPC's 1m and 5m are read
 * (their keys are known) but never posted, offered or previewed; a stored setting that still names one drops it
 * (RETIRED_CHARTS).
 */
export const HARMONIC_CHARTS = Object.freeze(["M15", "H1", "H4", "D1"]);
export const RETIRED_CHARTS = Object.freeze(["M1", "M5"]);
/**
 * How many a chart makes, from xauusd's study of 13 trading days (2026-11-18 to 12-02, the same detector): posts (D in the
 * PRZ or a reversal) a day, mean and max, and invalidations a day, before the trend filter (fewer pass it). Shown beside
 * each chart in the studio.
 */
// `with_trend`: xauusd's HMTF-TREND study, the patterns with the higher-timeframe trend (5m up together: about 8.5 a
// day, peaking near 25). The filter's measured effect is volume only: those patterns did not show better outcomes.
// M5 stays for the record (retired 2026-12-04): the studio lists HARMONIC_CHARTS only.
export const HARMONIC_VOLUME = Object.freeze({
  M5: Object.freeze({ mean: 18, max: 33, invalidated: 15, with_trend: Object.freeze({ mean: 7.3, max: 22 }) }),
  M15: Object.freeze({ mean: 5, max: 21, invalidated: 4.5, with_trend: Object.freeze({ mean: 1.2, max: 5 }) }),
  // H1, H4, daily: with the trend, none in the 13 days studied (HMTF-TREND): "rare" in the studio.
  H1: Object.freeze({ mean: 0.5, max: 2, invalidated: 0.6, with_trend: Object.freeze({ mean: 0, max: 0 }) }),
  H4: Object.freeze({ mean: 0.2, max: 1, invalidated: 0, with_trend: Object.freeze({ mean: 0, max: 0 }) }),
  D1: Object.freeze({ mean: 0, max: 0, invalidated: 0, with_trend: Object.freeze({ mean: 0, max: 0 }) })
});
/** On by default once a channel takes the kind. */
export const HARMONIC_DEFAULT_CHARTS = Object.freeze(["M15", "H1", "H4", "D1"]);
/**
 * The channels that post the card with its text: Threads and Telegram (the card as their image, whatever their format),
 * Instagram (the card). Not X: its 280 characters cannot hold the PRZ, the invalidation and both levels with the
 * disclaimer, and the post is never cut short. Not YouTube or TikTok: their media is a video made for other kinds.
 */
export const HARMONIC_CHANNELS = Object.freeze(["threads", "telegram", "instagram"]);

/**
 * How long a harmonic draft may still be approved or published, per chart, in minutes: never longer than the analysis
 * limit (ANALYSIS_TTL_HOURS, 2 h), and on the small charts a few of its bars (a 5m pattern is old after half an hour).
 */
// M5 stays: a 5m draft made before the retirement still expires on time.
export const HARMONIC_TTL_MINUTES = Object.freeze({ M5: 30, M15: 60, H1: 120, H4: 120, D1: 120 });
/** A pattern is posted only while D's forming is fresh: within this many of its chart's bars of the chart's last close. */
export const HARMONIC_FRESH_BARS = 3;
/** How far back the follow-up and the once-only check read the drafts: 120 of the chart's bars, as the chart patterns. */
export const harmonicLookbackMs = (chart) => 120 * (BY_CODE[chart]?.bar ?? BY_CODE.D1.bar);
export const HARMONIC_LOOKBACK_MS = harmonicLookbackMs("D1");

// In xauusd's stage order (PR 848): each chart's patterns come REVERSAL_CONFIRMED, D_IN_PRZ, PRZ_PROJECTED, FORMING_XABC,
// then the dead ones.
export const STATES = Object.freeze(["REVERSAL_CONFIRMED", "D_IN_PRZ", "PRZ_PROJECTED", "FORMING_XABC", "INVALIDATED", "EXPIRED"]);
/** The states a post is made from: D has formed in the PRZ. */
export const POSTED_STATES = Object.freeze(["D_IN_PRZ", "REVERSAL_CONFIRMED"]);
export const PATTERNS = Object.freeze(["gartley", "bat", "butterfly", "crab", "deep_crab", "cypher", "shark"]);
/** The fields of xauusd PR 848: any other field fails the pattern (or the answer) closed. */
export const PATTERN_FIELDS = Object.freeze(["id", "chart", "pattern", "name", "direction", "state", "live", "scale_k", "points", "prz", "invalidation", "targets", "progress", "geometry_score", "geometry_provisional", "d_formed_ms", "reversal_confirmed_ms", "ended", "trend"]);
const TREND_BIAS = Object.freeze(["up", "down", "mixed"]);
/**
 * Pure: xauusd PR-H4's per-pattern `trend` ({ charts, bias, with }: the higher timeframes' swing bias, `with` true only
 * when it agrees with the pattern's direction), read: null when absent (optional until PR-H4 merges), { error } when its
 * shape is not that, else { charts: [codes], bias, with, structure: { <code>: "up" | "down" | null } } (each chart's own
 * swing trend, for the split line).
 */
export function readTrend(t) {
  if (t === undefined || t === null) return null;
  if (!keysOnly(t, ["charts", "bias", "with"]) || !t.charts || typeof t.charts !== "object" || Array.isArray(t.charts)) return { error: "bad_trend" };
  if (Object.keys(t.charts).some((k) => !CHART_TABLE[k])) return { error: "bad_trend" };
  if (!(t.bias === null || TREND_BIAS.includes(t.bias)) || !(t.with === null || typeof t.with === "boolean")) return { error: "bad_trend" };
  const dir = (v) => (v === "up" || v === "down" ? v : null);
  return { charts: Object.keys(t.charts).map((k) => CHART_TABLE[k].code), bias: t.bias, with: t.with,
    structure: Object.fromEntries(Object.entries(t.charts).map(([k, v]) => [CHART_TABLE[k].code, dir(v)])) };
}
/** Words a harmonic post never uses (beyond the fit line's own "not a probability"): the trend is described, never sold. */
export const TREND_WORDS_NEVER = Object.freeze(["probability", "confirmed", "strong", "high-confidence"]);
/** Pure: whether a pattern is with the higher-timeframe trend: `with` true, its bias the pattern's way, its charts named. */
export const withTrend = (p) => p?.trend?.with === true && p.trend.bias === (p.direction === "bullish" ? "up" : "down") && p.trend.charts.length > 0;
/**
 * Pure: whether a pattern is against the higher-timeframe trend: `with` false, its bias the other way (never "mixed" or
 * unknown), its charts named. Such a pattern is posted only once its reversal is confirmed (owner 2026-12-04: option 2,
 * "Izinkan pola yang melawan tren khusus yang sudah REVERSAL_CONFIRMED", with the line "Against the higher-timeframe
 * trend"), and its freshness is the confirmation's, not D's.
 */
export const againstTrend = (p) => p?.trend?.with === false && p.trend.bias === (p.direction === "bullish" ? "down" : "up") && p.trend.charts.length > 0;
/**
 * Pure: whether the higher timeframes are split: bias "mixed", `with` false, exactly two charts named, one structure up
 * and the other down (xauusd's htfBiasOf: "mixed" only when both read and disagree). Treated as a pattern against the
 * trend (owner 2026-12-04: "ya, buat PR-nya", to posting a mixed-trend pattern once its reversal is confirmed, with the
 * line "Higher timeframes split (... structure down, ... structure up)"): confirmed only, fresh by its confirmation, and
 * its line never dropped.
 */
export const splitTrend = (p) => {
  const t = p?.trend;
  if (!(t?.with === false && t.bias === "mixed" && t.charts.length === 2 && t.structure)) return false;
  const dirs = t.charts.map((c) => t.structure[c]);
  return dirs.every((d) => d === "up" || d === "down") && dirs[0] !== dirs[1];
};
/** Pure: a pattern posted only once confirmed: against the trend, or the higher timeframes split. */
export const counterTrend = (p) => againstTrend(p) || splitTrend(p);
export const ANSWER_FIELDS = Object.freeze(["version", "mode", "at_close_ms", "charts", "patterns", "unchanged"]);
const TARGET_FIELDS = ["leg", "t1", "t2", "t1_reached", "t2_reached", "t1_reached_ms", "t2_reached_ms"];
const POINTS = ["X", "A", "B", "C", "D"];
const LEG = Object.freeze({ AD: "A–D", CD: "C–D" });
const ID = /^hp-[0-9a-f]{8}$/;
const NAME = /^[A-Za-z0-9 .'-]{2,40}$/;

const pos = (x) => typeof x === "number" && Number.isFinite(x) && x > 0;
const msOrNull = (x) => (x === null ? null : pos(x) ? x : undefined);
const keysOnly = (o, allowed) => o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).every((k) => allowed.includes(k));

/**
 * Pure: one pattern checked and normalized, or { error } saying why it is left out. With D: all five points in time
 * order, the PRZ, the invalidation level; a bullish invalidation at or below the PRZ and below D, a bearish one the
 * mirror; T1/T2 (when present) beyond D in order, with their leg.
 */
export function readPattern(p) {
  if (!keysOnly(p, PATTERN_FIELDS)) return { error: "unknown_field" };
  const c = CHART_TABLE[p.chart];
  if (!c) return { error: "unknown_chart" };
  if (!STATES.includes(p.state)) return { error: "unknown_state" };
  if (typeof p.id !== "string" || !ID.test(p.id)) return { error: "bad_id" };
  if (!PATTERNS.includes(p.pattern) || typeof p.name !== "string" || !NAME.test(p.name)) return { error: "bad_name" };
  if (p.direction !== "bullish" && p.direction !== "bearish") return { error: "bad_direction" };
  // `ended` (xauusd PR 848): null while live, { reason, at_ms } once dead; the outcome log reads it as sent.
  const ended = p.ended === undefined || p.ended === null ? null
    : keysOnly(p.ended, ["reason", "at_ms"]) && ["invalidated", "expired"].includes(p.ended.reason) && pos(p.ended.at_ms) ? { reason: p.ended.reason, at_ms: p.ended.at_ms } : undefined;
  if (ended === undefined) return { error: "bad_ended" };
  const out = { id: p.id, chart: c.code, pattern: p.pattern, name: p.name, direction: p.direction, state: p.state, ended };
  // Before D the rest is not needed (and not posted).
  if (!POSTED_STATES.includes(p.state) && p.state !== "INVALIDATED") return out;
  if (!keysOnly(p.points, POINTS) || POINTS.some((k) => !p.points[k])) return { error: "no_d" };
  const points = {};
  for (const k of POINTS) {
    const q = p.points[k];
    if (!keysOnly(q, ["price", "time_ms"]) || !pos(q.price) || !pos(q.time_ms)) return { error: "bad_points" };
    points[k] = { price: q.price, time: q.time_ms };
  }
  if (POINTS.some((k, i) => i && points[k].time <= points[POINTS[i - 1]].time)) return { error: "points_out_of_order" };
  if (!keysOnly(p.prz, ["low", "high"]) || !pos(p.prz.low) || !pos(p.prz.high) || p.prz.low > p.prz.high) return { error: "bad_prz" };
  if (!keysOnly(p.invalidation, ["level", "basis"]) || !pos(p.invalidation.level) || !["x", "outer_prz"].includes(p.invalidation.basis)) return { error: "bad_invalidation" };
  if (typeof p.geometry_score !== "number" || !(p.geometry_score >= 0 && p.geometry_score <= 1) || typeof p.geometry_provisional !== "boolean") return { error: "bad_score" };
  if (!pos(p.d_formed_ms)) return { error: "bad_d_formed" };
  const up = p.direction === "bullish", D = points.D.price, inv = p.invalidation.level;
  if (!(up ? inv <= p.prz.low && inv < D : inv >= p.prz.high && inv > D)) return { error: "levels_not_sane" };
  // T1/T2: present once D exists (xauusd PR 848); none, and a post drafts nothing (never a post without its levels).
  const t = p.targets;
  if (!keysOnly(t, TARGET_FIELDS)) return { error: "bad_targets" };
  let targets = null;
  if (t.t1 != null || t.t2 != null) {
    if (!LEG[t.leg] || !pos(t.t1) || !pos(t.t2) || typeof t.t1_reached !== "boolean" || typeof t.t2_reached !== "boolean"
      || msOrNull(t.t1_reached_ms ?? null) === undefined || msOrNull(t.t2_reached_ms ?? null) === undefined) return { error: "bad_targets" };
    if (!(up ? D < t.t1 && t.t1 < t.t2 : D > t.t1 && t.t1 > t.t2)) return { error: "levels_not_sane" };
    targets = { leg: LEG[t.leg], t1: { price: t.t1, reached: t.t1_reached, at_ms: t.t1_reached_ms ?? null }, t2: { price: t.t2, reached: t.t2_reached, at_ms: t.t2_reached_ms ?? null } };
  }
  const trend = readTrend(p.trend);
  if (trend?.error) return { error: trend.error };
  return { ...out, points, prz: { low: p.prz.low, high: p.prz.high }, invalidation: inv, targets, trend,
    geometry_score: p.geometry_score, geometry_provisional: p.geometry_provisional, formed_at_ms: p.d_formed_ms,
    confirmed_at_ms: pos(p.reversal_confirmed_ms) ? p.reversal_confirmed_ms : null };
}

/**
 * Pure: the answer of harmonics() read, or { ok: false, reason } (fail closed): not an object, an unknown field or
 * version, a mode other than "on", no patterns list, an empty one, or unreadable charts. `unchanged` (the pass's
 * sinceCloseMs was the stored close): { ok: false, reason: "unchanged" }. Patterns that fail `readPattern`, or whose
 * chart is not "ok", are listed in `skipped`. `closed`: each "ok" chart's latest closed bar (by code).
 */
export function readHarmonics(res) {
  if (!res || typeof res !== "object" || Array.isArray(res)) return { ok: false, reason: "no_answer" };
  if (!keysOnly(res, ANSWER_FIELDS)) return { ok: false, reason: "unknown_field" };
  if (res.version !== HARMONICS_VERSION) return { ok: false, reason: "version" };
  if (res.unchanged === true) return { ok: false, reason: "unchanged", at_close_ms: res.at_close_ms ?? null };
  if (res.mode !== "on") return { ok: false, reason: `mode_${String(res.mode).slice(0, 10)}` };
  if (!Array.isArray(res.patterns)) return { ok: false, reason: "no_patterns" };
  if (!res.patterns.length) return { ok: false, reason: "empty" };
  if (!res.charts || typeof res.charts !== "object" || Array.isArray(res.charts)) return { ok: false, reason: "no_charts" };
  const closed = {};
  for (const [k, v] of Object.entries(res.charts)) {
    const c = CHART_TABLE[k];
    if (!c || !keysOnly(v, ["status", "reason", "closed_ms"]) || !["ok", "unread", "off"].includes(v.status)) return { ok: false, reason: "bad_charts" };
    if (v.status === "ok") { if (!pos(v.closed_ms)) return { ok: false, reason: "bad_charts" }; closed[c.code] = v.closed_ms; }
  }
  const patterns = [], skipped = [];
  for (const raw of res.patterns) {
    const p = readPattern(raw);
    const id = typeof raw?.id === "string" ? raw.id.slice(0, 64) : null;
    if (p.error) skipped.push({ id, reason: p.error });
    else if (closed[p.chart] == null) skipped.push({ id, reason: "chart_not_ok" });
    else patterns.push(p);
  }
  return { ok: true, patterns, skipped, closed, at_close_ms: pos(res.at_close_ms) ? res.at_close_ms : null };
}

const f2 = (x) => Number(x).toFixed(2);
const range = (lo, hi) => (f2(lo) === f2(hi) ? f2(lo) : `${f2(lo)}–${f2(hi)}`);
const title = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** "H1", "H1 and H4", "15m, H1 and H4". */
const andList = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
/** "As of the H1 close at 2:00 PM UTC": the chart's latest closed bar (harmonics() carries no price). */
const asOf = (p, closed) => (pos(closed?.[p.chart]) ? `As of the ${BY_CODE[p.chart].label} close at ${clock12(new Date(closed[p.chart]).toISOString())} UTC` : null);

/**
 * Pure: the text of a list of lines plus the closing block, dropping optional lines (`drop`, in order; an entry
 * [line, shorter] shortens a line instead) until it fits the channel; null when even the required lines do not fit.
 */
function fit(lines, drop, channel) {
  // The closing block every analysis post with a card carries (src/analysis-drafts.mjs closingLines), byte for byte.
  const tail = closingLines(channel, { chart: true });
  const max = TEXT_LIMITS[channel] ?? 500;
  let body = [...lines];
  const build = () => [...body.filter((l) => l != null)].join("\n").replace(/\n{3,}/g, "\n\n").replace(/\n+$/, "");
  for (const key of [null, ...drop]) {
    if (Array.isArray(key)) body = body.map((l) => (l === key[0] ? key[1] : l));
    else if (key) body = body.map((l, i) => (lines[i] != null && lines[i] === key ? null : l));
    const text = [build(), ...tail].join("\n");
    if (text.length <= max) return text;
  }
  return null;
}

/** Pure: the alert's text for one channel (fixed template), or null (no levels, or too long). */
export function harmonicText(p, read, { channel = "telegram" } = {}) {
  if (!p?.targets) return null;
  const up = p.direction === "bullish";
  const points = `X ${f2(p.points.X.price)} · A ${f2(p.points.A.price)} · B ${f2(p.points.B.price)} · C ${f2(p.points.C.price)} · D ${f2(p.points.D.price)}`;
  // A percent, as the Harmonics page labels it; a ratio fit, never a confidence or a win rate.
  const fitLine = `Geometry fit ${Math.round(p.geometry_score * 100)}%: how closely the ratios match, not a probability.`;
  const when = asOf(p, read?.closed);
  // The higher timeframes that carry it (owner 2026-12-03: "hanya posting yang didukung trend"): words only, no number,
  // and descriptive only: xauusd's HMTF-TREND study found no better outcome with the trend, so the line never implies a
  // higher probability, a stronger setup or a confirmation (TREND_WORDS_NEVER).
  const against = counterTrend(p);
  const trendLine = withTrend(p) ? `With the higher-timeframe trend (${andList(p.trend.charts.map((c) => BY_CODE[c].label))} structure ${p.trend.bias}).`
    : againstTrend(p) ? `Against the higher-timeframe trend (${andList(p.trend.charts.map((c) => BY_CODE[c].label))} structure ${p.trend.bias}).`
    : splitTrend(p) ? `Higher timeframes split (${p.trend.charts.map((c) => `${BY_CODE[c].label} structure ${p.trend.structure[c]}`).join(", ")}).` : null;
  const named = `${title(p.direction)} ${p.name} · D formed in the PRZ${p.state === "REVERSAL_CONFIRMED" ? " · reversal condition met" : ""}`;
  // the market read (material plan M3; `read.market`, the analysis' R1–R6, only when xauusd sends them): the zone the PRZ
  // overlaps and the nearest pool beyond it, given up first when the text is too long
  const przZone = przZoneLine(BY_CODE[p.chart].label, read?.market, p.prz.low, p.prz.high);
  const przPool = read?.market ? przPoolLine(read.market, { low: p.prz.low, high: p.prz.high, below: up }) : null;
  const lines = [
    `Education · Harmonic pattern · XAUUSD ${BY_CODE[p.chart].label}`,
    named,
    "",
    points,
    `PRZ (potential reversal zone, information only): ${range(p.prz.low, p.prz.high)}`,
    przZone,
    przPool,
    trendLine,
    `The pattern is invalid if ${BY_CODE[p.chart].candle} closes ${up ? "below" : "above"} ${f2(p.invalidation)}.`,
    `Pattern levels (0.382 / 0.618 of the ${p.targets.leg} leg): ${f2(p.targets.t1.price)} · ${f2(p.targets.t2.price)} (analysis, not trade objectives).`,
    // While D is in the PRZ, D and its levels move with each new extreme there (xauusd PR 848); fixed once the reversal
    // is confirmed. The invalidation does not move. One post per pattern all the same: no update when D moves.
    ...(p.state === "D_IN_PRZ" ? ["D and the pattern levels can still shift while price stays inside the PRZ."] : []),
    fitLine,
    when
  ];
  // Too long (Threads): the points first, then the fit line, then the time, then the trend line, and last the name line's "D formed in the
  // PRZ" (the title and the PRZ line still say it); never the title, the PRZ, the invalidation, the levels or the
  // shift line.
  // A pattern against the trend, or with the higher timeframes split, always says so: its trend line is never dropped
  // for length.
  return fit(lines, [...(przPool ? [przPool] : []), ...(przZone ? [przZone] : []), points, fitLine, when, ...(against ? [] : [trendLine]), [named, `${title(p.direction)} ${p.name}${p.state === "REVERSAL_CONFIRMED" ? " · reversal condition met" : ""}`]], channel);
}

/** Pure: the follow-up of an invalidated pattern (fixed template). */
export function harmonicInvalidatedText(p, read, { channel = "telegram" } = {}) {
  const when = asOf(p, read?.closed);
  const pool = read?.market ? przPoolLine(read.market, { low: p.prz.low, high: p.prz.high, below: p.direction === "bullish" }) : null;
  const lines = [
    `Education · Harmonic pattern invalidated · XAUUSD ${BY_CODE[p.chart].label}`,
    `${title(p.direction)} ${p.name}`,
    "",
    `${title(BY_CODE[p.chart].candle)} closed ${p.direction === "bullish" ? "below" : "above"} ${f2(p.invalidation)}: the pattern no longer holds.`,
    `Its PRZ ${range(p.prz.low, p.prz.high)} and pattern levels no longer apply.`,
    // the nearest pool beyond the PRZ (material plan M3), given up first when the text is too long
    ...(pool ? [pool] : []),
    when
  ];
  return fit(lines, [...(pool ? [pool] : []), when], channel);
}

export const harmonicId = (p, channel) => `harmonic:${p.chart}:${p.id}:${channel}`;
export const harmonicInvalidId = (p, channel) => `hinvalid:${p.chart}:${p.id}:${channel}`;
/** Pure: a harmonic draft id read back ({ kind, chart, id, channel }), or null. */
export function harmonicOfId(id) {
  const m = /^(harmonic|hinvalid):(M1|M5|M15|H1|H4|D1):([A-Za-z0-9_-]{1,64}):([a-z0-9_]+)$/.exec(String(id ?? ""));
  return m ? { kind: m[1] === "harmonic" ? HARMONIC : HARMONIC_INVALIDATED, chart: m[2], id: m[3], channel: m[4] } : null;
}
/** The minutes a harmonic draft lives (by the chart its id names), or null for another draft. */
export const harmonicTtlMinutes = (d) => (d?.kind === HARMONIC || d?.kind === HARMONIC_INVALIDATED ? HARMONIC_TTL_MINUTES[harmonicOfId(d.id)?.chart] ?? 15 : null);

/** Every harmonic draft waits for its card (owner 2026-12-03: "contentnya harus disertai gambar tidak hanya text"). */
function draft({ id, kind, channel, text, now, overlay }) {
  const guardian = checkContentDraft({ text, chart: true, decisionTimes: [], allowLevels: true, now });
  return { id, kind, channel, text, image_url: null, window: null, decision_times: [], guardian, overlay, status: !guardian.pass ? "blocked" : "needs_image" };
}
const iso = (t) => new Date(t).toISOString();
/**
 * Pure: what the card draws and the publish-time recheck reads: only the draft's own numbers (the points with their
 * bar-close times, the PRZ, the invalidation, T1/T2 when present). `status` "active", or "invalidated" for the follow-up.
 */
export function harmonicOverlay(p, status = "active") {
  return { price: null, zones: [], chart: p.chart,
    harmonic: { id: p.id, chart: p.chart, pattern: p.pattern, name: p.name, direction: p.direction, status, leg: p.targets?.leg ?? null,
      points: Object.fromEntries(Object.entries(p.points).map(([k, q]) => [k, { price: q.price, time: iso(q.time) }])),
      prz: { ...p.prz }, invalidation: p.invalidation, t1: p.targets?.t1.price ?? null, t2: p.targets?.t2.price ?? null,
      // the trend as posted (the outcome log splits by it; the card draws nothing from it)
      trend: p.trend ? { bias: p.trend.bias, with: p.trend.with, charts: [...p.trend.charts] } : null } };
}

/** Pure: "fresh" when D formed within HARMONIC_FRESH_BARS of the chart's last close (not after it), else "stale" or "unknown". */
export function formedState(p, closed, now, at = p?.formed_at_ms) {
  const bar = BY_CODE[p.chart]?.bar, last = pos(closed?.[p.chart]) ? closed[p.chart] : null;
  if (!bar || last == null || last > now + 60_000 || !pos(at) || at > last) return "unknown";
  return Math.round((last - at) / bar) < HARMONIC_FRESH_BARS ? "fresh" : "stale";
}

/**
 * Pure: the drafts of one reading. `channelCharts`: { channel: [charts] } for the channels that take the kind;
 * `known`: the harmonic and follow-up ids already drafted; `history`: recent harmonic drafts ({ id, created_at, status }).
 * `skipped` collects what was left out and why.
 */
export function harmonicDrafts(read, { channelCharts = {}, followUps = new Set(), known = new Set(), history = [], now = Date.now(), skipped = null } = {}) {
  const out = [];
  if (!read?.ok) return out;
  for (const p of read.patterns) {
    for (const [channel, charts] of Object.entries(channelCharts)) {
      if (!HARMONIC_CHANNELS.includes(channel) || !charts.includes(p.chart)) continue;
      if (POSTED_STATES.includes(p.state)) {
        const id = harmonicId(p, channel);
        if (known.has(id)) continue;
        if (p.geometry_provisional) { skipped?.push({ id, reason: "geometry_provisional" }); continue; }
        // Never a post without its levels (xauusd sends T1/T2 once D exists; before that, nothing).
        if (!p.targets) { skipped?.push({ id, reason: "levels_missing" }); continue; }
        // Only a pattern the higher-timeframe trend supports (owner 2026-12-03: "hanya posting yang didukung trend"), or
        // one against it, or with the higher timeframes split, once its reversal is confirmed (owner 2026-12-04, option 2,
        // then "ya, buat PR-nya" for the split); no trend field (before xauusd PR-H4), an unknown bias, a mixed bias that
        // is not one chart up and one down, or a trend that contradicts itself: nothing.
        if (!p.trend) { skipped?.push({ id, reason: "trend_missing" }); continue; }
        const against = counterTrend(p);
        if (!withTrend(p) && !against) { skipped?.push({ id, reason: "not_with_trend" }); continue; }
        if (against && p.state !== "REVERSAL_CONFIRMED") { skipped?.push({ id, reason: `${splitTrend(p) ? "split" : "against"}_trend_unconfirmed` }); continue; }
        // No overtaken information (the owner's standing aim): T1 already reached, not posted.
        if (p.targets.t1.reached || p.targets.t2.reached) { skipped?.push({ id, reason: "levels_reached" }); continue; }
        // Fresh: D formed within HARMONIC_FRESH_BARS; a pattern against the trend or split, its reversal confirmed within them.
        const fresh = formedState(p, read.closed, now, against ? p.confirmed_at_ms : p.formed_at_ms);
        if (fresh !== "fresh") { skipped?.push({ id, reason: `${against ? "confirmed" : "formed"}_${fresh === "stale" ? "stale" : "time_unknown"}` }); continue; }
        const text = harmonicText(p, read, { channel });
        if (!text) { skipped?.push({ id, reason: "too_long" }); continue; }
        out.push(draft({ id, kind: HARMONIC, channel, text, now, overlay: harmonicOverlay(p, "active") }));
      } else if (p.state === "INVALIDATED") {
        // The follow-up only where an approver ticked it (owner 2026-12-03: "menghindari noise content harmonic invalidated").
        if (!followUps.has(channel)) continue;
        const id = harmonicInvalidId(p, channel);
        if (known.has(id)) continue;
        // Only where its post went out, within its chart's lookback.
        const first = (history ?? []).find((h) => h.id === harmonicId(p, channel));
        if (!first || first.status !== "published" || Date.parse(first.created_at) < now - harmonicLookbackMs(p.chart)) continue;
        const text = harmonicInvalidatedText(p, read, { channel });
        if (text) out.push(draft({ id, kind: HARMONIC_INVALIDATED, channel, text, now, overlay: harmonicOverlay(p, "invalidated") }));
      }
    }
  }
  return out;
}

/**
 * Pure: whether an approved harmonic draft may still go out, read against a fresh harmonics() answer: null when it may,
 * else the reason it expires (the pattern gone, invalidated or expired, or its T1 reached since). An answer that cannot
 * be read (or its own pattern unreadable, or its chart not "ok"): "unchecked" (held, never published unchecked; its
 * chart's short life ends it).
 */
export function harmonicPublishGate(draft, res) {
  if (draft?.kind !== HARMONIC) return null;
  const read = readHarmonics(res);
  if (!read.ok) return "unchecked";
  const want = draft?.overlay?.harmonic;
  const p = read.patterns.find((x) => x.id === want?.id && x.chart === want?.chart);
  if (!p) return read.skipped.some((s) => s.id === want?.id) ? "unchecked" : "pattern_gone";
  if (!POSTED_STATES.includes(p.state)) return `pattern_${p.state.toLowerCase()}`;
  if (!p.targets) return "unchecked";
  if (p.targets.t1.reached || p.targets.t2.reached) return "levels_reached_at_publish";
  return null;
}

/**
 * Pure: a card preview's draft for one chart (the studio's "Preview a card", never stored or published): the newest
 * pattern on that chart whose D has formed (or, with `invalidated`, an invalidated one), as Instagram's text.
 */
export function harmonicPreviewDraft(read, chart, { invalidated = false, now = Date.now() } = {}) {
  if (!read?.ok) return null;
  const want = invalidated ? ["INVALIDATED"] : POSTED_STATES;
  const p = read.patterns.filter((x) => x.chart === chart && want.includes(x.state) && (invalidated || x.targets)).sort((a, b) => b.points.D.time - a.points.D.time)[0];
  if (!p) return null;
  const channel = "instagram";
  const text = invalidated ? harmonicInvalidatedText(p, read, { channel }) : harmonicText(p, read, { channel });
  return text ? { ...draft({ id: (invalidated ? harmonicInvalidId : harmonicId)(p, "preview"), kind: invalidated ? HARMONIC_INVALIDATED : HARMONIC, channel, text, now, overlay: harmonicOverlay(p, invalidated ? "invalidated" : "active") }), preview: true } : null;
}

/**
 * Pure: the studio's read-only check of a harmonics() answer (GET /api/studio/harmonic-check; orchestrator 2026-12-03):
 * whether it parses, its mode and charts, the patterns per chart and state, the patterns left out as unreadable, and
 * what the 5-minute pass would draft and skip for a channel taking every chart (as if nothing was drafted yet; no
 * follow-up). Nothing is drafted, written or posted.
 */
export function harmonicCheck(res, { now = Date.now() } = {}) {
  const read = readHarmonics(res);
  const out = { parses: read.ok, ...(read.ok ? {} : { reason: read.reason }), version: res?.version ?? null, mode: res?.mode ?? null,
    at_close: pos(res?.at_close_ms) ? iso(res.at_close_ms) : null };
  if (res?.charts && typeof res.charts === "object" && !Array.isArray(res.charts)) {
    out.charts = Object.fromEntries(Object.entries(res.charts).map(([k, v]) => [k, { status: v?.status ?? null, reason: v?.reason ?? null, closed: pos(v?.closed_ms) ? iso(v.closed_ms) : null }]));
  }
  if (!read.ok) return out;
  const byChart = {};
  for (const p of read.patterns) byChart[BY_CODE[p.chart].label] = { ...(byChart[BY_CODE[p.chart].label] ?? {}), [p.state]: (byChart[BY_CODE[p.chart].label]?.[p.state] ?? 0) + 1 };
  out.patterns = read.patterns.length;
  out.patterns_by_chart_and_state = byChart;
  out.unreadable_patterns = read.skipped;
  const skipped = [];
  const made = harmonicDrafts(read, { channelCharts: { telegram: [...HARMONIC_CHARTS] }, now, skipped });
  out.would_draft = made.map((d) => harmonicOfId(d.id)).map((x) => `${BY_CODE[x.chart].label} ${x.id}`);
  out.would_skip = skipped.reduce((acc, s) => ({ ...acc, [s.reason]: (acc[s.reason] ?? 0) + 1 }), {});
  out.would_skip_patterns = skipped.map((s) => { const x = harmonicOfId(s.id); return { pattern: x ? `${BY_CODE[x.chart].label} ${x.id}` : s.id, reason: s.reason }; });
  return out;
}
