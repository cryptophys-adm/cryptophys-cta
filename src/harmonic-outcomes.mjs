// The harmonic outcome log (owner 2026-12-04: "ya, buat PR pencatat hasil harmonic"). For each harmonic pattern whose
// post was published, what happened next, from xauusd's own fields only (never re-derived here): T1 reached and when,
// T2 reached and when, and how it ended (invalidated or expired) and when. Each time is set once and never overwritten;
// the same reading twice changes nothing. A row closes when the pattern ends, when it is gone from xauusd's answer for
// a few of its chart's bars ("lost"), or after its chart's 120-bar lookback ("lookback"). Studio only: never public, never
// posted, no model text. Off by default (the studio setting `harmonic_outcomes`, an approver's) with the var
// HARMONIC_OUTCOMES "off" as a kill switch; off means no read and no write.
import { harmonicLookbackMs } from "./harmonic-drafts.mjs";

export const OUTCOMES_SETTING_KEY = "harmonic_outcomes";
export const OUTCOMES_CLOSE_KEY = "harmonic_outcomes_close";
/** A row whose pattern is gone from xauusd's answer for this many of its chart's bars closes as "lost". */
export const LOST_AFTER_BARS = 3;
const BAR_MS = Object.freeze({ M5: 300_000, M15: 900_000, H1: 3_600_000, H4: 4 * 3_600_000, D1: 24 * 3_600_000 });
const LABEL = Object.freeze({ M5: "5m", M15: "15m", H1: "H1", H4: "H4", D1: "daily" });
export const RESULTS = Object.freeze(["invalidated", "expired", "lost", "lookback"]);

const iso = (t) => new Date(t).toISOString();
const ms = (x) => Date.parse(x ?? "");

/** Whether the log runs: the var is not "off" and an approver turned the studio setting on. */
export const outcomesOn = (env, setting) => String(env?.HARMONIC_OUTCOMES ?? "").trim().toLowerCase() !== "off" && setting?.value?.enabled === true;

/**
 * Pure: a new row from a published harmonic post (its stored draft: id, channel, published_at, overlay.harmonic), or
 * null when the draft carries no pattern. The pattern's numbers and trend as posted.
 */
export function outcomeFromPost(d) {
  const h = d?.overlay?.harmonic;
  if (!h?.id || !BAR_MS[h.chart] || !Number.isFinite(ms(d?.published_at))) return null;
  return {
    id: h.id, chart: h.chart, pattern: h.pattern ?? null, name: h.name ?? null, direction: h.direction ?? null, leg: h.leg ?? null,
    d_price: h.points?.D?.price ?? null, prz_low: h.prz?.low ?? null, prz_high: h.prz?.high ?? null, invalidation: h.invalidation ?? null,
    t1: h.t1 ?? null, t2: h.t2 ?? null,
    trend_bias: h.trend?.bias ?? null, trend_with: typeof h.trend?.with === "boolean" ? h.trend.with : null, trend_charts: Array.isArray(h.trend?.charts) ? [...h.trend.charts] : [],
    posted_at: iso(ms(d.published_at)), channels: [d.channel].filter(Boolean),
    t1_at: null, t2_at: null, ended_reason: null, ended_at: null, result: null, closed_at: null, last_seen_at: null
  };
}

/**
 * Pure: the rows after this run's published posts: a pattern posted for the first time gets its row; one already logged
 * gains the channel and keeps its earliest posting time. Returns { rows, changed } (changed: the ids written).
 */
export function mergePosts(rows, posts) {
  const by = new Map((rows ?? []).map((r) => [r.id, r]));
  const changed = new Set();
  for (const d of posts ?? []) {
    const n = outcomeFromPost(d);
    if (!n) continue;
    const old = by.get(n.id);
    if (!old) { by.set(n.id, n); changed.add(n.id); continue; }
    const channels = [...new Set([...old.channels, ...n.channels])];
    const posted_at = ms(n.posted_at) < ms(old.posted_at) ? n.posted_at : old.posted_at;
    if (channels.length !== old.channels.length || posted_at !== old.posted_at) { by.set(n.id, { ...old, channels, posted_at }); changed.add(n.id); }
  }
  return { rows: [...by.values()], changed: [...changed] };
}

/**
 * Pure: one open row after a reading. `p` is the pattern as readHarmonics read it (or undefined when it is not in the
 * answer), `chartOk` whether its chart was read ("ok"), `unreadable` whether its pattern was in the answer but left out.
 * Times come from xauusd (t1_reached_ms, t2_reached_ms, ended.at_ms); without one, the reading's time. Set once.
 */
export function applyReading(row, p, { chartOk = true, unreadable = false, now = Date.now() } = {}) {
  if (!row || row.result) return row;
  let r = { ...row };
  if (p && !unreadable) {
    r.last_seen_at = iso(now);
    const t1 = p.targets?.t1, t2 = p.targets?.t2;
    if (!r.t1_at && t1?.reached) r.t1_at = iso(t1.at_ms ?? now);
    if (!r.t2_at && t2?.reached) r.t2_at = iso(t2.at_ms ?? now);
    const end = p.ended ?? (p.state === "INVALIDATED" ? { reason: "invalidated", at_ms: null } : p.state === "EXPIRED" ? { reason: "expired", at_ms: null } : null);
    if (end && !r.ended_reason) { r.ended_reason = end.reason; r.ended_at = iso(end.at_ms ?? now); r.result = end.reason; r.closed_at = iso(now); }
  } else if (!p && chartOk && !unreadable) {
    // gone from the answer: lost once it has been missing for LOST_AFTER_BARS of its chart's bars
    const since = ms(r.last_seen_at ?? r.posted_at);
    if (Number.isFinite(since) && now - since >= LOST_AFTER_BARS * BAR_MS[r.chart]) { r.result = "lost"; r.closed_at = iso(now); }
  }
  if (!r.result && now - ms(r.posted_at) > harmonicLookbackMs(r.chart)) { r.result = "lookback"; r.closed_at = iso(now); }
  return r;
}

/** The row without its last-seen time: what an outcome change compares (a reading only seen again changes nothing). */
const substance = ({ last_seen_at, ...r }) => JSON.stringify(r);
/**
 * Pure: the rows after one parsed answer (readHarmonics), open rows only; closed ones never change. Returns { rows,
 * changed, seen }: `changed` the ids whose outcome changed (T1, T2, the end, lost, aged out), `seen` those only seen
 * again (their last-seen time, which "lost" is counted from). The same reading twice changes no outcome.
 */
export function applyAnswer(rows, read, { now = Date.now() } = {}) {
  const changed = [], seen = [];
  const out = (rows ?? []).map((r) => {
    if (r.result) return r;
    const p = read.patterns.find((x) => x.id === r.id && x.chart === r.chart);
    const unreadable = !p && read.skipped.some((s) => s.id === r.id);
    const n = applyReading(r, p, { chartOk: read.closed?.[r.chart] != null, unreadable, now });
    if (substance(n) !== substance(r)) changed.push(n.id);
    else if (n.last_seen_at !== r.last_seen_at) seen.push(n.id);
    return n;
  });
  return { rows: out, changed, seen };
}

/** Pure: what one row counts as. T1 first: T1 reached before (or without) the end. */
export function outcomeOf(r) {
  const t1 = ms(r.t1_at), end = ms(r.ended_at);
  const t1First = Number.isFinite(t1) && (!Number.isFinite(end) || t1 <= end);
  return {
    t1_first: t1First,
    t2: Number.isFinite(ms(r.t2_at)),
    invalidated_before_t1: r.ended_reason === "invalidated" && !t1First,
    expired: r.ended_reason === "expired",
    lost: r.result === "lost", lookback: r.result === "lookback", open: !r.result
  };
}
const empty = () => ({ posted: 0, t1_first: 0, t2: 0, invalidated_before_t1: 0, expired: 0, lost: 0, lookback: 0, open: 0 });
const add = (acc, r) => { const o = outcomeOf(r); acc.posted += 1; for (const k of Object.keys(o)) if (o[k]) acc[k] += 1; return acc; };
/** Pure: the counts per chart, per trend at posting (with, not with, unknown) and in all. */
export function summarize(rows) {
  const by_chart = {}, by_trend = {}, all = empty();
  for (const r of rows ?? []) {
    add(all, r);
    const c = LABEL[r.chart] ?? r.chart;
    add((by_chart[c] ??= empty()), r);
    const t = r.trend_with === true ? "with the trend" : r.trend_with === false ? "not with the trend" : "trend unknown";
    add((by_trend[t] ??= empty()), r);
  }
  return { all, by_chart, by_trend };
}
