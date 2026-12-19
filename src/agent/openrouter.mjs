// The router's OpenRouter provider (owner 2026-12-19, through the orchestrator: "CTA ikut OpenRouter, lanjutkan PR"):
// OpenRouter's OpenAI-compatible Chat Completions, behind the same router (src/agent/router.mjs) and rule 4's guards.
//
// - The key is the Worker secret OPENROUTER_API_KEY, set by the owner; without it no call is made here and the router
//   stays as it was (posts keep their templates).
// - The model is a small open one, `openai/gpt-oss-120b` (var OPENROUTER_MODEL), at OpenRouter's endpoint (var
//   OPENROUTER_BASE_URL, https only). Neither var is set in wrangler.jsonc: the defaults are the owner's choice.
// - The switch is the var OPENROUTER_MODE, in the "record" style: unset or anything else is "off" (no OpenRouter call
//   at all); "record" lets the model reword and every guard check its answer, but the template is what is posted, and
//   each call's outcome is stored (kept or not, and why; never its text); "live" posts a kept rewrite. A session never
//   flips record to live: the owner does, in a PR, after the kept rate is measured.
// - Only the tasks of OPENROUTER_TASKS go to it. Replies and comments answer other people in public and are never
//   routed to the small model; the voiced reel's narration is not on the list either.
// - Each request: `max_tokens` (reasoning shares it, so never below min_tokens), `reasoning: { effort: "low" }`,
//   `provider: { data_collection: "deny" }` (only providers that do not keep or train on the request) and, with a
//   schema, `response_format` json_schema. A provider may treat the schema as a hint or ignore it, so the schema is in
//   the prompt too and the answer is parsed and checked here either way.
// - The cost is OpenRouter's own `usage.cost` (credits, 1 credit = 1 USD), recorded per call; when an answer carries
//   none, its tokens at the fallback prices below, which are set high on purpose. The cap is daily_usd a WIB day,
//   checked before each call from a worst case.
// - No answer means the caller's template: a 402 (no credit), a 429, a 5xx, a timeout, `finish_reason`
//   content_filter, length (cut off) or error, an answer that is not the JSON asked for, and a 200 that carries an
//   error object (at the top level or on the choice).

export const OPENROUTER_DEFAULTS = Object.freeze({ base: "https://openrouter.ai/api/v1", model: "openai/gpt-oss-120b", daily_usd: 1, min_tokens: 2000, timeout_ms: 45_000,
  price_in: 1, price_out: 3 });
/** The tasks (a purpose's part before ":") that may use OpenRouter. Never reply or comment. */
export const OPENROUTER_TASKS = Object.freeze(["write", "slides", "frames", "reel", "audit_summary"]);
export const OPENROUTER_MODES = Object.freeze(["off", "record", "live"]);
/** How long the router waits after a 402 without a Retry-After (no credit: the owner adds some). */
export const NO_CREDIT_WAIT_MS = 3_600_000;
const MODEL_ID = /^[a-z0-9][a-z0-9._\-/:]{1,99}$/i;

/** A purpose's task: "write:threads" is "write". */
export const taskOf = (purpose) => String(purpose ?? "").split(":")[0];
/** A purpose's channel: "write:threads" is "threads"; none is "". */
export const channelOf = (purpose) => String(purpose ?? "").split(":").slice(1).join(":");

/** The switch: "off" unless the var reads exactly record or live. */
export function openrouterMode(env) {
  const v = String(env?.OPENROUTER_MODE ?? "").trim().toLowerCase();
  return v === "record" || v === "live" ? v : "off";
}

/** The provider's state from the env (the key's value never leaves the caller). */
export function openrouterConfig(env = {}) {
  const base = String(env.OPENROUTER_BASE_URL || OPENROUTER_DEFAULTS.base).trim().replace(/\/+$/, "");
  const model = String(env.OPENROUTER_MODEL || "").trim();
  return {
    base: /^https:\/\/[^\s]+$/.test(base) ? base : OPENROUTER_DEFAULTS.base,
    model: MODEL_ID.test(model) ? model : OPENROUTER_DEFAULTS.model,
    mode: openrouterMode(env),
    has_key: Boolean(String(env.OPENROUTER_API_KEY ?? "").trim()),
    daily_usd: OPENROUTER_DEFAULTS.daily_usd
  };
}

/** Whether a call of this purpose goes to OpenRouter: the switch is not off, the key is set and the task is listed. */
export function openrouterTakes(env, purpose) {
  const cfg = openrouterConfig(env);
  return cfg.mode !== "off" && cfg.has_key && OPENROUTER_TASKS.includes(taskOf(purpose));
}

/** A call's cost from its tokens at the fallback prices (dollars per million tokens), for an answer with no usage.cost. */
export const fallbackCost = (tokensIn, tokensOut) =>
  Math.round(((Math.max(0, tokensIn) * OPENROUTER_DEFAULTS.price_in + Math.max(0, tokensOut) * OPENROUTER_DEFAULTS.price_out) / 1e6) * 1e6) / 1e6;
/** Pure: the worst a call can cost (the prompt at about 3 characters a token, max_tokens of output, at the fallback prices). */
export const worstCost = (messages, maxTokens) => fallbackCost(Math.ceil(JSON.stringify(messages ?? "").length / 3), maxTokens);

/**
 * Pure: why a value does not match a JSON schema, or null when it does. The part of JSON Schema the router's own
 * schemas use: type (object, array, string, boolean, integer, number), properties, required, additionalProperties
 * false, items and enum.
 */
export function schemaFailure(value, schema, path = "$") {
  if (!schema || typeof schema !== "object") return null;
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) return `${path}: not one of the listed values`;
  const t = schema.type;
  if (t === "object") {
    if (!value || typeof value !== "object" || Array.isArray(value)) return `${path}: not an object`;
    const props = schema.properties ?? {};
    for (const k of schema.required ?? []) if (!Object.hasOwn(value, k)) return `${path}.${k}: missing`;
    for (const k of Object.keys(value)) {
      // The model chose this key's name, so it is not repeated: the reason is stored with the call.
      if (!Object.hasOwn(props, k)) { if (schema.additionalProperties === false) return `${path}: a key not in the schema`; continue; }
      const f = schemaFailure(value[k], props[k], `${path}.${k}`);
      if (f) return f;
    }
    return null;
  }
  if (t === "array") {
    if (!Array.isArray(value)) return `${path}: not an array`;
    for (let i = 0; i < value.length; i++) { const f = schemaFailure(value[i], schema.items, `${path}[${i}]`); if (f) return f; }
    return null;
  }
  if (t === "string") return typeof value === "string" ? null : `${path}: not a string`;
  if (t === "boolean") return typeof value === "boolean" ? null : `${path}: not a boolean`;
  if (t === "integer") return Number.isInteger(value) ? null : `${path}: not an integer`;
  if (t === "number") return typeof value === "number" && Number.isFinite(value) ? null : `${path}: not a number`;
  return null;
}

/** Pure: the JSON object in a model's answer (a code fence or words around it are dropped), or undefined. */
export function jsonOf(text) {
  const t = String(text ?? "").trim().replace(/^```(?:json)?\s*\n?|\n?```$/gi, "").trim();
  const tryParse = (s) => { try { return JSON.parse(s); } catch { return undefined; } };
  const whole = tryParse(t);
  if (whole !== undefined) return whole;
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  return a >= 0 && b > a ? tryParse(t.slice(a, b + 1)) : undefined;
}

/** The schema's name in response_format: letters, digits, "_" and "-" only. */
const schemaName = (purpose) => (taskOf(purpose).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 40) || "answer");
/** The answer's text: a string, or the text parts of a content list. */
const textOf = (content) => (typeof content === "string" ? content : Array.isArray(content) ? content.map((p) => (typeof p === "string" ? p : p?.type === "text" ? String(p.text ?? "") : "")).join("") : "").trim();

/** Pure: the request body. With a schema, the schema is in the prompt too: a provider may not enforce response_format. */
export function openrouterBody(cfg, { purpose, messages, maxTokens, schema = null }) {
  const list = (Array.isArray(messages) ? messages : []).map((m) => ({ role: ["system", "user", "assistant"].includes(m?.role) ? m.role : "user", content: String(m?.content ?? "") }));
  const note = schema ? `Answer with one JSON object only, with no other text and no code fence, matching this JSON schema: ${JSON.stringify(schema)}` : null;
  const sys = list.findIndex((m) => m.role === "system");
  const msgs = !note ? list : sys >= 0 ? list.map((m, i) => (i === sys ? { ...m, content: `${m.content} ${note}` } : m)) : [{ role: "system", content: note }, ...list];
  return {
    model: cfg.model, messages: msgs, max_tokens: Math.max(Number(maxTokens) || 0, OPENROUTER_DEFAULTS.min_tokens),
    reasoning: { effort: "low" }, provider: { data_collection: "deny" },
    ...(schema ? { response_format: { type: "json_schema", json_schema: { name: schemaName(purpose), strict: true, schema } } } : {})
  };
}

/**
 * One request to OpenRouter. Returns { status, code?, text?, json?, usage: { tokens_in, tokens_out, cost }, error?,
 * retry_after?, said? }; never throws. `status` is "ok" only for a whole answer (finish_reason stop, text, and the JSON
 * asked for). `code` is the error's number (the HTTP status, or the error object's code on a 200). `usage.cost` is
 * OpenRouter's own figure, or null when the answer carries none.
 */
export async function sendOpenRouter(env, cfg, { purpose, messages, maxTokens, schema = null, fetcher = (...a) => fetch(...a), timeoutMs = OPENROUTER_DEFAULTS.timeout_ms }) {
  const none = { tokens_in: 0, tokens_out: 0, cost: null };
  let res;
  try {
    res = await fetcher(`${cfg.base}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify(openrouterBody(cfg, { purpose, messages, maxTokens, schema })),
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (e) {
    const timeout = e?.name === "TimeoutError" || e?.name === "AbortError";
    return { status: timeout ? "timeout" : "network_error", error: timeout ? "timeout" : "connection", usage: none };
  }
  const body = await res.json().catch(() => null);
  const u = body?.usage ?? {};
  const cost = Number(u.cost);
  const usage = { tokens_in: Math.max(0, Number(u.prompt_tokens) || 0), tokens_out: Math.max(0, Number(u.completion_tokens) || 0), cost: u.cost != null && Number.isFinite(cost) && cost >= 0 ? cost : null };
  const choice = body?.choices?.[0] ?? null;
  // An error object even on a 200: at the top level (no choices), or on the choice next to a partial answer.
  const err = body?.error ?? choice?.error ?? null;
  const said = err ? `${err?.metadata?.error_type ?? ""} ${String(err?.message ?? "")}`.trim().slice(0, 200) : "";
  const retry_after = res.headers?.get?.("retry-after") ?? null;
  if (!res.ok) return { status: `http_${res.status}`, code: res.status, error: String(err?.metadata?.error_type ?? err?.code ?? res.status).slice(0, 60), said, retry_after, usage };
  if (err) {
    const code = Number(err?.code);
    return { status: `error_${Number.isInteger(code) ? code : "body"}`, ...(Number.isInteger(code) ? { code } : {}), error: String(err?.metadata?.error_type ?? err?.code ?? "error").slice(0, 60), said, retry_after, usage };
  }
  if (!choice) return { status: "empty", error: "no choice", usage };
  const finish = String(choice.finish_reason ?? "none");
  // finish_reason before the content: a cut-off, filtered or failed answer is no answer, even with text.
  if (finish !== "stop") return { status: finish === "content_filter" ? "content_filter" : finish === "length" ? "cut_off" : `finish_${finish.slice(0, 20)}`, error: finish.slice(0, 20), usage };
  const text = textOf(choice.message?.content);
  if (!text) return { status: "empty", error: "no text", usage };
  if (!schema) return { status: "ok", text, usage };
  const json = jsonOf(text);
  if (json === undefined) return { status: "bad_json", error: "the model's answer is not JSON", usage };
  const fail = schemaFailure(json, schema);
  if (fail) return { status: "bad_schema", error: `the model's JSON does not match the schema (${fail.slice(0, 80)})`, usage };
  return { status: "ok", text, json, usage };
}
