// Instagram's daily budget and backoff (owner 2026-12-08: "Pakai batas harian yang diusulkan, buat kodenya", on the
// proposal in #155). From 7 Dec 17:10Z every Instagram feed publish failed with Meta's "403 Application request limit
// reached" (code 4, subcode 2207051) after about 30 feed posts in 17 hours. Threads, Telegram and every other channel
// are untouched by this file.
//   - Backoff: after a limit error on Instagram, no Instagram publish (and no Instagram insights read) for
//     IG_BACKOFF_HOURS. A held draft stays approved; the desk's own expiry and map supersession end the stale ones.
//   - Maps: Instagram gets a key-level map only at an H4 or D1 close (a map whose charts include H4 or D1); an H1-only
//     map is not drafted for Instagram at all, so no card is rendered for it.
//   - Daily caps per kind over a rolling 24 hours (IG_DAILY_CAPS). A draft over its kind's cap expires at publish
//     ("ig_daily_cap"). Stories and the invalidation notices of a published pattern or harmonic are not capped.

export const IG_CHANNEL = "instagram";
export const IG_BACKOFF_KEY = "ig_backoff";
export const IG_BACKOFF_HOURS = 6;
export const IG_DAILY_CAPS = Object.freeze({ key_levels: 6, pattern: 3, harmonic: 2, carousel: 1, reel: 1 });
export const IG_MAP_CHARTS = Object.freeze(["H4", "D1"]);

/** Pure: whether a Graph error is one of Meta's rate or publishing limits (code 4, any subcode; code 9 / 2207042). */
export function igLimitError(error) {
  const code = Number(error?.code), subcode = Number(error?.subcode);
  if (code === 4) return true;
  if (code === 9 && subcode === 2207042) return true;
  // A step error that kept only the message (the carousel and reel steps keep the code; this is the fallback).
  return /\bApplication request limit reached\b/i.test(String(error?.message ?? ""));
}

/** Pure: the backoff to store after a limit error ({ until, code, subcode }). */
export const igBackoff = (error, now = Date.now()) => ({ until: new Date(now + IG_BACKOFF_HOURS * 3_600_000).toISOString(), code: error?.code ?? null, subcode: error?.subcode ?? null });

/** Pure: whether a stored backoff ({ until }) still holds at `now`. */
export const igBlocked = (backoff, now = Date.now()) => Number.isFinite(Date.parse(backoff?.until)) && Date.parse(backoff.until) > now;

/** Pure: whether a key-level map of these charts is drafted for Instagram. */
export const igMapAllowed = (charts) => Array.isArray(charts) && charts.some((c) => IG_MAP_CHARTS.includes(c));

/**
 * Pure: "ig_daily_cap" when an Instagram draft's kind already has IG_DAILY_CAPS[kind] posts published in the last
 * 24 hours (`published`: [{ channel, kind, published_at }]), else null. Other channels and uncapped kinds: null.
 */
export function igCapReason(draft, published, { now = Date.now(), caps = IG_DAILY_CAPS } = {}) {
  if (draft?.channel !== IG_CHANNEL) return null;
  const cap = caps[draft.kind];
  if (!Number.isInteger(cap)) return null;
  const since = now - 86_400_000;
  const n = (published ?? []).filter((p) => p.channel === IG_CHANNEL && p.kind === draft.kind && Date.parse(p.published_at) >= since).length;
  return n >= cap ? "ig_daily_cap" : null;
}
