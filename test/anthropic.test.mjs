// Claude through the router (owner 2026-12-02: "semua content production dialihkan ke claude API router ... $200 akan
// expired 20 Dec"): src/agent/anthropic.mjs and the router's Claude path. A stub fetch only: CI never calls the API and
// never needs the key. The model ids here are placeholders; the real one is stored in the studio, never in the repo.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { askModel, modelStatus, MODEL_STOPS, AGENT_SECRETS } from "../src/agent/router.mjs";
import { checkAnthropicSetting, anthropicCost, worstCase, budgetAllows, toMessages, daysLeft, highestRow, ANTHROPIC_BUDGET, ANTHROPIC_SETTING, ANTHROPIC_FALLBACK_BETA } from "../src/agent/anthropic.mjs";
import { recordModelCall, modelSpendSince } from "../src/desk.mjs";

const MODEL = "test-model-a", OTHER = "test-model-b";
const PRICES = { [MODEL]: { in: 4, out: 20, cache_write: 5, cache_read: 0.4 }, [OTHER]: { in: 5, out: 25, cache_write: 6.25, cache_read: 0.5 } };
const SETTING = { model: MODEL, models: PRICES };
const NOW = Date.parse("2026-12-03T05:30:00Z");
const ENV = (k = {}) => ({ ANTHROPIC_API_KEY: "sk-test", AGENTS: command(), ...k });
const MSGS = [{ role: "system", content: "You write for Cryptophys." }, { role: "user", content: "Write one line." }];

// The platform's model_router.status as it answers (2026-12-02): global.paid_off is a boolean; Claude needs paid_capped.
function command(state = "on", mode = "paid_capped", paid_off = false, global = { paid_off }) {
  return { syscall: async (agent, capability) => (capability === "model_router.status" ? { outcome: "succeeded", result: { schema: "model_router.status.v1", system: "cta", state: { state, mode }, global } } : { outcome: "succeeded", result: {} }) };
}
function sqlite() {
  const db = new DatabaseSync(":memory:");
  return { exec(q, ...b) { const s = db.prepare(q); const out = /^\s*SELECT|\bRETURNING\b/i.test(q) ? s.all(...b) : (s.run(...b), []); return { toArray: () => out.map((r) => ({ ...r })) }; } };
}
/** The router's store over a real desk table, with the settings in memory. */
function store(settings = { [ANTHROPIC_SETTING]: SETTING }) {
  const sql = sqlite(), saved = { ...settings };
  return {
    sql, saved,
    setting: async (k) => (k in saved ? { value: saved[k] } : null),
    saveSetting: async (i) => { saved[i.key] = i.value; },
    record: async (c) => recordModelCall(sql, c, { now: NOW }),
    spendSince: async (s, p) => modelSpendSince(sql, s, p ?? null),
    recent: async () => []
  };
}
const answer = (over = {}) => ({ id: "msg_1", type: "message", role: "assistant", model: MODEL, content: [{ type: "thinking", thinking: "", signature: "s" }, { type: "text", text: "{\"line\":\"Gold waited for the data.\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1000, output_tokens: 500, cache_read_input_tokens: 2000, cache_creation_input_tokens: 0 }, ...over });
const stubFetch = (body, status = 200, headers = {}) => {
  const seen = [];
  const f = async (url, init) => { seen.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body) }); return Response.json(body, { status, headers }); };
  f.seen = seen;
  return f;
};
const noCall = async () => { throw new Error("no call expected"); };

test("the key's name, the stops, the budget: $10 a WIB day, $190 in all, nothing after 2026-12-20 23:59 WIB", () => {
  assert.ok(AGENT_SECRETS.includes("ANTHROPIC_API_KEY"));
  for (const s of ["no_model", "budget", "budget_total", "expired", "paid_stop", "mode_free_only"]) assert.ok(MODEL_STOPS.includes(s), s);
  assert.deepEqual(ANTHROPIC_BUDGET, { daily_usd: 10, total_usd: 190, until: "2026-12-20T16:59:59.999Z" });
  assert.equal(new Date(Date.parse(ANTHROPIC_BUDGET.until) + 7 * 3_600_000).toISOString().slice(0, 16), "2026-12-20T23:59");
  assert.equal(daysLeft(Date.parse("2026-12-20T10:00:00Z")), 1);
  assert.equal(daysLeft(Date.parse("2026-12-21T00:00:00Z")), 0);
});

test("the approver's setting: an allow-list with each model's four prices, the model one of them; anything else refused", () => {
  assert.deepEqual(checkAnthropicSetting(SETTING), { ok: true, value: SETTING });
  for (const bad of [null, {}, { model: MODEL, models: {} }, { model: "nope", models: PRICES }, { model: MODEL, models: { [MODEL]: { in: 4, out: 20, cache_write: 5 } } },
    { model: MODEL, models: { [MODEL]: { ...PRICES[MODEL], out: 0 } } }, { model: "BAD ID", models: { "BAD ID": PRICES[MODEL] } }]) assert.equal(checkAnthropicSetting(bad).ok, false, JSON.stringify(bad));
});

test("the cost: usage with cache writes and reads at the serving model's row, never below the requested one; an unknown model at the highest row", () => {
  const u = { input_tokens: 1_000_000, output_tokens: 1_000_000, cache_creation_input_tokens: 1_000_000, cache_read_input_tokens: 1_000_000 };
  assert.equal(anthropicCost(PRICES, MODEL, MODEL, u), 4 + 20 + 5 + 0.4);
  assert.equal(anthropicCost(PRICES, MODEL, OTHER, u), 5 + 25 + 6.25 + 0.5, "a fallback served by a dearer model");
  assert.equal(anthropicCost(PRICES, OTHER, MODEL, u), 5 + 25 + 6.25 + 0.5, "never below the requested model");
  assert.equal(anthropicCost(PRICES, MODEL, "unknown-model", u), 5 + 25 + 6.25 + 0.5, "unknown: the highest row, never zero");
  assert.deepEqual(highestRow(PRICES), PRICES[OTHER]);
  assert.ok(worstCase(PRICES, toMessages(MSGS), 8000) >= 8000 * 25 / 1e6, "max_tokens at the highest output price");
});

test("the budget refuses a call that would cross either cap, before it is sent; and after the credit's end", () => {
  assert.equal(budgetAllows({ today: 9.9, total: 0, worst: 0.2, now: NOW }).skipped, "budget");
  assert.equal(budgetAllows({ today: 0, total: 189.9, worst: 0.2, now: NOW }).skipped, "budget_total");
  assert.equal(budgetAllows({ today: 0, total: 0, worst: 0.2, now: Date.parse("2026-12-20T17:00:00Z") }).skipped, "expired");
  assert.equal(budgetAllows({ today: 9.7, total: 189.7, worst: 0.2, now: NOW }).ok, true);
});

test("the messages: the leading system prompt cached, no assistant turn last (no prefill), a user turn first", () => {
  const r = toMessages(MSGS);
  assert.deepEqual(r.system, [{ type: "text", text: "You write for Cryptophys.", cache_control: { type: "ephemeral" } }]);
  assert.deepEqual(r.messages, [{ role: "user", content: "Write one line." }]);
  assert.ok(toMessages([...MSGS, { role: "assistant", content: "{" }]).error, "no prefill");
  assert.ok(toMessages([{ role: "system", content: "x" }]).error);
});

test("no key: the router stays on Beam (no Anthropic call); the key but no model, or a model outside the list: templates, no call", async () => {
  // Without ANTHROPIC_API_KEY the Beam path runs: no REFLECTION key either, so no_key and no network.
  assert.equal((await askModel({ AGENTS: command() }, store(), { purpose: "t", messages: MSGS, fetcher: noCall, now: NOW })).skipped, "no_key");
  assert.equal((await askModel(ENV(), store({}), { purpose: "t", messages: MSGS, fetcher: noCall, now: NOW })).skipped, "no_model");
  assert.equal((await askModel(ENV(), store({ [ANTHROPIC_SETTING]: { model: "not-listed", models: PRICES } }), { purpose: "t", messages: MSGS, fetcher: noCall, now: NOW })).skipped, "no_model");
});

test("the stops before any call: the studio's switch, Command's CTA row off or unread, the global paid stop, the daily and total caps, the credit's end", async () => {
  const off = store(); off.saved.agent_model = { enabled: false, reason: "x" };
  assert.equal((await askModel(ENV(), off, { purpose: "t", messages: MSGS, fetcher: noCall, now: NOW })).skipped, "off");
  assert.equal((await askModel(ENV({ AGENTS: command("off") }), store(), { purpose: "t", messages: MSGS, fetcher: noCall, now: NOW })).skipped, "command_off");
  assert.equal((await askModel(ENV({ AGENTS: undefined }), store(), { purpose: "t", messages: MSGS, fetcher: noCall, now: NOW })).skipped, "command_off", "fail closed");
  // The global paid stop stops Claude too (the owner's kill switch for paid spend), with no call.
  assert.equal((await askModel(ENV({ AGENTS: command("on", "paid_capped", true) }), store(), { purpose: "t", messages: MSGS, fetcher: noCall, now: NOW })).skipped, "paid_stop");
  assert.equal((await askModel(ENV({ AGENTS: command("on", "paid_capped", 1) }), store(), { purpose: "t", messages: MSGS, fetcher: noCall, now: NOW })).skipped, "paid_stop", "D1's 1 too");
  // free_only allows free models only (orchestrator 2026-12-02): Claude, a paid call, is blocked, even with the row on.
  const fo = await askModel(ENV({ AGENTS: command("on", "free_only", false) }), store(), { purpose: "t", messages: MSGS, fetcher: noCall, now: NOW });
  assert.deepEqual([fo.skipped, fo.reason], ["mode_free_only", "Command's CTA row is free_only, not paid_capped"]);
  // The platform's boolean false is clear (the bug of 2026-12-02: it read as command_off), and so is D1's 0.
  for (const po of [false, 0]) assert.equal((await askModel(ENV({ AGENTS: command("on", "paid_capped", po) }), store(), { purpose: "t", messages: MSGS, fetcher: stubFetch(answer()), now: NOW })).ok, true, String(po));
  // It fails closed: no global row, or a paid_off that is not exactly 0, is a stop too.
  for (const [global, why] of [[null, "no global row"], [{ paid_off: null }, "paid_off null"], [{}, "paid_off missing"], [{ paid_off: "0" }, "paid_off a string"]]) {
    const r = await askModel(ENV({ AGENTS: command("on", "paid_capped", false, global) }), store(), { purpose: "t", messages: MSGS, fetcher: noCall, now: NOW });
    assert.deepEqual([r.skipped, r.reason], ["paid_stop", "no_global_row"], why);
  }
  // paid_capped with the paid stop clear: Claude runs.
  const f = stubFetch(answer());
  assert.equal((await askModel(ENV({ AGENTS: command("on", "paid_capped", false) }), store(), { purpose: "t", messages: MSGS, fetcher: f, now: NOW })).ok, true);
  const day = store(); recordModelCall(day.sql, { purpose: "x", provider: "anthropic", model: MODEL, status: "ok", cost_usd: 9.95 }, { now: NOW - 60_000 * 5 });
  assert.equal((await askModel(ENV(), day, { purpose: "t", messages: MSGS, fetcher: noCall, now: NOW })).skipped, "budget");
  const all = store(); recordModelCall(all.sql, { purpose: "x", provider: "anthropic", model: MODEL, status: "ok", cost_usd: 189.95 }, { now: NOW - 3 * 86_400_000 });
  assert.equal((await askModel(ENV(), all, { purpose: "t", messages: MSGS, fetcher: noCall, now: NOW })).skipped, "budget_total");
  // Beam's rows never count against Claude's budget.
  const beam = store(); recordModelCall(beam.sql, { purpose: "x", model: "beam", status: "ok", cost_usd: 500 }, { now: NOW - 60_000 * 5 });
  assert.equal((await askModel(ENV(), beam, { purpose: "t", messages: MSGS, fetcher: stubFetch(answer()), now: NOW })).ok, true);
  assert.equal((await askModel(ENV(), store(), { purpose: "t", messages: MSGS, fetcher: noCall, now: Date.parse("2026-12-20T17:00:00Z") })).skipped, "expired");
});

test("one call: adaptive thinking, effort, the JSON schema, the refusal fallback (beta, default), the cached system prompt; its cost and cache reads logged, never its text", async () => {
  const f = stubFetch(answer());
  const st = store();
  const logs = [];
  const log = console.log;
  console.log = (...a) => logs.push(a.join(" "));
  let r;
  try { r = await askModel(ENV(), st, { purpose: "write:threads", messages: MSGS, maxTokens: 1200, schema: { type: "object", properties: { line: { type: "string" } }, required: ["line"], additionalProperties: false }, fetcher: f, now: NOW }); } finally { console.log = log; }
  assert.equal(r.ok, true);
  assert.deepEqual(r.json, { line: "Gold waited for the data." });
  const { url, headers, body } = f.seen[0];
  assert.equal(new URL(url).origin + new URL(url).pathname, "https://api.anthropic.com/v1/messages");
  assert.match(headers.get("anthropic-beta"), new RegExp(ANTHROPIC_FALLBACK_BETA));
  assert.equal(body.model, MODEL);
  assert.equal(body.fallbacks, "default");
  assert.deepEqual(body.thinking, { type: "adaptive" });
  assert.equal(body.output_config.effort, "medium");
  assert.equal(body.output_config.format.type, "json_schema");
  assert.ok(body.max_tokens >= 8000, "room for the thinking");
  assert.equal(body.system[0].cache_control.type, "ephemeral");
  assert.equal(body.messages.at(-1).role, "user");
  assert.ok(!("temperature" in body));
  // The cost: 1000 in at $4, 2000 cache reads at $0.40, 500 out at $20.
  assert.equal(r.cost_usd, (1000 * 4 + 2000 * 0.4 + 500 * 20) / 1e6);
  const row = st.sql.exec("SELECT provider, model, status, tokens_in, tokens_out, cost_usd, detail FROM model_calls").toArray()[0];
  assert.deepEqual([row.provider, row.model, row.status, row.tokens_in, row.tokens_out], ["anthropic", MODEL, "ok", 3000, 500]);
  assert.match(row.detail, /cache_read 2000/);
  const line = logs.find((l) => l.startsWith("cta_model_call"));
  assert.match(line, /"cache_read":2000/);
  assert.ok(!line.includes("Gold waited") && !line.includes("Write one line"), "never the text");
  assert.equal((await askModel(ENV(), store(), { purpose: "t", messages: MSGS, effort: "high", fetcher: f, now: NOW }), f.seen[1].body.output_config.effort), "high");
});

test("stop_reason before the content: a refusal (after the fallback) or max_tokens is no answer, even with text; a fallback's model is billed at its row", async () => {
  for (const stop of ["refusal", "max_tokens"]) {
    const st = store();
    const r = await askModel(ENV(), st, { purpose: "t", messages: MSGS, fetcher: stubFetch(answer({ stop_reason: stop })), now: NOW });
    assert.equal(r.ok, false, stop);
    assert.equal(r.text, undefined);
    assert.equal(st.sql.exec("SELECT status FROM model_calls").toArray()[0].status, stop === "refusal" ? "refusal" : "stop_max_tokens");
  }
  const st = store();
  const r = await askModel(ENV(), st, { purpose: "t", messages: MSGS, fetcher: stubFetch(answer({ model: OTHER, content: [{ type: "fallback", from: { model: MODEL }, to: { model: OTHER } }, { type: "text", text: "Fine." }] })), now: NOW });
  assert.deepEqual([r.ok, r.text, r.model], [true, "Fine.", OTHER]);
  assert.equal(r.cost_usd, (1000 * 5 + 2000 * 0.5 + 500 * 25) / 1e6);
  assert.equal((await askModel(ENV(), store(), { purpose: "t", messages: MSGS, schema: { type: "object" }, fetcher: stubFetch(answer({ content: [{ type: "text", text: "not json" }] })), now: NOW })).ok, false);
});

test("a 429 waits (the model stays on); a billing error turns the model off here; a network failure is only an error", async () => {
  const st = store();
  const r = await askModel(ENV(), st, { purpose: "t", messages: MSGS, fetcher: stubFetch({ type: "error", error: { type: "rate_limit_error", message: "slow down" } }, 429, { "retry-after": "30" }), now: NOW });
  assert.equal(r.skipped, "rate");
  assert.equal(st.saved.agent_model_rate.until, new Date(NOW + 30_000).toISOString());
  assert.equal((await askModel(ENV(), st, { purpose: "t", messages: MSGS, fetcher: noCall, now: NOW + 1000 })).skipped, "rate");
  const b = store();
  const p = await askModel(ENV(), b, { purpose: "t", messages: MSGS, fetcher: stubFetch({ type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } }, 400), now: NOW });
  assert.equal(p.skipped, "paid");
  assert.equal(b.saved.agent_model.enabled, false);
  const n = await askModel(ENV(), store(), { purpose: "t", messages: MSGS, fetcher: async () => { throw new TypeError("fetch failed"); }, now: NOW });
  assert.equal(n.ok, false);
  assert.ok(!n.skipped);
});

test("the studio's view: the key, the model, the spend left today and in all, the days left", async () => {
  const st = store();
  recordModelCall(st.sql, { purpose: "x", provider: "anthropic", model: MODEL, status: "ok", cost_usd: 2.5 }, { now: NOW - 3_600_000 });
  recordModelCall(st.sql, { purpose: "x", provider: "anthropic", model: MODEL, status: "ok", cost_usd: 10 }, { now: NOW - 3 * 86_400_000 });
  const a = (await modelStatus(ENV(), st, { now: NOW })).anthropic;
  assert.deepEqual([a.has_key, a.model, a.models, a.left_today_usd, a.left_total_usd, a.days_left, a.expired], [true, MODEL, [MODEL, OTHER], 7.5, 177.5, 18, false]);
  const none = (await modelStatus({}, store({}), { now: NOW })).anthropic;
  assert.deepEqual([none.has_key, none.model], [false, null]);
});

test("Beam keeps its own effort: a caller's effort is Claude's only (askBeam's default when undefined is passed)", async () => {
  const bodies = [];
  const f = async (url, init) => { bodies.push(JSON.parse(init.body)); return Response.json({ choices: [{ message: { content: "ok" } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }, { headers: { "reflection-data-retention": "none" } }); };
  const st = store({});
  const r = await askModel({ REFLECTION_API_KEY: "rk", AGENTS: command("on", "free_only") }, st, { purpose: "t", messages: MSGS, effort: "medium", schema: { type: "object" }, fetcher: f, now: NOW });
  assert.equal(r.ok, true);
  assert.equal(bodies[0].reasoning_effort, "low");
  assert.ok(!("output_config" in bodies[0]));
});

test("the studio's Claude gate: Command's CTA row as last read and the verdict in askAnthropic's order (orchestrator 2026-12-02, after a silent command_off)", async () => {
  const { KERNEL_KEY, anthropicStatus } = await import("../src/agent/router.mjs");
  const at = new Date(NOW).toISOString();
  const read = (v) => ({ at, ...v });
  const verdict = async (env, settings) => (await anthropicStatus(env, store(settings), NOW)).gate;
  assert.deepEqual(await verdict({}, {}), { ready: false, blocked: "no_key" });
  assert.deepEqual(await verdict(ENV(), {}), { ready: false, blocked: "no_model" });
  assert.deepEqual(await verdict(ENV(), { [ANTHROPIC_SETTING]: SETTING }), { ready: false, blocked: "command_not_read" });
  assert.deepEqual(await verdict(ENV(), { [ANTHROPIC_SETTING]: SETTING, [KERNEL_KEY]: read({ on: false, state: "off", mode: "free_only", paid_off: false, clear: true, reason: "command_off" }) }), { ready: false, blocked: "command_off" });
  assert.deepEqual(await verdict(ENV(), { [ANTHROPIC_SETTING]: SETTING, [KERNEL_KEY]: read({ on: false, state: "on", mode: "free_only", paid_off: true, clear: false, reason: "paid_stop" }) }), { ready: false, blocked: "paid_stop" });
  assert.deepEqual(await verdict(ENV(), { [ANTHROPIC_SETTING]: SETTING, [KERNEL_KEY]: read({ on: false, state: "on", mode: "free_only", paid_off: false, clear: false, reason: "no_global_row" }) }), { ready: false, blocked: "no_global_row" });
  assert.deepEqual(await verdict(ENV(), { [ANTHROPIC_SETTING]: SETTING, agent_model: { enabled: false }, [KERNEL_KEY]: read({ state: "on", mode: "paid_capped", clear: true }) }), { ready: false, blocked: "off" });
  // free_only blocks Claude (a paid call); paid_capped with the stop clear is ready, its cap shown.
  assert.deepEqual(await verdict(ENV(), { [ANTHROPIC_SETTING]: SETTING, [KERNEL_KEY]: read({ on: true, state: "on", mode: "free_only", paid_off: false, clear: true }) }), { ready: false, blocked: "mode_free_only" });
  const ok = await anthropicStatus(ENV(), store({ [ANTHROPIC_SETTING]: SETTING, [KERNEL_KEY]: read({ on: false, state: "on", mode: "paid_capped", paid_cap_usd: 10, paid_off: false, clear: true, reason: "mode_not_free_only" }) }), NOW);
  assert.deepEqual([ok.gate, ok.command.state, ok.command.mode, ok.command.clear, ok.command.paid_cap_usd], [{ ready: true, blocked: null }, "on", "paid_capped", true, 10]);
});
