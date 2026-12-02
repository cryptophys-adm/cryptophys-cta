// The CTA agent's cta-repurpose skill (owner 2026-11-25: "tiru semuanya"; owner 2026-12-02, Skills C3: "Weekly review
// series", "Auto-approve both"): adapted from instagram-agent-skill's ig-repurpose (SKILL.md; MIT License, Copyright (c)
// 2026 Jake Schincariol: src/agent/LICENSE-instagram-agent-skill). Pure.
//
// ig-repurpose turns one long asset into several posts that each stand alone ("the viewer has not seen the source and
// never will"), each with a different hook. Here the asset is the last complete WIB week (Monday to Sunday) of our own
// record, and the series is three Threads posts (REVIEW_CHANNELS), one a day at REVIEW_HOUR_WIB:
//   Tuesday    the week in chart patterns: how many confirmed, on which charts, how many were invalidated, the most seen
//   Wednesday  how the system read gold: the daily recaps' reads summed (shares, not counts), the scored reads' share
//   Friday     how to read a key-level map, from the week's maps (how many went out at which closes)
// Each from facts the CTA already holds (its published posts, the daily recaps' summaries it keeps), fixed templates, no
// model, no price (a weekly count of 100 or more would read as a price to the guardian: shares and per-day figures). A
// part with nothing to say is not posted. Each carries the capacity, one ask and the disclaimer.
import { finish } from "../analysis-drafts.mjs";
import { chartsOfId } from "../analysis-drafts.mjs";

export const REVIEW_KIND = "weekly_review";
export const REVIEW_CHANNELS = Object.freeze(["threads"]);
/** The series' days (WIB, 0 = Sunday) and parts: Tuesday 1, Wednesday 2, Friday 3. */
export const REVIEW_DAYS = Object.freeze({ 2: 1, 3: 2, 5: 3 });
export const REVIEW_HOUR_WIB = 12;
/** The daily recaps the decisions part sums: at least this many days of the week. */
export const REVIEW_MIN_DAYS = 3;
/** The daily recap summaries kept for it (studio setting), the newest REVIEW_KEEP_DAYS. */
export const RECAP_DAYS_KEY = "recap_days";
export const REVIEW_KEEP_DAYS = 21;

const WIB = 7 * 3_600_000;
const DAY = 86_400_000;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const PATTERN_NAMES = (id) => String(id ?? "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/** The last complete WIB week before `now`: { from, to } (ISO, [from, to)), Monday 00:00 WIB to the next Monday. */
export function reviewWeek(now) {
  const w = new Date(now + WIB);
  const back = (w.getUTCDay() + 6) % 7;
  const thisMonday = Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate() - back) - WIB;
  return { from: new Date(thisMonday - 7 * DAY).toISOString(), to: new Date(thisMonday).toISOString() };
}
/** The part due at this hourly run (Tuesday 1, Wednesday 2, Friday 3, at REVIEW_HOUR_WIB), or null. */
export function reviewPartDue(now) {
  const w = new Date(now + WIB);
  return w.getUTCHours() === REVIEW_HOUR_WIB ? REVIEW_DAYS[w.getUTCDay()] ?? null : null;
}
export const reviewId = (week, part, channel) => `review:${week.from.slice(0, 10)}:${part}:${channel}`;
const span = (week) => {
  const a = new Date(Date.parse(week.from) + WIB), b = new Date(Date.parse(week.to) + WIB - DAY);
  return a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()} to ${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]}` : `${a.getUTCDate()} ${MONTHS[a.getUTCMonth()]} to ${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]}`;
};
const list = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

/** One post per published post across channels: the id without its channel. */
const postOf = (id) => String(id ?? "").replace(/:(threads|instagram|x|telegram|youtube|tiktok)$/, "");

/**
 * The week's facts from our own record. `posts`: published drafts { id, kind, published_at }; `days`: the daily recaps'
 * summaries { day, bars, buy, sell, wait, main_bias, directional_hits, directional_misses }.
 */
export function reviewFacts({ posts = [], days = [], week }) {
  const lo = Date.parse(week.from), hi = Date.parse(week.to);
  const inWeek = (t) => { const x = Date.parse(t ?? ""); return Number.isFinite(x) && x >= lo && x < hi; };
  const seen = new Map();
  for (const p of posts) if (inWeek(p.published_at) && !seen.has(postOf(p.id))) seen.set(postOf(p.id), p);
  const uniq = [...seen.values()];
  const patterns = uniq.filter((p) => p.kind === "pattern").map((p) => { const m = /^pattern:(M15|H1|H4|D1):([a-z0-9_]+):/.exec(p.id); return m ? { chart: m[1], pattern: m[2] } : null; }).filter(Boolean);
  const byChart = {}, byName = {};
  for (const p of patterns) { byChart[p.chart] = (byChart[p.chart] ?? 0) + 1; byName[p.pattern] = (byName[p.pattern] ?? 0) + 1; }
  const top = Object.entries(byName).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] ?? null;
  const maps = { D1: 0, H4: 0, H1: 0 };
  for (const p of uniq.filter((x) => x.kind === "key_levels")) { const c = chartsOfId(p.id); if (c) maps[c.charts[0]] = (maps[c.charts[0]] ?? 0) + 1; }
  const weekDays = (days ?? []).filter((d) => inWeek(`${d.day}T12:00:00Z`));
  const sum = (k) => weekDays.reduce((s, d) => s + (Number(d[k]) || 0), 0);
  const biases = {};
  for (const d of weekDays) if (d.main_bias) biases[d.main_bias] = (biases[d.main_bias] ?? 0) + 1;
  return {
    week,
    patterns: { total: patterns.length, by_chart: byChart, top: top ? { name: PATTERN_NAMES(top[0]), n: top[1] } : null, invalidated: uniq.filter((p) => p.kind === "pattern_invalidated").length },
    maps: { ...maps, carousels: uniq.filter((p) => p.kind === "carousel").length, trading_days: weekDays.length || 5 },
    reads: { days: weekDays.length, bars: sum("bars"), buy: sum("buy"), sell: sum("sell"), wait: sum("wait"), hits: sum("directional_hits"), misses: sum("directional_misses"),
      main_bias: Object.entries(biases).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null }
  };
}

const BIAS_ID = { BULLISH: "leaning up", BEARISH: "leaning down", NEUTRAL: "neutral" };
const CHART_ORDER = ["M15", "H1", "H4", "D1"];

/** The part's lines (before the disclaimer), or null when it has nothing to say. */
export function reviewLines(part, facts) {
  const range = span(facts.week);
  if (part === 1) {
    const p = facts.patterns;
    if (!p.total) return null;
    const charts = CHART_ORDER.filter((c) => p.by_chart[c]).map((c) => `${p.by_chart[c]} on ${c}`);
    return [
      `Education · XAUUSD last week in chart patterns · ${range}`,
      "",
      `${p.total} chart pattern${p.total === 1 ? "" : "s"} confirmed on gold last week: ${list(charts)}.`,
      ...(p.invalidated ? [`${p.invalidated} ${p.invalidated === 1 ? "was" : "were"} invalidated later, when price closed back past the other line.`] : []),
      ...(p.top && p.top.n > 1 ? [`Most seen: ${p.top.name} (${p.top.n}).`] : []),
      "Each one was posted as it confirmed, with the line that would fail it.",
      "Follow to see the next one as it forms."
    ];
  }
  if (part === 2) {
    const r = facts.reads;
    if (r.days < REVIEW_MIN_DAYS || !r.bars) return null;
    const decided = r.hits + r.misses;
    return [
      `Education · How our system read gold last week · ${range}`,
      "",
      `It read the chart every 15 minutes on ${r.days} trading days: ${pct(r.buy, r.bars)}% leaning up, ${pct(r.sell, r.bars)}% leaning down, ${pct(r.wait, r.bars)}% waiting.`,
      ...(r.main_bias ? [`Most frequent read of the days: ${BIAS_ID[r.main_bias] ?? "neutral"}.`] : []),
      ...(decided ? [`Of the directional reads scored an hour later, ${pct(r.hits, decided)}% matched the move.`] : []),
      "A record of how the system read the chart, not a call for this week.",
      "Follow for the daily recap."
    ];
  }
  if (part === 3) {
    const m = facts.maps;
    if (!(m.D1 + m.H4 + m.H1)) return null;
    const hourly = Math.round(m.H1 / Math.max(1, m.trading_days));
    const closes = [...(m.D1 ? [`${m.D1} at daily closes`] : []), ...(m.H4 ? [`${m.H4} at 4-hour closes`] : []), ...(m.H1 ? [hourly >= 2 ? `about ${hourly} a day at hourly closes` : `${m.H1} at hourly closes`] : [])];
    return [
      `Education · How to read a key-level map, from last week's ${m.D1 + m.H4 + m.H1 >= 100 ? "maps" : `${m.D1 + m.H4 + m.H1} maps`}`,
      "",
      `Last week's maps went out ${list(closes)}${m.carousels ? `, plus ${m.carousels} carousel${m.carousels === 1 ? "" : "s"}` : ""}.`,
      "Supply (sell area) is a zone above the price where selling met it before; demand (buy area) is the same below.",
      "A zone is information about where price reacted, not a signal to act.",
      "Save this for the next map."
    ];
  }
  return null;
}

/**
 * The part's draft for one channel, or null (not a review channel, nothing to say, or over the channel's limit). `check`
 * is the guardian as the drafter runs it (({ text }) → { pass, failures }).
 */
export function reviewDraft(part, facts, channel, { check } = {}) {
  if (!REVIEW_CHANNELS.includes(channel)) return null;
  let lines = reviewLines(part, facts);
  if (!lines) return null;
  // finish() cuts from the end, which is where the one ask is: optional lines go first, so the ask stays.
  const ask = lines.at(-1);
  for (const optional of [/^Most seen|^Most frequent/, /invalidated later|^Of the directional/]) {
    const t = finish(lines, channel);
    if (t && t.includes(ask)) break;
    lines = lines.filter((l) => !optional.test(l));
  }
  const text = finish(lines, channel);
  if (!text || !text.includes(ask)) return null;
  if (!text) return null;
  const guardian = check ? check({ text }) : { pass: true, failures: [] };
  return { id: reviewId(facts.week, part, channel), kind: REVIEW_KIND, channel, text, guardian, status: guardian.pass ? "pending" : "blocked" };
}

/** A daily recap's summary as kept for the review (`summarizeDay`'s numbers, no price), and the list kept newest first. */
export const recapDay = (dayIso, s) => ({ day: String(dayIso).slice(0, 10), bars: s.bars, buy: s.buy, sell: s.sell, wait: s.wait, main_bias: s.main_bias, directional_hits: s.directional_hits, directional_misses: s.directional_misses });
export const keepRecapDays = (list, entry) => [entry, ...(Array.isArray(list) ? list : []).filter((d) => d?.day !== entry.day)].sort((a, b) => b.day.localeCompare(a.day)).slice(0, REVIEW_KEEP_DAYS);
