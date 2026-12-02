// The CTA agent's cta-trends skill (owner 2026-11-25: ig-viral "Use the official search"; owner 2026-12-02, Skills PR D:
// "Build now, off until approved"): adapted from instagram-agent-skill's ig-viral (SKILL.md; MIT License, Copyright (c)
// 2026 Jake Schincariol: src/agent/LICENSE-instagram-agent-skill), through Threads' own keyword search, never by
// scraping or downloading anyone's video. Pure but for `searchThreads`, which reads Meta's API.
//
// ig-viral finds what is working in the niche, names the hook formula each uses, and writes a swipe file. Threads'
// keyword search returns public posts in Meta's own TOP order but no like or view count, so the order is Meta's (the
// outlier multiple ig-viral computes cannot be), and each post is named by its hook formula (hooks.json, cta-hook) and
// scored (hookscore). Once a day, TREND_QUERIES; the newest posts of the last day only; never our own post, a reply or a
// quote. Kept as a studio setting (`agent_trends:<channel>`), replaced each day: each post's id, link, author's username,
// first line (at most HOOK_MAX characters), its text up to 600 characters (what cta-comment reads, for that day only),
// formula and score; no metrics of anyone. Read only: it posts nothing.
//
// Off until Meta approves `threads_keyword_search` (App Review): without it the search sees only our own posts. The var
// THREADS_KEYWORD_SEARCH "approved" (an owner PR, after the approval and a Threads reconnect asking the permission) turns
// it on, and with it the permission in Threads' connect (src/oauth.mjs) and cta-comment (src/agent/comment.mjs).
import { hookFormula, hookScore, openingLine } from "./hook.mjs";

export const TRENDS_CHANNELS = Object.freeze(["threads"]);
/** The searches: the tag, then words people use (Meta's TOP order, the last day). */
export const TREND_QUERIES = Object.freeze([{ q: "XAUUSD", mode: "TAG" }, { q: "XAUUSD", mode: "KEYWORD" }, { q: "gold price", mode: "KEYWORD" }]);
export const TREND_LIMIT = 25;
export const TRENDS_KEEP = 30;
export const HOOK_MAX = 120;
export const trendsKey = (channel) => `agent_trends:${channel}`;
export const THREADS_SEARCH_FIELDS = "id,text,media_type,permalink,timestamp,username,has_replies,is_quote_post,is_reply";

/** Whether the keyword search may run: { mode: "on" | "off", why }. */
export function keywordSearchMode(env) {
  return String(env?.THREADS_KEYWORD_SEARCH ?? "").trim().toLowerCase() === "approved"
    ? { mode: "on", why: null }
    : { mode: "off", why: "waiting for Meta's approval of threads_keyword_search (THREADS_KEYWORD_SEARCH is not \"approved\")" };
}

/** One keyword search on Threads (GET /keyword_search), the posts of the last `sinceMs`. `get(url)` returns the parsed body. */
export async function searchThreads({ account, q, mode = "KEYWORD", get, now = Date.now(), sinceMs = 86_400_000, limit = TREND_LIMIT }) {
  const params = new URLSearchParams({ q, search_type: "TOP", search_mode: mode, fields: THREADS_SEARCH_FIELDS, limit: String(limit), since: String(Math.floor((now - sinceMs) / 1000)), access_token: account.access_token });
  const b = await get(`https://graph.threads.net/v1.0/keyword_search?${params}`);
  return Array.isArray(b?.data) ? b.data : [];
}

/**
 * The day's trends from the searches' results, in Meta's order (the first query's first): our own posts, replies and quotes
 * left out, one entry per post. Returns { at, posts: [{ id, permalink, username, hook, formula, score, has_replies,
 * timestamp, rank }], formulas: [{ name, n }] }.
 */
export function trendsOf(results, { own = "", now = Date.now() } = {}) {
  const seen = new Set(), posts = [];
  for (const p of results) {
    const id = String(p?.id ?? "");
    if (!/^\d+$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    if (p.is_reply === true || p.is_quote_post === true) continue;
    if (own && String(p.username ?? "").toLowerCase() === own.toLowerCase()) continue;
    const text = String(p.text ?? "").trim();
    if (!text) continue;
    const hook = openingLine(text).slice(0, HOOK_MAX);
    const f = hookFormula(hook);
    posts.push({ id, permalink: /^https:\/\/(www\.)?threads\.(net|com)\//.test(String(p.permalink ?? "")) ? p.permalink : null, username: String(p.username ?? "").slice(0, 40),
      hook, text: text.slice(0, 600), formula: f?.name ?? null, score: hookScore(hook).score, has_replies: p.has_replies === true, timestamp: p.timestamp ?? null, rank: posts.length + 1 });
    if (posts.length >= TRENDS_KEEP) break;
  }
  const counts = {};
  for (const p of posts) if (p.formula) counts[p.formula] = (counts[p.formula] ?? 0) + 1;
  return { at: new Date(now).toISOString(), posts, formulas: Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name, n]) => ({ name, n })) };
}
