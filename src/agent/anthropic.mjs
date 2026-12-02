// The router's Claude provider (owner 2026-12-02, through the orchestrator: "semua content production dialihkan ke claude
// API router, karena ternyata kita punya $200 akan expired 20 Dec, gunakan model yang proper"): the Anthropic Messages API
// through the official SDK (@anthropic-ai/sdk), behind the same router (src/agent/router.mjs) and rule 4's guards.
//
// - The key is the Worker secret ANTHROPIC_API_KEY, set by the owner in the dashboard; without it the router stays as
//   it was (Beam) and posts keep their templates.
// - The model is never in the repo: an approver stores it in the studio setting `agent_model_anthropic`
//   ({ model, models: { <id>: { in, out, cache_write, cache_read } } }, dollars per million tokens). `models` is the
//   allow-list and the price table: a model outside it is refused (no call, templates). With the key but no valid
//   model, every call is skipped (`no_model`): templates.
// - The budget (orchestrator 2026-12-02), checked before every call from a worst case (the prompt's tokens estimated
//   high, max_tokens at the highest output price): at most ANTHROPIC_BUDGET.daily_usd a WIB day and total_usd over every
//   Anthropic call ever (content, replies and comments alike); after `until` (2026-12-20 23:59 WIB, when the credit
//   expires) no call at all. Each call's cost comes from its usage (cache writes and reads included) at the row of the
//   model that served it (a refusal fallback can serve another), never below the requested model's row; a model not in
//   the table costs the highest row.
// - Each request: adaptive thinking (never disabled), `output_config.effort`, `output_config.format` for JSON (never an
//   assistant prefill), the server-side refusal fallback (beta server-side-fallback-2026-07-01, fallbacks "default"),
//   `cache_control` on the system prompt, and `stop_reason` read before the content: anything but end_turn (a refusal
//   after the fallback, max_tokens) means no text and the caller's template.
import Anthropic from "@anthropic-ai/sdk";

export const ANTHROPIC_SETTING = "agent_model_anthropic";
/** The owner's budget for the $200 credit that expires on 20 Dec (orchestrator 2026-12-02: about $10 a day, $190 in total). */
export const ANTHROPIC_BUDGET = Object.freeze({ daily_usd: 10, total_usd: 190, until: "2026-12-20T16:59:59.999Z" });
export const ANTHROPIC_EFFORTS = Object.freeze(["low", "medium", "high", "xhigh", "max"]);
export const ANTHROPIC_FALLBACK_BETA = "server-side-fallback-2026-07-01";
/** max_tokens holds the thinking too: never below these, by effort. */
export const ANTHROPIC_MIN_TOKENS = Object.freeze({ low: 4000, medium: 8000, high: 16000, xhigh: 16000, max: 16000 });
export const ANTHROPIC_TIMEOUT_MS = 120_000;
const PRICE_FIELDS = ["in", "out", "cache_write", "cache_read"];
const MODEL_ID = /^[a-z0-9][a-z0-9.\-]{1,79}$/;
const DAY = 86_400_000;

/** Pure: an approver's setting checked: { ok: true, value } or { ok: false, error }. */
export function checkAnthropicSetting(body) {
  const models = body?.models;
  if (!models || typeof models !== "object" || Array.isArray(models)) return { ok: false, error: "models must be an object of { in, out, cache_write, cache_read } per model id (dollars per million tokens)" };
  const ids = Object.keys(models);
  if (ids.length < 1 || ids.length > 8) return { ok: false, error: "models must name 1 to 8 models" };
  const clean = {};
  for (const id of ids) {
    if (!MODEL_ID.test(id)) return { ok: false, error: `not a model id: ${String(id).slice(0, 40)}` };
    const row = {};
    for (const f of PRICE_FIELDS) {
      const v = Number(models[id]?.[f]);
      if (!Number.isFinite(v) || v <= 0 || v > 1000) return { ok: false, error: `${id}.${f} must be a price above 0 and at most 1000` };
      row[f] = v;
    }
    clean[id] = row;
  }
  if (typeof body.model !== "string" || !Object.hasOwn(clean, body.model)) return { ok: false, error: "model must be one of models" };
  return { ok: true, value: { model: body.model, models: clean } };
}

/** The provider's state from the env and the stored setting (the key's value never leaves the caller). */
export function anthropicConfig(env, stored) {
  const has_key = Boolean(String(env?.ANTHROPIC_API_KEY ?? "").trim());
  const c = stored ? checkAnthropicSetting(stored) : { ok: false };
  return { has_key, model: c.ok ? c.value.model : null, models: c.ok ? c.value.models : null, why: !has_key ? "no ANTHROPIC_API_KEY" : c.ok ? null : "no model set in the studio (agent_model_anthropic)" };
}

/** The highest price row of the table (an unknown model is priced here, never at zero). */
export function highestRow(models) {
  const rows = Object.values(models ?? {});
  return Object.fromEntries(PRICE_FIELDS.map((f) => [f, Math.max(0, ...rows.map((r) => Number(r[f]) || 0))]));
}
/** The price row of a model: its own, else the highest. */
export const rowOf = (models, id) => (Object.hasOwn(models ?? {}, id) ? models[id] : highestRow(models));

/** Pure: a call's cost in dollars from its usage, at the higher of the requested and the serving model's rows. */
export function anthropicCost(models, requested, served, usage) {
  const a = rowOf(models, requested), b = rowOf(models, served || requested);
  const p = Object.fromEntries(PRICE_FIELDS.map((f) => [f, Math.max(a[f], b[f])]));
  const n = (v) => Math.max(0, Number(v) || 0);
  const usd = (n(usage?.input_tokens) * p.in + n(usage?.cache_creation_input_tokens) * p.cache_write + n(usage?.cache_read_input_tokens) * p.cache_read + n(usage?.output_tokens) * p.out) / 1e6;
  return Math.round(usd * 1e6) / 1e6;
}

/** Pure: the worst a call can cost (the prompt at about 3 characters a token at the highest input price, max_tokens at the highest output price). */
export function worstCase(models, request, maxTokens) {
  const top = highestRow(models);
  const tokensIn = Math.ceil(JSON.stringify(request ?? "").length / 3);
  return Math.round(((tokensIn * Math.max(top.in, top.cache_write) + maxTokens * top.out) / 1e6) * 1e6) / 1e6;
}

/** Pure: whether the budget allows a call of `worst` dollars: { ok } or { ok: false, skipped, ... }. */
export function budgetAllows({ today, total, worst, now }) {
  if (now > Date.parse(ANTHROPIC_BUDGET.until)) return { ok: false, skipped: "expired", until: ANTHROPIC_BUDGET.until };
  if (today + worst > ANTHROPIC_BUDGET.daily_usd) return { ok: false, skipped: "budget", spent_usd: today, cap_usd: ANTHROPIC_BUDGET.daily_usd, worst_usd: worst };
  if (total + worst > ANTHROPIC_BUDGET.total_usd) return { ok: false, skipped: "budget_total", spent_usd: total, cap_usd: ANTHROPIC_BUDGET.total_usd, worst_usd: worst };
  return { ok: true };
}
/** Whole days left before the credit's end (0 once it has passed). */
export const daysLeft = (now) => Math.max(0, Math.ceil((Date.parse(ANTHROPIC_BUDGET.until) - now) / DAY));

/**
 * Pure: the router's chat messages ([{ role, content }], OpenAI-shaped) as a Messages API request: the leading system
 * messages become the cached system prompt; a later system message stays where it is; never an assistant turn last.
 */
export function toMessages(messages) {
  const list = Array.isArray(messages) ? messages : [];
  let i = 0;
  const system = [];
  while (i < list.length && list[i]?.role === "system") system.push({ type: "text", text: String(list[i++].content ?? "") });
  const rest = list.slice(i).map((m) => ({ role: ["user", "assistant", "system"].includes(m?.role) ? m.role : "user", content: String(m?.content ?? "") }));
  if (!rest.length || rest[0].role !== "user") return { error: "the conversation must start with a user message" };
  if (rest.at(-1).role === "assistant") return { error: "no assistant prefill" };
  if (system.length) system[system.length - 1].cache_control = { type: "ephemeral" };
  return { system, messages: rest };
}

/** The text blocks of an answer, joined (thinking and fallback blocks left out). */
export const textOf = (msg) => (msg?.content ?? []).filter((b) => b?.type === "text").map((b) => b.text).join("").trim();

/**
 * One request to the Messages API. Returns { status, served, usage, text?, stop_reason, error?, retry_after? };
 * never throws. `fetcher` replaces the network in tests.
 */
export async function sendAnthropic(env, { model, system, messages, maxTokens, effort, schema, fetcher, timeoutMs = ANTHROPIC_TIMEOUT_MS }) {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 0, timeout: timeoutMs, ...(fetcher ? { fetch: fetcher } : {}) });
  const output_config = { effort, ...(schema ? { format: { type: "json_schema", schema } } : {}) };
  let msg;
  try {
    msg = await client.beta.messages.create({ model, max_tokens: maxTokens, betas: [ANTHROPIC_FALLBACK_BETA], fallbacks: "default", thinking: { type: "adaptive" }, output_config, ...(system.length ? { system } : {}), messages });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return { status: "http_429", error: "rate", retry_after: e.headers?.get?.("retry-after") ?? null, said: String(e.message ?? "").slice(0, 200) };
    if (e instanceof Anthropic.APIConnectionTimeoutError) return { status: "network_error", error: "timeout" };
    if (e instanceof Anthropic.APIConnectionError) return { status: "network_error", error: "connection" };
    if (e instanceof Anthropic.APIError) return { status: `http_${e.status ?? "error"}`, error: String(e.error?.error?.type ?? e.status ?? "error").slice(0, 60), said: String(e.message ?? "").slice(0, 200) };
    return { status: "error", error: String(e?.name ?? "error").slice(0, 60) };
  }
  const usage = msg?.usage ?? {};
  const base = { served: String(msg?.model ?? model), usage, stop_reason: msg?.stop_reason ?? null };
  // stop_reason before the content: a refusal (after the fallback) or a cut answer is no answer.
  if (msg?.stop_reason !== "end_turn") return { ...base, status: msg?.stop_reason === "refusal" ? "refusal" : `stop_${String(msg?.stop_reason ?? "none").slice(0, 20)}`, error: String(msg?.stop_reason ?? "no stop_reason") };
  const text = textOf(msg);
  return text ? { ...base, status: "ok", text } : { ...base, status: "empty", error: "no text" };
}
