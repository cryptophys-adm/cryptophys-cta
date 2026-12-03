// Harmonic pattern alerts (owner 2026-12-03: "buatkan signal harmonic pattern untuk CTA dan akan mengirimkan signal
// otomatis tidak terbatas waktu untuk semua timeframe, untuk setiap pattern yang terbentuk fit, lengkap dengan informasi
// PRZ & Risk Boundaries."). From xauusd's read-only `PublicProjection.harmonics()`, in a fixed English template (no
// model text, cta-write stays out), always with its card (owner 2026-12-03: "contentnya harus disertai gambar tidak hanya
// text"): TradingView's chart with our overlay (the XABCD legs, the PRZ box, the invalidation line, T1/T2; src/card.mjs).
// The post is analysis and education (AGENTS.md rule 3): the PRZ as a zone, information
// only; the risk boundary as the pattern's own invalidation ("the pattern is invalid if a candle closes below …"); T1/T2
// as the pattern's own measured levels; never an entry, stop, take profit, BUY/SELL/LONG/SHORT, lot or rating.
//
// Once per pattern (its stable id), when D has formed in the PRZ (state D_IN_PRZ, or REVERSAL_CONFIRMED when that is the
// first state seen with D); never FORMING_XABC or PRZ_PROJECTED (D not formed, the score provisional). One follow-up when
// that pattern is invalidated, on the channels where its post went out. Off in every channel until an approver ticks the
// kind (settings `kinds`); the charts per channel (`harmonic_charts`; 1m off by default). No daily cap (outsideDailyMax)
// and no posting window; each draft expires after its chart's HARMONIC_TTL_MINUTES.
//
// Fail closed: an answer that is not the expected shape drafts nothing; a pattern with an unknown chart, state or field,
// a missing or impossible number drafts nothing for that pattern.
import { checkContentDraft } from "./guardian.mjs";
import { clock12 } from "./drafts.mjs";
import { TEXT_LIMITS } from "./channels.mjs";
import { closingLines } from "./analysis-drafts.mjs";

export const HARMONIC = "harmonic";
export const HARMONIC_INVALIDATED = "harmonic_invalidated";

/** The charts as xauusd names them → as this Worker names them (the pattern posts' M15/H1/H4/D1). */
export const HARMONIC_CHART_OF = Object.freeze({ "1m": "M1", "5m": "M5", "15m": "M15", "1H": "H1", "4H": "H4", daily: "D1" });
export const HARMONIC_CHARTS = Object.freeze(["M1", "M5", "M15", "H1", "H4", "D1"]);
/** On by default once a channel takes the kind; 1m only by a person's choice (a 1m pattern is stale before it is read). */
export const HARMONIC_DEFAULT_CHARTS = Object.freeze(["M5", "M15", "H1", "H4", "D1"]);
/**
 * The channels that post the card with its text: Threads and Telegram (the card as their image, whatever their format),
 * Instagram (the card). Not X: its 280 characters cannot hold the PRZ, the invalidation and both levels with the
 * disclaimer, and the post is never cut short. Not YouTube or TikTok: their media is a video made for other kinds.
 */
export const HARMONIC_CHANNELS = Object.freeze(["threads", "telegram", "instagram"]);
const BAR_MS = Object.freeze({ M1: 60_000, M5: 300_000, M15: 900_000, H1: 3_600_000, H4: 4 * 3_600_000, D1: 24 * 3_600_000 });
const LABEL = Object.freeze({ M1: "1m", M5: "5m", M15: "15m", H1: "H1", H4: "H4", D1: "D1" });
/** "an H1 candle", "a 5m candle", "a daily candle". */
const candle = (chart) => (chart === "D1" ? "a daily candle" : chart === "H1" || chart === "H4" ? `an ${chart} candle` : `a ${LABEL[chart]} candle`);

/**
 * How long a harmonic draft may still be approved or published, per chart, in minutes: never longer than the analysis
 * limit (ANALYSIS_TTL_HOURS, 2 h), and on the small charts a few of its bars (a 5m pattern is old after half an hour).
 */
export const HARMONIC_TTL_MINUTES = Object.freeze({ M1: 15, M5: 30, M15: 60, H1: 120, H4: 120, D1: 120 });
/** A pattern is posted only while D's forming is fresh: within this many of its chart's bars of the chart's last close. */
export const HARMONIC_FRESH_BARS = 3;
/** How far back the follow-up and the once-only check read the drafts: 120 of the chart's bars, as the chart patterns. */
export const harmonicLookbackMs = (chart) => 120 * (BAR_MS[chart] ?? BAR_MS.D1);
export const HARMONIC_LOOKBACK_MS = harmonicLookbackMs("D1");

export const STATES = Object.freeze(["FORMING_XABC", "PRZ_PROJECTED", "D_IN_PRZ", "REVERSAL_CONFIRMED", "INVALIDATED", "EXPIRED"]);
/** The states a post is made from: D has formed in the PRZ. */
export const POSTED_STATES = Object.freeze(["D_IN_PRZ", "REVERSAL_CONFIRMED"]);
/** The fields a pattern may carry (provisional until xauusd PR-H3 fixes the list): any other field fails it closed. */
export const PATTERN_FIELDS = Object.freeze(["id", "chart", "pattern", "name", "direction", "state", "points", "prz", "invalidation", "t1", "t2", "geometry_score", "geometry_provisional", "formed_at_ms", "confirmed_at_ms"]);
export const ANSWER_FIELDS = Object.freeze(["version", "at_close_ms", "closed", "price", "price_at", "patterns"]);
const POINTS = ["X", "A", "B", "C", "D"];
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const KEY = /^[a-z0-9_]{2,40}$/;
const NAME = /^[A-Za-z0-9 .'-]{2,40}$/;

const pos = (x) => typeof x === "number" && Number.isFinite(x) && x > 0;
const ms = (x) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : typeof x === "string" && Number.isFinite(Date.parse(x)) ? Date.parse(x) : null);
const keysOnly = (o, allowed) => o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).every((k) => allowed.includes(k));
/** Cypher and Shark measure their levels on the C–D leg; the others on the A–D leg. */
export const legOf = (pattern) => (/cypher|shark/.test(String(pattern)) ? "C–D" : "A–D");

/**
 * Pure: one pattern checked, or { error } saying why it is left out. Bullish: the invalidation below the PRZ and D, the
 * levels above D (T1 before T2); bearish the mirror; the points in time order.
 */
export function readPattern(p) {
  if (!keysOnly(p, PATTERN_FIELDS)) return { error: "unknown_field" };
  const chart = HARMONIC_CHART_OF[p.chart];
  if (!chart) return { error: "unknown_chart" };
  if (!STATES.includes(p.state)) return { error: "unknown_state" };
  if (typeof p.id !== "string" || !ID.test(p.id)) return { error: "bad_id" };
  if (typeof p.pattern !== "string" || !KEY.test(p.pattern) || typeof p.name !== "string" || !NAME.test(p.name)) return { error: "bad_name" };
  if (p.direction !== "bullish" && p.direction !== "bearish") return { error: "bad_direction" };
  const out = { id: p.id, chart, pattern: p.pattern, name: p.name, direction: p.direction, state: p.state };
  // Before D the rest is not needed (and not posted).
  if (!POSTED_STATES.includes(p.state) && p.state !== "INVALIDATED") return out;
  if (!keysOnly(p.points, POINTS) || POINTS.some((k) => !p.points[k])) return { error: "bad_points" };
  const points = {};
  for (const k of POINTS) {
    const q = p.points[k];
    if (!keysOnly(q, ["price", "time"]) || !pos(q.price) || ms(q.time) == null) return { error: "bad_points" };
    points[k] = { price: q.price, time: ms(q.time) };
  }
  if (POINTS.some((k, i) => i && points[k].time <= points[POINTS[i - 1]].time)) return { error: "points_out_of_order" };
  if (!keysOnly(p.prz, ["low", "high"]) || !pos(p.prz.low) || !pos(p.prz.high) || p.prz.low > p.prz.high) return { error: "bad_prz" };
  if (!pos(p.invalidation)) return { error: "bad_invalidation" };
  const level = (t) => keysOnly(t, ["price", "reached"]) && pos(t.price) && typeof t.reached === "boolean";
  if (!level(p.t1) || !level(p.t2)) return { error: "bad_levels" };
  if (typeof p.geometry_score !== "number" || !(p.geometry_score > 0 && p.geometry_score <= 1) || typeof p.geometry_provisional !== "boolean") return { error: "bad_score" };
  const formed = ms(p.formed_at_ms);
  if (formed == null) return { error: "bad_formed_at" };
  const up = p.direction === "bullish", D = points.D.price;
  const sane = up
    ? p.invalidation < p.prz.low && p.invalidation < D && D < p.t1.price && p.t1.price < p.t2.price
    : p.invalidation > p.prz.high && p.invalidation > D && D > p.t1.price && p.t1.price > p.t2.price;
  if (!sane) return { error: "levels_not_sane" };
  return { ...out, points, prz: { low: p.prz.low, high: p.prz.high }, invalidation: p.invalidation,
    t1: { price: p.t1.price, reached: p.t1.reached }, t2: { price: p.t2.price, reached: p.t2.reached },
    geometry_score: p.geometry_score, geometry_provisional: p.geometry_provisional, formed_at_ms: formed, confirmed_at_ms: ms(p.confirmed_at_ms) };
}

/**
 * Pure: the answer of harmonics() read, or { ok: false, reason } (fail closed): not an object, an unknown top-level
 * field, no patterns list, an empty list, or no closes. Patterns that fail `readPattern` are listed in `skipped`.
 */
export function readHarmonics(res) {
  if (!res || typeof res !== "object" || Array.isArray(res)) return { ok: false, reason: "no_answer" };
  if (!keysOnly(res, ANSWER_FIELDS)) return { ok: false, reason: "unknown_field" };
  if (!Array.isArray(res.patterns)) return { ok: false, reason: "no_patterns" };
  if (!res.patterns.length) return { ok: false, reason: "empty" };
  if (!res.closed || typeof res.closed !== "object" || Array.isArray(res.closed)) return { ok: false, reason: "no_closes" };
  const closed = {};
  for (const [k, v] of Object.entries(res.closed)) {
    const c = HARMONIC_CHART_OF[k];
    if (!c || ms(v) == null) return { ok: false, reason: "bad_closes" };
    closed[c] = ms(v);
  }
  const patterns = [], skipped = [];
  for (const raw of res.patterns) {
    const p = readPattern(raw);
    if (p.error) skipped.push({ id: typeof raw?.id === "string" ? raw.id.slice(0, 64) : null, reason: p.error });
    else patterns.push(p);
  }
  const price = pos(res.price) ? res.price : null;
  const at = ms(res.price_at) ?? ms(res.at_close_ms);
  return { ok: true, patterns, skipped, closed, price, at };
}

const f2 = (x) => Number(x).toFixed(2);
const range = (lo, hi) => (f2(lo) === f2(hi) ? f2(lo) : `${f2(lo)}–${f2(hi)}`);
const title = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Pure: the text of a list of lines plus the closing block, dropping optional lines (`drop`, in order) until it fits the
 * channel; null when even the required lines do not fit.
 */
function fit(lines, drop, channel) {
  // The closing block every analysis post with a card carries (src/analysis-drafts.mjs closingLines), byte for byte.
  const tail = closingLines(channel, { chart: true });
  const max = TEXT_LIMITS[channel] ?? 500;
  let body = [...lines];
  const build = () => [...body.filter((l) => l != null)].join("\n").replace(/\n{3,}/g, "\n\n").replace(/\n+$/, "");
  for (const key of [null, ...drop]) {
    if (key) body = body.map((l, i) => (lines[i] != null && lines[i] === key ? null : l));
    const text = [build(), ...tail].join("\n");
    if (text.length <= max) return text;
  }
  return null;
}

/** Pure: the alert's text for one channel (fixed template), or null. */
export function harmonicText(p, reading, { channel = "telegram" } = {}) {
  const up = p.direction === "bullish";
  const side = up ? "below" : "above";
  const points = `X ${f2(p.points.X.price)} · A ${f2(p.points.A.price)} · B ${f2(p.points.B.price)} · C ${f2(p.points.C.price)} · D ${f2(p.points.D.price)}`;
  // A percent, as the Harmonics page labels it; a ratio fit, never a confidence or a win rate.
  const fitLine = `Geometry fit ${Math.round(p.geometry_score * 100)}%: how closely the ratios match, not a probability.`;
  const price = reading?.price != null ? `Price when read: ${f2(reading.price)}${reading.at ? ` · ${clock12(new Date(reading.at).toISOString())} UTC` : ""}` : null;
  const lines = [
    `Education · Harmonic pattern · XAUUSD ${LABEL[p.chart]}`,
    `${title(p.direction)} ${p.name} · D formed in the PRZ${p.state === "REVERSAL_CONFIRMED" ? " · reversal condition met" : ""}`,
    "",
    points,
    `PRZ (potential reversal zone, information only): ${range(p.prz.low, p.prz.high)}`,
    `The pattern is invalid if ${candle(p.chart)} closes ${side} ${f2(p.invalidation)}.`,
    `Pattern levels (0.382 / 0.618 of the ${legOf(p.pattern)} leg): ${f2(p.t1.price)} · ${f2(p.t2.price)} (analysis, not trade objectives).`,
    fitLine,
    price
  ];
  // Too long (X): the points first, then the fit line, then the price; never the title, the PRZ or the invalidation.
  return fit(lines, [points, fitLine, price], channel);
}

/** Pure: the follow-up of an invalidated pattern (fixed template). `p` as first posted. */
export function harmonicInvalidatedText(p, reading, { channel = "telegram" } = {}) {
  const side = p.direction === "bullish" ? "below" : "above";
  const price = reading?.price != null ? `Price when read: ${f2(reading.price)}${reading.at ? ` · ${clock12(new Date(reading.at).toISOString())} UTC` : ""}` : null;
  const lines = [
    `Education · Harmonic pattern invalidated · XAUUSD ${LABEL[p.chart]}`,
    `${title(p.direction)} ${p.name}`,
    "",
    `${title(candle(p.chart))} closed ${side} ${f2(p.invalidation)}: the pattern no longer holds.`,
    `Its PRZ ${range(p.prz.low, p.prz.high)} and pattern levels no longer apply.`,
    price
  ];
  return fit(lines, [price], channel);
}

export const harmonicId = (p, channel) => `harmonic:${p.chart}:${p.id}:${channel}`;
export const harmonicInvalidId = (p, channel) => `hinvalid:${p.chart}:${p.id}:${channel}`;
/** Pure: a harmonic draft id read back ({ chart, id, channel }), or null. */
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
 * times, the PRZ, the invalidation, T1/T2, the price when read). `status` "active", or "invalidated" for the follow-up.
 */
export function harmonicOverlay(p, reading, status = "active") {
  return { price: reading?.price ?? null, zones: [], chart: p.chart,
    harmonic: { id: p.id, chart: p.chart, pattern: p.pattern, name: p.name, direction: p.direction, status, leg: legOf(p.pattern),
      points: Object.fromEntries(Object.entries(p.points).map(([k, q]) => [k, { price: q.price, time: iso(q.time) }])),
      prz: { ...p.prz }, invalidation: p.invalidation, t1: p.t1.price, t2: p.t2.price } };
}
const kept = (p, reading, status) => harmonicOverlay(p, reading, status);

/** Pure: "fresh" when D formed within HARMONIC_FRESH_BARS of the chart's last close (not after it), else "stale" or "unknown". */
export function formedState(p, closed, now) {
  const bar = BAR_MS[p.chart], last = Number.isFinite(closed?.[p.chart]) ? closed[p.chart] : null;
  if (!bar || last == null || last > now + 60_000 || !Number.isFinite(p.formed_at_ms) || p.formed_at_ms > last) return "unknown";
  return Math.round((last - p.formed_at_ms) / bar) < HARMONIC_FRESH_BARS ? "fresh" : "stale";
}

/**
 * Pure: the drafts of one reading. `channelCharts`: { channel: [charts] } for the channels that take the kind;
 * `known`: the harmonic and follow-up ids already drafted; `history`: recent harmonic drafts ({ id, created_at, status }).
 * `skipped` collects what was left out and why.
 */
export function harmonicDrafts(read, { channelCharts = {}, known = new Set(), history = [], now = Date.now(), skipped = null } = {}) {
  const out = [];
  if (!read?.ok) return out;
  const reading = { price: read.price, at: read.at };
  for (const p of read.patterns) {
    for (const [channel, charts] of Object.entries(channelCharts)) {
      if (!HARMONIC_CHANNELS.includes(channel) || !charts.includes(p.chart)) continue;
      if (POSTED_STATES.includes(p.state)) {
        const id = harmonicId(p, channel);
        if (known.has(id)) continue;
        if (p.geometry_provisional) { skipped?.push({ id, reason: "geometry_provisional" }); continue; }
        // No overtaken information (owner's standing aim; orchestrator 2026-12-03): T1 already reached, not posted.
        if (p.t1.reached || p.t2.reached) { skipped?.push({ id, reason: "levels_reached" }); continue; }
        const fresh = formedState(p, read.closed, now);
        if (fresh !== "fresh") { skipped?.push({ id, reason: fresh === "stale" ? "formed_stale" : "formed_time_unknown" }); continue; }
        const text = harmonicText(p, reading, { channel });
        if (!text) { skipped?.push({ id, reason: "too_long" }); continue; }
        out.push(draft({ id, kind: HARMONIC, channel, text, now, overlay: kept(p, reading, "active") }));
      } else if (p.state === "INVALIDATED") {
        const id = harmonicInvalidId(p, channel);
        if (known.has(id)) continue;
        // Only where its post went out, within its chart's lookback.
        const first = (history ?? []).find((h) => h.id === harmonicId(p, channel));
        if (!first || first.status !== "published" || Date.parse(first.created_at) < now - harmonicLookbackMs(p.chart)) continue;
        const text = harmonicInvalidatedText(p, reading, { channel });
        if (text) out.push(draft({ id, kind: HARMONIC_INVALIDATED, channel, text, now, overlay: kept(p, reading, "invalidated") }));
      }
    }
  }
  return out;
}

/**
 * Pure: whether an approved harmonic draft may still go out, read against a fresh harmonics() answer: null when it may,
 * else the reason it expires (the pattern gone, invalidated or expired, or its T1 reached since). An unreadable answer:
 * "unchecked" (held, never published unchecked; its TTL ends it).
 */
export function harmonicPublishGate(draft, res) {
  if (draft?.kind !== HARMONIC) return null;
  const read = readHarmonics(res);
  if (!read.ok) return "unchecked";
  const want = draft?.overlay?.harmonic;
  const p = read.patterns.find((x) => x.id === want?.id && x.chart === want?.chart);
  if (!p) return read.skipped.some((s) => s.id === want?.id) ? "unchecked" : "pattern_gone";
  if (!POSTED_STATES.includes(p.state)) return `pattern_${p.state.toLowerCase()}`;
  if (p.t1.reached || p.t2.reached) return "levels_reached_at_publish";
  return null;
}

/**
 * Pure: a card preview's draft for one chart (the studio's "Preview card", never stored or published): the newest
 * pattern on that chart whose D has formed (or, with `invalidated`, an invalidated one), its first channel's text.
 */
export function harmonicPreviewDraft(read, chart, { invalidated = false, now = Date.now() } = {}) {
  if (!read?.ok) return null;
  const want = invalidated ? ["INVALIDATED"] : POSTED_STATES;
  const p = read.patterns.filter((x) => x.chart === chart && want.includes(x.state)).sort((a, b) => b.points.D.time - a.points.D.time)[0];
  if (!p) return null;
  const reading = { price: read.price, at: read.at };
  const channel = "instagram";
  const text = invalidated ? harmonicInvalidatedText(p, reading, { channel }) : harmonicText(p, reading, { channel });
  return text ? { ...draft({ id: (invalidated ? harmonicInvalidId : harmonicId)(p, "preview"), kind: invalidated ? HARMONIC_INVALIDATED : HARMONIC, channel, text, now, overlay: kept(p, reading, invalidated ? "invalidated" : "active") }), preview: true } : null;
}
