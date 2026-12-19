// The CTA agent's model router (owner 2026-11-25: "agent cta pakai router", the model Beam on platform.reflection.ai;
// "setuju semua"). One OpenAI-compatible Chat Completions endpoint, so the model is a setting, not code:
// MODEL_BASE_URL (default Reflection's https://api.reflection.ai/openai/v1) and MODEL_ID (default
// Beam-1.0-501B-A23B), with the key in the Worker secret REFLECTION_API_KEY that the owner sets through the platform.
//
// What it guards (the design note "CTA agent, phase 1: Threads"):
//   - the studio's switch (studio setting `agent_model`, { enabled }): off until an approver turns it on, then no call
//     whenever it is off;
//   - a daily cap in dollars (MODEL_DAILY_USD, default 1) over the WIB day, from each call's tokens at the listed
//     prices (MODEL_PRICE_IN, MODEL_PRICE_OUT per million tokens; the defaults are the highest third-party listings);
//   - Reflection's own answers: a 429 or 403 stops the call (Reflection's prepaid credit is the second cap);
//   - data retention: Reflection states it on every answer (`reflection-data-retention`); "contributor" (the request
//     may train its models) turns the model off in the studio and the answer is thrown away;
//   - reasoning effort "low" by default (Beam always reasons; its reasoning tokens bill as output);
//   - free only (owner 2026-11-25: "tetap siapkan callback jika beam tidak bisa dijangkau atau menjadi berbayar atau
//     lebih dari batasan"; Reflection's free Beta: 10M input and 1M output tokens a day, 60 a minute, shared by the
//     organisation): MODEL_FREE_ONLY "on" by default; a 402, a billing or credit error, or an answer that reports a cost
//     above 0 turns the model off in the studio with the reason and logs `cta_model_off` once; CTA's own daily token
//     caps (MODEL_DAILY_TOKENS_IN, MODEL_DAILY_TOKENS_OUT; CTA's share until the organisation's split is set) and a
//     per-minute guard (MODEL_RPM, default 20; CTA's share of the free Beta, orchestrator 2026-11-25: 1M input, 200k output, 20 a minute, about ten times CTA's estimated use) skip the call. Every skip leaves the caller's fallback: the template, or
//     no reply.
// Every call is logged (tokens, cost, status, retention), never its prompt or answer. Text it writes is shown only in
// the studio until the owner's Replies PR says otherwise; it never states a price or a level it was not given.
//
// Claude (owner 2026-12-02: "semua content production dialihkan ke claude API router"): once the Worker secret
// ANTHROPIC_API_KEY is set, every call goes to the Anthropic Messages API instead (src/agent/anthropic.mjs): the model
// and its prices from the studio setting `agent_model_anthropic`, the budget ($10 a WIB day, $190 in all, nothing after
// 2026-12-20 23:59 WIB) checked before each call, and every skip or failure the caller's template, as with Beam.
// Command's CTA row stays the switch: Claude is called only while its state is "on", the global paid stop is not set
// (orchestrator 2026-12-02: the owner's platform-wide kill switch for paid model spend) and its mode is paid_capped
// (free_only allows free models only; Claude is a paid call).
//
// OpenRouter (owner 2026-12-19: "CTA ikut OpenRouter, lanjutkan PR"; src/agent/openrouter.mjs): while the var
// OPENROUTER_MODE is record or live and the Worker secret OPENROUTER_API_KEY is set, the calls of OPENROUTER_TASKS
// (write, slides, frames, reel, audit_summary) go to a small open model there first, capped at $1 a WIB day; every
// other call (replies, comments, the narration) takes the paths above as before. A paid call: Command's CTA row stays
// the switch exactly as for Claude (on, the global paid stop clear, paid_capped). In record the answer is checked and
// its outcome stored, but the caller keeps its template (`record: true` on the answer).
import { anthropicConfig, ANTHROPIC_SETTING, ANTHROPIC_EFFORTS, ANTHROPIC_MIN_TOKENS, ANTHROPIC_BUDGET, toMessages, sendAnthropic, worstCase, budgetAllows, anthropicCost, daysLeft } from "./anthropic.mjs";
import { openrouterConfig, openrouterTakes, sendOpenRouter, worstCost, fallbackCost, OPENROUTER_DEFAULTS, OPENROUTER_TASKS, NO_CREDIT_WAIT_MS } from "./openrouter.mjs";
/** The router's Worker secrets, set by the owner (organism.json `deploy.secrets_kept`). */
export const AGENT_SECRETS = Object.freeze(["REFLECTION_API_KEY", "ANTHROPIC_API_KEY", "OPENROUTER_API_KEY"]);
export const MODEL_DEFAULTS = Object.freeze({ base: "https://api.reflection.ai/openai/v1", model: "Beam-1.0-501B-A23B", daily_usd: 1, price_in: 0.4, price_out: 1.2,
  free_only: true, tokens_in_day: 1_000_000, tokens_out_day: 200_000, rpm: 20 });
/** The skips that end a run quietly: the caller falls back (the template, or no reply) and tries again later. */
export const MODEL_STOPS = Object.freeze(["off", "no_key", "budget", "retention", "tokens", "rpm", "paid", "rate", "command_off", "no_model", "budget_total", "expired", "paid_stop", "mode_free_only"]);
const BILLING = /billing|credit|payment|insufficient[_ ]?(funds|balance)|prepaid|paid[_ ]?plan|upgrade|subscription/i;
/** A 429's wait when it names no daily limit and gives no Retry-After. */
export const RATE_BACKOFF_MS = 60_000;
/** The studio setting that holds a 429's wait: { until, reason }. The model stays on. */
export const RATE_KEY = "agent_model_rate";
const DAILY = /\b(day|daily|per[ _-]?day|24[ _-]?h(ours?)?)\b/i;
/**
 * Pure: until when the router waits after a 429 (orchestrator 2026-11-26: a 429 is always a rate stop, never paid,
 * whatever its text says). A daily limit waits until 00:00 UTC; otherwise Retry-After (seconds or an HTTP date),
 * else RATE_BACKOFF_MS.
 */
export function rateUntil(said, retryAfter, now = Date.now()) {
  if (DAILY.test(String(said ?? ""))) return Math.floor(now / DAY) * DAY + DAY;
  const ra = String(retryAfter ?? "").trim();
  if (/^\d+$/.test(ra)) return now + Math.min(Number(ra), 86_400) * 1000;
  const at = Date.parse(ra);
  if (ra && Number.isFinite(at) && at > now) return Math.min(at, now + DAY);
  return now + RATE_BACKOFF_MS;
}
/**
 * Command's CTA Beam row is the switch (ADR-0007 amendment; owner 2026-11-27: "usulan saya"): the router reads it as the
 * kernel agent `cta-model-router` over the AgentRpc Service Binding (`AGENTS`, host-pinned to cryptophys-cta), at most once
 * a minute, and calls Beam only while CTA's own effective state is on and free_only with no global paid stop. A read that
 * fails, is denied or is not CTA's is off (fail closed). The studio's `agent_model` can only turn Beam off.
 */
export const KERNEL_AGENT = "cta-model-router";
export const KERNEL_CAPABILITIES = Object.freeze(["model_router.status", "model_router.report_paid"]);
export const KERNEL_KEY = "agent_model_kernel";
export const KERNEL_READ_MS = 60_000;
const kernelMemo = new WeakMap();
/** Command's switch for CTA as last read: { at, on, state, mode, paid_off, reason }; read again after KERNEL_READ_MS. */
export async function kernelSwitch(env, store, now = Date.now()) {
  if (typeof env?.AGENTS?.syscall !== "function") return { at: null, on: false, reason: "not_connected" };
  const fresh = (v) => { const t = Date.parse(v?.at); return Number.isFinite(t) && now >= t && now - t < KERNEL_READ_MS; };
  const memo = kernelMemo.get(env.AGENTS);
  if (fresh(memo)) return memo;
  const stored = (await store.setting(KERNEL_KEY).catch(() => null))?.value;
  if (fresh(stored)) { kernelMemo.set(env.AGENTS, stored); return stored; }
  let next;
  try {
    const r = await env.AGENTS.syscall(KERNEL_AGENT, "model_router.status", {});
    const s = r?.outcome === "succeeded" ? r.result : null;
    if (!s || s.schema !== "model_router.status.v1" || s.system !== "cta") next = { on: false, reason: String(r?.reason ?? (s ? "not_cta_status" : r?.outcome ?? "no_answer")).slice(0, 120) };
    else {
      // The status's global.paid_off is a boolean (the platform's globalView: RouterGlobalRow.paid_off, false when clear;
      // found 2026-12-02 when a clear row read as command_off); D1's own column is 0 or 1. Clear only on false or 0, set
      // only on true or 1; anything else (a missing row, null, a string) is neither: fail closed.
      const po = s.global?.paid_off;
      const clear = s.global != null && (po === false || po === 0);
      const paidOff = po === true || po === 1;
      const on = s.state?.state === "on" && s.state?.mode === "free_only" && clear;
      const cap = s.state?.paid_cap_usd;
      next = { on, state: s.state?.state ?? null, mode: s.state?.mode ?? null, paid_cap_usd: typeof cap === "number" && Number.isFinite(cap) ? cap : null,
        paid_off: paidOff, clear, reason: on ? null : paidOff ? "paid_stop" : s.global == null ? "no_global_row" : !clear ? "paid_off_unreadable" : s.state?.state !== "on" ? "command_off" : "mode_not_free_only" };
    }
  } catch { next = { on: false, reason: "read_failed" }; }
  next = { at: new Date(now).toISOString(), ...next };
  await store.saveSetting({ key: KERNEL_KEY, value: next, actor: "cta-agent" }).catch(() => null);
  kernelMemo.set(env.AGENTS, next);
  return next;
}
/** On CTA's own paid sign: one model_router.report_paid as cta-model-router (the global stop). True when the kernel took it. */
export async function reportPaidSign(env, store, signal, now = Date.now()) {
  if (typeof env?.AGENTS?.syscall !== "function") return false;
  let ok = false;
  try { ok = (await env.AGENTS.syscall(KERNEL_AGENT, "model_router.report_paid", { signal }))?.outcome === "succeeded"; } catch { ok = false; }
  const off = { at: new Date(now).toISOString(), on: false, reason: "paid_stop" };
  kernelMemo.set(env.AGENTS, off);
  await store.saveSetting({ key: KERNEL_KEY, value: off, actor: "cta-agent" }).catch(() => null);
  console.log("cta_model_report_paid", JSON.stringify({ signal, reported: ok }));
  return ok;
}
const WIB = 7 * 3_600_000;
const DAY = 86_400_000;
const pos = (v, d) => (Number.isFinite(Number(v)) && Number(v) >= 0 && String(v).trim() !== "" ? Number(v) : d);

/** The router's settings from the Worker's vars and secret (the key itself never leaves this function's caller). */
export function modelConfig(env = {}) {
  const base = String(env.MODEL_BASE_URL || MODEL_DEFAULTS.base).replace(/\/+$/, "");
  return {
    base: /^https:\/\//.test(base) ? base : MODEL_DEFAULTS.base,
    model: String(env.MODEL_ID || MODEL_DEFAULTS.model).slice(0, 120),
    daily_usd: pos(env.MODEL_DAILY_USD, MODEL_DEFAULTS.daily_usd),
    price_in: pos(env.MODEL_PRICE_IN, MODEL_DEFAULTS.price_in),
    price_out: pos(env.MODEL_PRICE_OUT, MODEL_DEFAULTS.price_out),
    free_only: String(env.MODEL_FREE_ONLY ?? "on").trim().toLowerCase() !== "off",
    tokens_in_day: pos(env.MODEL_DAILY_TOKENS_IN, MODEL_DEFAULTS.tokens_in_day),
    tokens_out_day: pos(env.MODEL_DAILY_TOKENS_OUT, MODEL_DEFAULTS.tokens_out_day),
    rpm: pos(env.MODEL_RPM, MODEL_DEFAULTS.rpm),
    has_key: Boolean(String(env.REFLECTION_API_KEY ?? "").trim())
  };
}
/** The start of the WIB day holding `t`, as an ISO time. */
export const wibDayStartIso = (t) => new Date(Math.floor((t + WIB) / DAY) * DAY - WIB).toISOString();
/** A call's cost in dollars from its tokens. */
export const costOf = (cfg, tokensIn, tokensOut) => Math.round(((tokensIn * cfg.price_in + tokensOut * cfg.price_out) / 1e6) * 1e6) / 1e6;

/**
 * One chat completion through the router. `store` holds the switch and the log: { setting(key), saveSetting(input),
 * record(call), spendSince(iso), outcome?(id, { kept, reason }) }. Returns { ok: true, text, usage, cost_usd, retention }
 * or { ok: false, skipped | error }. `call` is the call's row in the log, for reportOutcome; `record: true` (OpenRouter
 * in record) means the answer is measured only: the caller checks it, reports the outcome and keeps its template.
 */
export async function askModel(env, store, opts) {
  // OpenRouter first, for its tasks only, while its switch is not off and its key is set (owner 2026-12-19).
  if (openrouterTakes(env, opts?.purpose)) return askOpenRouter(env, store, opts);
  if (String(env?.ANTHROPIC_API_KEY ?? "").trim()) return askAnthropic(env, store, opts);
  // Beam keeps its own effort ("low"): the callers' effort is Claude's (orchestrator 2026-12-02).
  return askBeam(env, store, { ...opts, effort: undefined });
}

/**
 * The Claude path (src/agent/anthropic.mjs). `effort` low to max (default medium), `schema` a JSON schema for the
 * answer (then `json` is the parsed answer). Returns as askModel, plus `model`, the model that served the call.
 */
async function askAnthropic(env, store, { purpose, messages, maxTokens = 2000, effort = "medium", schema = null, fetcher, now = Date.now(), timeoutMs }) {
  const cfg = anthropicConfig(env, (await store.setting(ANTHROPIC_SETTING).catch(() => null))?.value ?? null);
  if (!cfg.model) return { ok: false, skipped: "no_model", reason: cfg.why };
  const sw = await store.setting("agent_model").catch(() => null);
  if (sw?.value?.enabled === false) return { ok: false, skipped: "off", reason: sw?.value?.reason ?? "turned off in the studio" };
  const level = ANTHROPIC_EFFORTS.includes(effort) ? effort : "medium";
  const max_tokens = Math.min(64_000, Math.max(Number(maxTokens) || 0, ANTHROPIC_MIN_TOKENS[level]));
  const req = toMessages(messages);
  if (req.error) return { ok: false, error: req.error };
  const today = (await store.spendSince(wibDayStartIso(now), "anthropic")).cost_usd;
  const total = (await store.spendSince(new Date(0).toISOString(), "anthropic")).cost_usd;
  const worst = worstCase(cfg.models, req, max_tokens);
  const budget = budgetAllows({ today, total, worst, now });
  if (!budget.ok) return { ok: false, ...budget };
  const minute = await store.spendSince(new Date(now - 60_000).toISOString(), "anthropic");
  if (minute.calls >= MODEL_DEFAULTS.rpm) return { ok: false, skipped: "rpm", calls_last_minute: minute.calls };
  const wait = await store.setting(RATE_KEY).catch(() => null);
  const waitUntil = Date.parse(wait?.value?.until);
  if (Number.isFinite(waitUntil) && now < waitUntil) return { ok: false, skipped: "rate", until: wait.value.until };
  const command = await kernelSwitch(env, store, now);
  if (command.state !== "on") return { ok: false, skipped: "command_off", reason: command.reason ?? "command_off" };
  // The global paid stop (Command's platform-wide kill switch for paid model spend, orchestrator 2026-12-02) stops Claude
  // too, and fails closed as Beam's does: only a global row whose paid_off reads exactly 0 lets the call through.
  if (command.clear !== true) return { ok: false, skipped: "paid_stop", reason: command.paid_off === true ? "paid_stop" : "no_global_row" };
  // Command's mode is the owner's word on paid calls (orchestrator 2026-12-02): free_only allows free models only, and
  // Claude through the Anthropic key is a paid call (prepaid credit), so it runs only while CTA's row is paid_capped.
  if (command.mode !== "paid_capped") return { ok: false, skipped: "mode_free_only", reason: `Command's CTA row is ${command.mode ?? "unknown"}, not paid_capped` };
  const started = Date.now();
  const r = await sendAnthropic(env, { model: cfg.model, ...req, maxTokens: max_tokens, effort: level, schema, ...(fetcher ? { fetcher } : {}), ...(timeoutMs ? { timeoutMs } : {}) });
  const u = r.usage ?? {};
  const cache = { cache_read: Number(u.cache_read_input_tokens) || 0, cache_write: Number(u.cache_creation_input_tokens) || 0 };
  const tokens_in = (Number(u.input_tokens) || 0) + cache.cache_read + cache.cache_write, tokens_out = Number(u.output_tokens) || 0;
  const cost_usd = r.usage ? anthropicCost(cfg.models, cfg.model, r.served, u) : 0;
  const ms = Math.max(0, Date.now() - started);
  // Counts and times only, never the prompt or the answer (cta_model_call), with the cache's reads and writes.
  console.log("cta_model_call", JSON.stringify({ purpose, provider: "anthropic", status: r.status, ms, tokens_in, tokens_out, ...cache, cost_usd, fallback: r.served && r.served !== cfg.model ? true : undefined }));
  const call = callId(await store.record({ purpose, provider: "anthropic", model: r.served ?? cfg.model, status: r.status, ms, tokens_in, tokens_out, cost_usd, detail: `cache_read ${cache.cache_read} cache_write ${cache.cache_write}${r.error ? ` ${r.error}` : ""}` }).catch(() => false));
  if (r.status === "http_429") {
    const until = new Date(rateUntil(r.said, r.retry_after, now)).toISOString();
    await store.saveSetting({ key: RATE_KEY, value: { until, reason: "rate_limited" }, actor: "cta-agent" }).catch(() => null);
    console.log("cta_model_rate", JSON.stringify({ purpose, until }));
    return { ok: false, skipped: "rate", until };
  }
  // Out of credit: the model goes off here with the reason (the studio shows it); posts keep their templates.
  if (/^http_4/.test(r.status) && BILLING.test(String(r.said ?? ""))) {
    await store.saveSetting({ key: "agent_model", value: { enabled: false, reason: "Anthropic reported a billing or credit error: the model is off until an approver turns it on; posts keep their templates" }, actor: "cta-agent" }).catch(() => null);
    console.log("cta_model_off", JSON.stringify({ purpose, reason: "anthropic_billing" }));
    return { ok: false, skipped: "paid" };
  }
  if (r.status !== "ok") return { ok: false, error: `the model gave no answer: ${r.error ?? r.status}`, status: r.status };
  let json;
  if (schema) {
    try { json = JSON.parse(r.text); } catch { return { ok: false, error: "the model's answer is not JSON" }; }
  }
  return { ok: true, text: r.text, ...(schema ? { json } : {}), usage: { tokens_in, tokens_out, ...cache }, cost_usd, model: r.served, ...(call ? { call } : {}) };
}

/** A call's row id from store.record's answer (a number), else null. */
const callId = (v) => (Number.isInteger(v) && v > 0 ? v : null);
/**
 * A caller's verdict on an answer, stored on its call's row (never the text): whether its guards kept the model's
 * words, and the reason when they did not. Quiet when the store keeps no outcomes or the call has no row.
 */
export async function reportOutcome(store, answer, { kept, reason = null } = {}) {
  if (!answer?.call || typeof store?.outcome !== "function") return false;
  // A verdict that cannot be stored never stops the post.
  try { return Boolean(await store.outcome(answer.call, { kept: kept === true, reason: reason == null ? null : String(reason).slice(0, 200) })); } catch { return false; }
}

/**
 * The OpenRouter path (src/agent/openrouter.mjs). `schema` a JSON schema for the answer (then `json` is the parsed and
 * checked answer). Returns as askModel, plus `model`, `provider` "openrouter", `call` and, in record, `record: true`.
 */
async function askOpenRouter(env, store, { purpose, messages, maxTokens = 2000, schema = null, fetcher, now = Date.now(), timeoutMs }) {
  const cfg = openrouterConfig(env);
  const sw = await store.setting("agent_model").catch(() => null);
  if (sw?.value?.enabled === false) return { ok: false, skipped: "off", reason: sw?.value?.reason ?? "turned off in the studio" };
  const max_tokens = Math.max(Number(maxTokens) || 0, OPENROUTER_DEFAULTS.min_tokens);
  const today = (await store.spendSince(wibDayStartIso(now), "openrouter")).cost_usd;
  const worst = worstCost(messages, max_tokens);
  if (today + worst > cfg.daily_usd) return { ok: false, skipped: "budget", spent_usd: today, cap_usd: cfg.daily_usd, worst_usd: worst };
  const minute = await store.spendSince(new Date(now - 60_000).toISOString(), "openrouter");
  if (minute.calls >= MODEL_DEFAULTS.rpm) return { ok: false, skipped: "rpm", calls_last_minute: minute.calls };
  const wait = await store.setting(RATE_KEY).catch(() => null);
  const waitUntil = Date.parse(wait?.value?.until);
  if (Number.isFinite(waitUntil) && now < waitUntil) return { ok: false, skipped: wait?.value?.reason === "no_credit" ? "paid" : "rate", until: wait.value.until };
  // A paid call, so Command's switch as for Claude: CTA's row on, the global paid stop clear, and paid_capped.
  const command = await kernelSwitch(env, store, now);
  if (command.state !== "on") return { ok: false, skipped: "command_off", reason: command.reason ?? "command_off" };
  if (command.clear !== true) return { ok: false, skipped: "paid_stop", reason: command.paid_off === true ? "paid_stop" : "no_global_row" };
  if (command.mode !== "paid_capped") return { ok: false, skipped: "mode_free_only", reason: `Command's CTA row is ${command.mode ?? "unknown"}, not paid_capped` };
  const started = Date.now();
  const r = await sendOpenRouter(env, cfg, { purpose, messages, maxTokens: max_tokens, schema, ...(fetcher ? { fetcher } : {}), ...(timeoutMs ? { timeoutMs } : {}) });
  const { tokens_in, tokens_out } = r.usage;
  // OpenRouter's own figure; an answer without one is priced from its tokens at the fallback prices, never at zero.
  const cost_usd = r.usage.cost != null ? Math.round(r.usage.cost * 1e6) / 1e6 : fallbackCost(tokens_in, tokens_out);
  const ms = Math.max(0, Date.now() - started);
  // Counts and times only, never the prompt or the answer (cta_model_call).
  console.log("cta_model_call", JSON.stringify({ purpose, provider: "openrouter", mode: cfg.mode, status: r.status, ms, tokens_in, tokens_out, cost_usd }));
  const call = callId(await store.record({ purpose, provider: "openrouter", model: cfg.model, status: r.status, ms, tokens_in, tokens_out, cost_usd, mode: cfg.mode, detail: r.error ?? null }).catch(() => false));
  // A 429 waits for its Retry-After; a 402 is no credit and waits for the owner (an hour between tries). The model
  // stays on either way and posts keep their templates.
  if (r.code === 429 || r.code === 402) {
    const paid = r.code === 402;
    const until = new Date(paid && !/^\d+$/.test(String(r.retry_after ?? "").trim()) ? now + NO_CREDIT_WAIT_MS : rateUntil(r.said, r.retry_after, now)).toISOString();
    await store.saveSetting({ key: RATE_KEY, value: { until, reason: paid ? "no_credit" : "rate_limited" }, actor: "cta-agent" }).catch(() => null);
    console.log("cta_model_rate", JSON.stringify({ purpose, provider: "openrouter", until, reason: paid ? "no_credit" : "rate_limited" }));
    return { ok: false, skipped: paid ? "paid" : "rate", until };
  }
  if (r.status !== "ok") return { ok: false, error: `the model gave no answer: ${r.error ?? r.status}`, status: r.status };
  return { ok: true, text: r.text, ...(schema ? { json: r.json } : {}), usage: { tokens_in, tokens_out }, cost_usd, model: cfg.model, provider: "openrouter", ...(call ? { call } : {}), ...(cfg.mode === "record" ? { record: true } : {}) };
}

/** The Beam path (Reflection's OpenAI-compatible endpoint), as before Claude. */
async function askBeam(env, store, { purpose, messages, maxTokens = 2000, effort = "low", fetcher = (...a) => fetch(...a), now = Date.now(), timeoutMs = 30_000 }) {
  const cfg = modelConfig(env);
  if (!cfg.has_key) return { ok: false, skipped: "no_key" };
  const sw = await store.setting("agent_model").catch(() => null);
  // The studio's switch only turns Beam off (owner 2026-11-27: "usulan saya"); Command's CTA row turns it on.
  if (sw?.value?.enabled === false) return { ok: false, skipped: "off", reason: sw?.value?.reason ?? "turned off in the studio" };
  const spent = await store.spendSince(wibDayStartIso(now));
  if (spent.cost_usd >= cfg.daily_usd) return { ok: false, skipped: "budget", spent_usd: spent.cost_usd, cap_usd: cfg.daily_usd };
  if (spent.tokens_in >= cfg.tokens_in_day || spent.tokens_out >= cfg.tokens_out_day) return { ok: false, skipped: "tokens", tokens_in: spent.tokens_in, tokens_out: spent.tokens_out };
  const minute = await store.spendSince(new Date(now - 60_000).toISOString());
  if (minute.calls >= cfg.rpm) return { ok: false, skipped: "rpm", calls_last_minute: minute.calls };
  const wait = await store.setting(RATE_KEY).catch(() => null);
  const waitUntil = Date.parse(wait?.value?.until);
  if (Number.isFinite(waitUntil) && now < waitUntil) return { ok: false, skipped: "rate", until: wait.value.until };
  const command = await kernelSwitch(env, store, now);
  if (!command.on) return { ok: false, skipped: "command_off", reason: command.reason };
  // Each call: a row in the Desk's model_calls and one telemetry line, counts and times only, never its text
  // (cta_model_call; orchestrator 2026-11-28, so Beam's results can be read from telemetry).
  let started = null;
  const log = (c) => {
    const ms = started == null ? null : Math.max(0, Date.now() - started);
    console.log("cta_model_call", JSON.stringify({ purpose, status: c.status, ms, tokens_in: c.tokens_in ?? 0, tokens_out: c.tokens_out ?? 0, retention: c.retention ?? null }));
    return store.record({ purpose, model: cfg.model, ms, ...c }).catch(() => false);
  };
  // Free only: the model goes off with the reason (the studio shows it) and one log line; callers fall back.
  const turnOff = async (reason) => {
    await store.saveSetting({ key: "agent_model", value: { enabled: false, reason }, actor: "cta-agent" }).catch(() => null);
    console.log("cta_model_off", JSON.stringify({ purpose, reason }));
  };
  let res;
  started = Date.now();
  try {
    res = await fetcher(`${cfg.base}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${env.REFLECTION_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ model: cfg.model, messages, max_completion_tokens: maxTokens, reasoning_effort: effort }),
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (e) {
    await log({ status: "network_error", detail: String(e?.name ?? "error") });
    return { ok: false, error: "the model did not answer" };
  }
  const retention = String(res.headers.get("reflection-data-retention") ?? "").toLowerCase() || null;
  const body = await res.json().catch(() => null);
  const usage = { tokens_in: Number(body?.usage?.prompt_tokens) || 0, tokens_out: Number(body?.usage?.completion_tokens) || 0 };
  const cost_usd = costOf(cfg, usage.tokens_in, usage.tokens_out);
  if (retention === "contributor") {
    await log({ status: "refused_retention", retention, ...usage, cost_usd });
    await store.saveSetting({ key: "agent_model", value: { enabled: false, reason: "Reflection answered under contributor terms (it may train on our data): the model is off until an approver turns it on" }, actor: "cta-agent" }).catch(() => null);
    return { ok: false, skipped: "retention" };
  }
  const billed = Number(body?.usage?.cost ?? body?.usage?.total_cost ?? body?.cost ?? 0);
  const said = `${body?.error?.code ?? ""} ${body?.error?.type ?? ""} ${body?.error?.message ?? ""}`;
  // A 429 is a rate stop, never paid, whatever its text says (Reflection's daily free-quota 429 reads "... upgrade your
  // plan for higher limits"): the router waits for the reset and the model stays on; posts keep their templates.
  if (res.status === 429) {
    const until = new Date(rateUntil(said, res.headers.get("retry-after"), now)).toISOString();
    await log({ status: "http_429", retention, ...usage, cost_usd, detail: "rate" });
    await store.saveSetting({ key: RATE_KEY, value: { until, reason: String(body?.error?.code ?? body?.error?.type ?? "rate_limited").slice(0, 60) }, actor: "cta-agent" }).catch(() => null);
    console.log("cta_model_rate", JSON.stringify({ purpose, until }));
    return { ok: false, skipped: "rate", until };
  }
  // Paid: a 402, a cost above 0 on a 2xx, or billing words on another 4xx (never on a 5xx).
  const billingRefusal = res.status >= 400 && res.status < 500 && BILLING.test(said);
  if (cfg.free_only && (res.status === 402 || billingRefusal || (res.ok && Number.isFinite(billed) && billed > 0))) {
    await log({ status: res.status === 402 ? "http_402" : billed > 0 ? "billed" : `http_${res.status}`, retention, ...usage, cost_usd, detail: "paid" });
    const signal = res.status === 402 ? "http_402" : res.ok && billed > 0 ? "cost_field" : "billing_error";
    // The kernel's global stop turns Beam off for every system until the owner turns it on again on Command; only when
    // the report did not reach the kernel does the studio's own switch go off too, so Beam stays off either way.
    const reported = await reportPaidSign(env, store, signal, now);
    if (!reported) await turnOff(`Reflection asked for payment or reported a cost (${res.status === 402 ? "402" : billed > 0 ? `cost ${billed}` : String(body?.error?.code ?? res.status).slice(0, 40)}) and the platform could not be told: the model is off here until an approver turns it on; posts keep their templates`);
    return { ok: false, skipped: "paid", reported };
  }
  if (!res.ok) {
    const code = String(body?.error?.code ?? res.status).slice(0, 60);
    await log({ status: `http_${res.status}`, retention, ...usage, cost_usd, detail: code });
    return { ok: false, error: `the model refused: ${code}`, status: res.status };
  }
  const text = String(body?.choices?.[0]?.message?.content ?? "").trim();
  const call = callId(await log({ status: text ? "ok" : "empty", retention, ...usage, cost_usd }));
  return text ? { ok: true, text, usage, cost_usd, retention, ...(call ? { call } : {}) } : { ok: false, error: "the model returned no text" };
}

/** The router's state for the studio: the switch, today's spend against the cap, the latest calls. */
export async function modelStatus(env, store, { now = Date.now() } = {}) {
  const cfg = modelConfig(env);
  const sw = await store.setting("agent_model").catch(() => null);
  const command = (await store.setting(KERNEL_KEY).catch(() => null))?.value ?? null;
  return {
    model: cfg.model, host: new URL(cfg.base).host, has_key: cfg.has_key, enabled: sw?.value?.enabled !== false, reason: sw?.value?.enabled === false ? (sw?.value?.reason ?? "turned off in the studio") : null,
    connected: typeof env?.AGENTS?.syscall === "function", command,
    switched_by: sw?.updated_by ?? null, switched_at: sw?.updated_at ?? null,
    cap_usd: cfg.daily_usd, free_only: cfg.free_only, caps: { tokens_in: cfg.tokens_in_day, tokens_out: cfg.tokens_out_day, rpm: cfg.rpm },
    today: await store.spendSince(wibDayStartIso(now)), recent: await store.recent(10),
    anthropic: await anthropicStatus(env, store, now),
    openrouter: await openrouterStatus(env, store, now)
  };
}

/**
 * OpenRouter's state for the studio: the switch, the key, the model, today's spend against the cap, and whether the
 * next call of one of its tasks would go out or what blocks it (askOpenRouter's order).
 */
export async function openrouterStatus(env, store, now = Date.now()) {
  const cfg = openrouterConfig(env);
  const today = await store.spendSince(wibDayStartIso(now), "openrouter");
  const sw = await store.setting("agent_model").catch(() => null);
  const cmd = (await store.setting(KERNEL_KEY).catch(() => null))?.value ?? null;
  const wait = (await store.setting(RATE_KEY).catch(() => null))?.value ?? null;
  const waiting = Number.isFinite(Date.parse(wait?.until)) && now < Date.parse(wait.until);
  const blocked = cfg.mode === "off" ? "mode_off" : !cfg.has_key ? "no_key" : sw?.value?.enabled === false ? "off" : today.cost_usd >= cfg.daily_usd ? "budget"
    : waiting ? (wait.reason === "no_credit" ? "paid" : "rate") : !cmd ? "command_not_read" : cmd.state !== "on" ? "command_off"
    : cmd.clear !== true ? (cmd.paid_off === true ? "paid_stop" : "no_global_row") : cmd.mode !== "paid_capped" ? "mode_free_only" : null;
  return {
    mode: cfg.mode, has_key: cfg.has_key, model: cfg.model, host: new URL(cfg.base).host, tasks: [...OPENROUTER_TASKS],
    gate: blocked ? { ready: false, blocked } : { ready: true, blocked: null }, waiting_until: waiting ? wait.until : null,
    today_usd: today.cost_usd, today_calls: today.calls, daily_cap_usd: cfg.daily_usd, left_today_usd: Math.round(Math.max(0, cfg.daily_usd - today.cost_usd) * 100) / 100
  };
}

/** Claude's state for the studio: the key, the model, the spend left today and in all, the days left. */
export async function anthropicStatus(env, store, now = Date.now()) {
  const cfg = anthropicConfig(env, (await store.setting(ANTHROPIC_SETTING).catch(() => null))?.value ?? null);
  const today = await store.spendSince(wibDayStartIso(now), "anthropic");
  const total = await store.spendSince(new Date(0).toISOString(), "anthropic");
  const r2 = (n) => Math.round(n * 100) / 100;
  // Command as last read (KERNEL_KEY), and the verdict of Claude's own gates in askAnthropic's order: whether the next
  // call would go out, or what blocks it (orchestrator 2026-12-02, after a silent command_off).
  const cmd = (await store.setting(KERNEL_KEY).catch(() => null))?.value ?? null;
  const sw = await store.setting("agent_model").catch(() => null);
  const command = cmd ? { state: cmd.state ?? null, mode: cmd.mode ?? null, paid_cap_usd: cmd.paid_cap_usd ?? null, paid_off: cmd.paid_off === true, clear: cmd.clear === true, reason: cmd.reason ?? null, at: cmd.at ?? null } : null;
  const blocked = !cfg.has_key ? "no_key" : !cfg.model ? "no_model" : now > Date.parse(ANTHROPIC_BUDGET.until) ? "expired"
    : sw?.value?.enabled === false ? "off" : !command ? "command_not_read" : command.state !== "on" ? "command_off"
    : command.clear !== true ? (command.paid_off ? "paid_stop" : "no_global_row") : command.mode !== "paid_capped" ? "mode_free_only" : null;
  return {
    gate: blocked ? { ready: false, blocked } : { ready: true, blocked: null }, command,
    has_key: cfg.has_key, model: cfg.model, models: cfg.models ? Object.keys(cfg.models) : [], why: cfg.why,
    active: cfg.has_key, expired: now > Date.parse(ANTHROPIC_BUDGET.until), until: ANTHROPIC_BUDGET.until, days_left: daysLeft(now),
    today_usd: today.cost_usd, today_calls: today.calls, daily_cap_usd: ANTHROPIC_BUDGET.daily_usd, left_today_usd: r2(Math.max(0, ANTHROPIC_BUDGET.daily_usd - today.cost_usd)),
    total_usd: total.cost_usd, total_calls: total.calls, total_cap_usd: ANTHROPIC_BUDGET.total_usd, left_total_usd: r2(Math.max(0, ANTHROPIC_BUDGET.total_usd - total.cost_usd))
  };
}
