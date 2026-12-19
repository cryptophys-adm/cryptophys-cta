// The router's OpenRouter provider (owner 2026-12-19: "CTA ikut OpenRouter, lanjutkan PR"; src/agent/openrouter.mjs): its
// switch, its tasks, the request, the cost and the cap, every way an answer falls through to the template, the record
// mode and the kept-rate readout. No network: every answer here is a stub.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { askModel, modelStatus, reportOutcome, openrouterStatus, MODEL_STOPS, AGENT_SECRETS, RATE_KEY } from "../src/agent/router.mjs";
import { openrouterMode, openrouterConfig, openrouterTakes, openrouterBody, sendOpenRouter, schemaFailure, jsonOf, worstCost, fallbackCost, taskOf, channelOf,
  OPENROUTER_DEFAULTS, OPENROUTER_TASKS, OPENROUTER_MODES, NO_CREDIT_WAIT_MS } from "../src/agent/openrouter.mjs";
import { keptRate } from "../src/agent/kept.mjs";
import { runWrite, WRITE_SCHEMA } from "../src/agent/write.mjs";
import { weeklySummary, summaryKey } from "../src/agent/weekly.mjs";
import { recordModelCall, modelSpendSince, modelOutcome, modelOutcomes, addDrafts, getDraft, draftEvents, recordWrite, writeCandidates, recentWrites } from "../src/desk.mjs";

const NOW = Date.parse("2026-12-19T05:30:00Z");
const MSGS = [{ role: "system", content: "You reword a post." }, { role: "user", content: "FACTS: Support 4100." }];
const SCHEMA = WRITE_SCHEMA;

// Command's CTA row as the platform answers it; a paid call needs on, the global paid stop clear, and paid_capped.
function command(state = "on", mode = "paid_capped", paid_off = false, global = { paid_off }) {
  return { syscall: async (agent, capability) => (capability === "model_router.status" ? { outcome: "succeeded", result: { schema: "model_router.status.v1", system: "cta", state: { state, mode }, global } } : { outcome: "succeeded", result: {} }) };
}
const ENV = (k = {}) => ({ OPENROUTER_API_KEY: "or-test", OPENROUTER_MODE: "record", AGENTS: command(), ...k });
function sqlite() {
  const db = new DatabaseSync(":memory:");
  return { exec(q, ...b) { const s = db.prepare(q); const out = /^\s*SELECT|\bRETURNING\b/i.test(q) ? s.all(...b) : (s.run(...b), []); return { toArray: () => out.map((r) => ({ ...r })) }; } };
}
/** The router's store over a real desk table, with the settings in memory. */
function store(settings = {}) {
  const sql = sqlite(), saved = { ...settings };
  return {
    sql, saved,
    setting: async (k) => (k in saved ? { value: saved[k] } : null),
    saveSetting: async (i) => { saved[i.key] = i.value; },
    record: async (c) => recordModelCall(sql, c, { now: NOW }),
    spendSince: async (s, p) => modelSpendSince(sql, s, p ?? null),
    outcome: async (id, v) => modelOutcome(sql, id, v),
    recent: async () => []
  };
}
const calls = (st) => st.sql.exec("SELECT purpose, provider, model, status, tokens_in, tokens_out, cost_usd, mode, outcome, outcome_reason, detail FROM model_calls ORDER BY id").toArray();
const answer = (content, over = {}) => ({ id: "gen-1", model: "openai/gpt-oss-120b", choices: [{ finish_reason: "stop", native_finish_reason: "stop", message: { role: "assistant", content } }],
  usage: { prompt_tokens: 420, completion_tokens: 180, total_tokens: 600, cost: 0.000123, completion_tokens_details: { reasoning_tokens: 60 } }, ...over });
const stubFetch = (body, status = 200, headers = {}) => {
  const seen = [];
  const f = async (url, init) => { seen.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body) }); return Response.json(typeof body === "function" ? body(seen.length) : body, { status, headers }); };
  f.seen = seen;
  return f;
};
const noCall = async () => { throw new Error("no call expected"); };
const GOOD = JSON.stringify({ body: "Support sits at 4100.", skip: false });

test("OR1 the switch, the defaults and the tasks: off unless record or live; gpt-oss-120b at OpenRouter; $1 a day; never reply or comment", () => {
  assert.deepEqual(OPENROUTER_MODES, ["off", "record", "live"]);
  for (const v of [undefined, "", "on", "true", "LIVE ", " Record"]) assert.equal(openrouterMode({ OPENROUTER_MODE: v }), v === "LIVE " ? "live" : v === " Record" ? "record" : "off", String(v));
  assert.deepEqual(OPENROUTER_TASKS, ["write", "slides", "frames", "reel", "audit_summary"]);
  assert.ok(!OPENROUTER_TASKS.includes("reply") && !OPENROUTER_TASKS.includes("comment") && !OPENROUTER_TASKS.includes("narration"));
  assert.ok(AGENT_SECRETS.includes("OPENROUTER_API_KEY"));
  assert.deepEqual(openrouterConfig({}), { base: "https://openrouter.ai/api/v1", model: "openai/gpt-oss-120b", mode: "off", has_key: false, daily_usd: 1 });
  assert.deepEqual(openrouterConfig({ OPENROUTER_BASE_URL: "https://gateway.example/v1/", OPENROUTER_MODEL: "google/gemma-test:free", OPENROUTER_MODE: "live", OPENROUTER_API_KEY: " k " }),
    { base: "https://gateway.example/v1", model: "google/gemma-test:free", mode: "live", has_key: true, daily_usd: 1 });
  assert.equal(openrouterConfig({ OPENROUTER_BASE_URL: "http://plain.example/v1" }).base, OPENROUTER_DEFAULTS.base, "https only");
  assert.equal(openrouterConfig({ OPENROUTER_MODEL: "not a model id" }).model, OPENROUTER_DEFAULTS.model);
  assert.deepEqual([taskOf("write:threads"), channelOf("write:threads"), taskOf("audit_summary:threads"), channelOf("x")], ["write", "threads", "audit_summary", ""]);
  // It takes a call only with the switch not off, the key set and the task on the list.
  for (const p of ["write:threads", "slides:instagram", "frames:instagram", "reel:youtube", "audit_summary:threads"]) assert.equal(openrouterTakes(ENV(), p), true, p);
  for (const p of ["reply:threads", "comment:threads", "narration:instagram", "", undefined]) assert.equal(openrouterTakes(ENV({ OPENROUTER_MODE: "live" }), p), false, String(p));
  assert.equal(openrouterTakes(ENV({ OPENROUTER_MODE: undefined }), "write:threads"), false, "the code's default is off");
  assert.equal(openrouterTakes(ENV({ OPENROUTER_API_KEY: "" }), "write:threads"), false, "no key, no call");
});

test("OR2 the request: max_tokens, reasoning low, data collection denied, the JSON schema in response_format and in the prompt; the key only in the header", async () => {
  const cfg = openrouterConfig(ENV());
  const body = openrouterBody(cfg, { purpose: "write:threads", messages: MSGS, maxTokens: 1200, schema: SCHEMA });
  assert.equal(body.model, "openai/gpt-oss-120b");
  assert.equal(body.max_tokens, 2000, "reasoning shares max_tokens: never below min_tokens");
  assert.equal(openrouterBody(cfg, { purpose: "reel:youtube", messages: MSGS, maxTokens: 3000 }).max_tokens, 3000);
  assert.deepEqual(body.reasoning, { effort: "low" });
  assert.deepEqual(body.provider, { data_collection: "deny" });
  assert.deepEqual(body.response_format, { type: "json_schema", json_schema: { name: "write", strict: true, schema: SCHEMA } });
  assert.match(body.messages[0].content, /^You reword a post\. Answer with one JSON object only, .* matching this JSON schema: \{"type":"object"/, "a provider may not enforce response_format: the schema is in the prompt too");
  assert.deepEqual(body.messages[1], MSGS[1], "the facts go unchanged");
  const plain = openrouterBody(cfg, { purpose: "audit_summary:threads", messages: MSGS, maxTokens: 2000 });
  assert.equal("response_format" in plain, false);
  assert.deepEqual(plain.messages, MSGS);
  assert.equal(openrouterBody(cfg, { purpose: "write:threads", messages: [MSGS[1]], maxTokens: 1, schema: SCHEMA }).messages[0].role, "system", "no system prompt: the schema note is one");
  const f = stubFetch(answer(GOOD));
  const r = await sendOpenRouter(ENV(), cfg, { purpose: "write:threads", messages: MSGS, maxTokens: 1200, schema: SCHEMA, fetcher: f });
  assert.equal(f.seen[0].url, "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(f.seen[0].headers.get("authorization"), "Bearer or-test");
  assert.ok(!JSON.stringify(f.seen[0].body).includes("or-test"), "the key is never in the body");
  assert.deepEqual([r.status, r.json, r.usage], ["ok", { body: "Support sits at 4100.", skip: false }, { tokens_in: 420, tokens_out: 180, cost: 0.000123 }]);
  const over = stubFetch(answer(GOOD));
  await askModel(ENV({ OPENROUTER_BASE_URL: "https://gateway.example/v1", OPENROUTER_MODEL: "google/gemma-test" }), store(), { purpose: "write:threads", messages: MSGS, schema: SCHEMA, now: NOW, fetcher: over });
  assert.deepEqual([over.seen[0].url, over.seen[0].body.model], ["https://gateway.example/v1/chat/completions", "google/gemma-test"], "both vars override the defaults");
});

test("OR3 the answer's own check: the JSON is parsed and matched against the schema here, whatever the provider enforced", () => {
  assert.deepEqual(jsonOf("```json\n{\"body\":\"x\",\"skip\":false}\n```"), { body: "x", skip: false });
  assert.deepEqual(jsonOf("Here it is: {\"body\":\"x\",\"skip\":false} Done."), { body: "x", skip: false });
  assert.equal(jsonOf("no json here"), undefined);
  assert.equal(jsonOf("{\"body\": "), undefined);
  assert.equal(schemaFailure({ body: "x", skip: false }, SCHEMA), null);
  assert.match(schemaFailure({ body: "x" }, SCHEMA), /skip: missing/);
  assert.match(schemaFailure({ body: 1, skip: false }, SCHEMA), /body: not a string/);
  assert.match(schemaFailure({ body: "x", skip: "no" }, SCHEMA), /skip: not a boolean/);
  assert.equal(schemaFailure({ body: "x", skip: false, "Target 3427.31": 1 }, SCHEMA), "$: a key not in the schema", "a key the model named is never repeated");
  assert.match(schemaFailure([], SCHEMA), /not an object/);
  const slides = { type: "object", properties: { slides: { type: "array", items: { type: "object", properties: { n: { type: "integer" }, title: { type: "string" }, body: { type: "array", items: { type: "string" } } }, required: ["n", "title", "body"], additionalProperties: false } } }, required: ["slides"], additionalProperties: false };
  assert.equal(schemaFailure({ slides: [{ n: 1, title: "t", body: ["a", "b"] }] }, slides), null);
  assert.match(schemaFailure({ slides: [{ n: 1.5, title: "t", body: [] }] }, slides), /slides\[0\]\.n: not an integer/);
  assert.match(schemaFailure({ slides: [{ n: 1, title: "t", body: ["a", 2] }] }, slides), /body\[1\]: not a string/);
  assert.match(schemaFailure({ slides: "none" }, slides), /slides: not an array/);
});

test("OR4 one call in record: OpenRouter's own usage.cost recorded, the mode on the row, `record: true` on the answer, a log without text; live has no record flag", async () => {
  const st = store();
  const lines = [];
  const log = console.log; console.log = (...a) => lines.push(a.join(" "));
  let m, live;
  try {
    m = await askModel(ENV(), st, { purpose: "write:threads", messages: MSGS, maxTokens: 1200, schema: SCHEMA, now: NOW, fetcher: stubFetch(answer(GOOD)) });
    live = await askModel(ENV({ OPENROUTER_MODE: "live" }), st, { purpose: "write:threads", messages: MSGS, schema: SCHEMA, now: NOW, fetcher: stubFetch(answer(GOOD)) });
  } finally { console.log = log; }
  assert.deepEqual(m, { ok: true, text: GOOD, json: { body: "Support sits at 4100.", skip: false }, usage: { tokens_in: 420, tokens_out: 180 }, cost_usd: 0.000123, model: "openai/gpt-oss-120b", provider: "openrouter", call: 1, record: true });
  assert.deepEqual([live.ok, live.record, live.call], [true, undefined, 2], "live: the caller posts a kept rewrite");
  assert.deepEqual(calls(st).map((c) => [c.purpose, c.provider, c.model, c.status, c.tokens_in, c.tokens_out, c.cost_usd, c.mode]),
    [["write:threads", "openrouter", "openai/gpt-oss-120b", "ok", 420, 180, 0.000123, "record"], ["write:threads", "openrouter", "openai/gpt-oss-120b", "ok", 420, 180, 0.000123, "live"]]);
  const line = lines.find((l) => l.startsWith("cta_model_call"));
  assert.deepEqual(JSON.parse(line.slice(line.indexOf("{"))), { purpose: "write:threads", provider: "openrouter", mode: "record", status: "ok", ms: JSON.parse(line.slice(line.indexOf("{"))).ms, tokens_in: 420, tokens_out: 180, cost_usd: 0.000123 });
  assert.ok(!lines.join("\n").includes("4100") && !JSON.stringify(calls(st)).includes("4100"), "never the prompt or the answer, in the log or the table");
  // An answer with no usage.cost is priced from its tokens at the fallback prices, never at zero.
  const st2 = store();
  const noCost = await askModel(ENV(), st2, { purpose: "write:threads", messages: MSGS, schema: SCHEMA, now: NOW, fetcher: stubFetch(answer(GOOD, { usage: { prompt_tokens: 1000, completion_tokens: 1000 } })) });
  assert.equal(noCost.cost_usd, fallbackCost(1000, 1000));
  assert.equal(fallbackCost(1000, 1000), 0.004);
  assert.ok(worstCost(MSGS, 2000) > 0.006 && worstCost(MSGS, 2000) < 0.01);
});

test("OR5 no answer, so the template: 402, 429, 5xx, a timeout, content_filter, a cut-off, finish_reason error, invalid JSON, a schema mismatch, and a 200 with an error object", async () => {
  const ask = (fetcher, st = store(), env = ENV()) => askModel(env, st, { purpose: "write:threads", messages: MSGS, schema: SCHEMA, now: NOW, fetcher });
  const errBody = (code, type) => ({ error: { code, message: "said", metadata: { error_type: type } } });
  // 402: no credit. The router waits an hour between tries (the owner adds credit); the model stays on.
  const paid = store();
  assert.deepEqual(await ask(stubFetch(errBody(402, "payment_required"), 402), paid), { ok: false, skipped: "paid", until: new Date(NOW + NO_CREDIT_WAIT_MS).toISOString() });
  assert.deepEqual(paid.saved[RATE_KEY], { until: new Date(NOW + NO_CREDIT_WAIT_MS).toISOString(), reason: "no_credit" });
  assert.deepEqual(await ask(noCall, paid), { ok: false, skipped: "paid", until: new Date(NOW + NO_CREDIT_WAIT_MS).toISOString() }, "no call while it waits");
  assert.equal("agent_model" in paid.saved, false, "the studio's switch is not touched");
  // 429: its Retry-After.
  const rate = store();
  assert.deepEqual(await ask(stubFetch(errBody(429, "rate_limit_exceeded"), 429, { "retry-after": "60" }), rate), { ok: false, skipped: "rate", until: new Date(NOW + 60_000).toISOString() });
  assert.deepEqual(await ask(noCall, rate), { ok: false, skipped: "rate", until: new Date(NOW + 60_000).toISOString() });
  assert.ok(MODEL_STOPS.includes("paid") && MODEL_STOPS.includes("rate"), "both end a run quietly: the drafts keep their templates");
  // 5xx: an error, no wait.
  for (const s of [500, 502, 503]) {
    const st = store();
    const r = await ask(stubFetch(errBody(s, "provider_unavailable"), s), st);
    assert.deepEqual([r.ok, r.status, r.skipped], [false, `http_${s}`, undefined]);
    assert.equal(RATE_KEY in st.saved, false);
    assert.equal(calls(st)[0].status, `http_${s}`);
  }
  // A timeout and a broken connection.
  const timeout = await ask(async () => { throw Object.assign(new Error("timed out"), { name: "TimeoutError" }); });
  assert.deepEqual([timeout.ok, timeout.status], [false, "timeout"]);
  assert.equal((await ask(async () => { throw new TypeError("fetch failed"); })).status, "network_error");
  // finish_reason before the content: filtered, cut off or failed is no answer, even with text.
  const finish = (reason) => answer(GOOD, { choices: [{ finish_reason: reason, message: { content: GOOD } }] });
  assert.equal((await ask(stubFetch(finish("content_filter")))).status, "content_filter");
  assert.equal((await ask(stubFetch(finish("length")))).status, "cut_off");
  assert.equal((await ask(stubFetch(finish("error")))).status, "finish_error");
  assert.equal((await ask(stubFetch(finish("tool_calls")))).status, "finish_tool_calls");
  assert.equal((await ask(stubFetch(answer("")))).status, "empty");
  // Not the JSON asked for.
  assert.equal((await ask(stubFetch(answer("Support sits at 4100.")))).status, "bad_json");
  assert.equal((await ask(stubFetch(answer(JSON.stringify({ body: "Support sits at 4100." }))))).status, "bad_schema");
  // A 200 that carries an error object: at the top level, or on the choice next to a partial answer.
  const top = await ask(stubFetch({ id: "gen-1", error: { code: 502, message: "upstream", metadata: { error_type: "provider_unavailable" } } }));
  assert.deepEqual([top.ok, top.status], [false, "error_502"]);
  const onChoice = await ask(stubFetch({ choices: [{ finish_reason: "error", message: { content: "Support sits" }, error: { code: 502, message: "cut", metadata: { error_type: "provider_unavailable" } } }], usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0.00001 } }));
  assert.deepEqual([onChoice.ok, onChoice.status], [false, "error_502"]);
  // The same codes inside a 200: a 429 waits, a 402 is no credit.
  assert.equal((await ask(stubFetch({ error: { code: 429, message: "slow down" } }))).skipped, "rate");
  assert.equal((await ask(stubFetch({ error: { code: 402, message: "no credit" } }))).skipped, "paid");
  // A failed answer that was billed still counts against the cap.
  const billed = store();
  await ask(stubFetch(finish("length")), billed);
  assert.deepEqual([calls(billed)[0].status, calls(billed)[0].cost_usd], ["cut_off", 0.000123]);
});

test("OR6 the stops before any call: the studio's switch, the $1 day, the per-minute guard, Command's CTA row (off, the paid stop, free_only)", async () => {
  const ask = (st, env = ENV()) => askModel(env, st, { purpose: "write:threads", messages: MSGS, schema: SCHEMA, now: NOW, fetcher: noCall });
  assert.deepEqual(await ask(store({ agent_model: { enabled: false, reason: "stopped" } })), { ok: false, skipped: "off", reason: "stopped" });
  // The cap: $1 a WIB day over OpenRouter's own calls, checked from a worst case before the call.
  const day = store(); recordModelCall(day.sql, { purpose: "write:threads", provider: "openrouter", model: "m", status: "ok", cost_usd: 0.995 }, { now: NOW - 5 * 60_000 });
  const capped = await ask(day);
  assert.deepEqual([capped.skipped, capped.cap_usd, capped.spent_usd], ["budget", 1, 0.995]);
  const other = store(); recordModelCall(other.sql, { purpose: "x", provider: "anthropic", model: "m", status: "ok", cost_usd: 50 }, { now: NOW - 5 * 60_000 });
  assert.equal((await askModel(ENV(), other, { purpose: "write:threads", messages: MSGS, schema: SCHEMA, now: NOW, fetcher: stubFetch(answer(GOOD)) })).ok, true, "another provider's spend is not OpenRouter's");
  const yesterday = store(); recordModelCall(yesterday.sql, { purpose: "write:threads", provider: "openrouter", model: "m", status: "ok", cost_usd: 0.999 }, { now: NOW - 26 * 3_600_000 });
  assert.equal((await askModel(ENV(), yesterday, { purpose: "write:threads", messages: MSGS, schema: SCHEMA, now: NOW, fetcher: stubFetch(answer(GOOD)) })).ok, true, "the cap is per WIB day");
  const minute = store(); for (let i = 0; i < 20; i++) recordModelCall(minute.sql, { purpose: "write:threads", provider: "openrouter", model: "m", status: "ok", cost_usd: 0 }, { now: NOW - 10_000 });
  assert.equal((await ask(minute)).skipped, "rpm");
  // A paid call: Command's switch exactly as for Claude.
  assert.deepEqual(await ask(store(), ENV({ AGENTS: command("off") })), { ok: false, skipped: "command_off", reason: "command_off" });
  assert.equal((await ask(store(), ENV({ AGENTS: undefined }))).skipped, "command_off", "not connected to Command: off");
  assert.deepEqual(await ask(store(), ENV({ AGENTS: command("on", "paid_capped", true) })), { ok: false, skipped: "paid_stop", reason: "paid_stop" });
  assert.equal((await ask(store(), ENV({ AGENTS: command("on", "paid_capped", false, null) }))).skipped, "paid_stop", "no global row: fail closed");
  assert.equal((await ask(store(), ENV({ AGENTS: command("on", "free_only") }))).skipped, "mode_free_only");
  for (const s of ["off", "budget", "rpm", "command_off", "paid_stop", "mode_free_only"]) assert.ok(MODEL_STOPS.includes(s), s);
});

test("OR7 the routing: OpenRouter first for its tasks; replies, comments and the narration never reach it; off or no key leaves the router as it was", async () => {
  const or = (seen) => async (url, init) => { seen.push(String(url)); if (!String(url).startsWith("https://openrouter.ai/")) throw new Error(`unexpected ${url}`); return Response.json(answer(GOOD)); };
  // With both keys, a listed task goes to OpenRouter.
  const seen = [];
  const both = ENV({ REFLECTION_API_KEY: "rk-test" });
  assert.equal((await askModel(both, store(), { purpose: "write:threads", messages: MSGS, schema: SCHEMA, now: NOW, fetcher: or(seen) })).provider, "openrouter");
  assert.equal(seen.length, 1);
  // A reply, a comment and the narration are never sent to the small model: they take the earlier path (here Beam, which
  // Command's paid_capped row does not allow), so they stay on their templates.
  for (const purpose of ["reply:threads", "comment:threads", "narration:instagram"]) {
    for (const mode of ["record", "live"]) {
      const r = await askModel(ENV({ OPENROUTER_MODE: mode, REFLECTION_API_KEY: "rk-test" }), store(), { purpose, messages: MSGS, now: NOW, fetcher: noCall });
      assert.deepEqual([r.ok, r.skipped], [false, "command_off"], `${purpose} in ${mode}`);
    }
    assert.deepEqual(await askModel(ENV(), store(), { purpose, messages: MSGS, now: NOW, fetcher: noCall }), { ok: false, skipped: "no_key" }, `${purpose}: no other key, no model`);
  }
  // The switch off (the code's default) or no key: no OpenRouter call at all.
  assert.deepEqual(await askModel(ENV({ OPENROUTER_MODE: undefined }), store(), { purpose: "write:threads", messages: MSGS, now: NOW, fetcher: noCall }), { ok: false, skipped: "no_key" });
  assert.deepEqual(await askModel(ENV({ OPENROUTER_MODE: "off" }), store(), { purpose: "write:threads", messages: MSGS, now: NOW, fetcher: noCall }), { ok: false, skipped: "no_key" });
  assert.deepEqual(await askModel(ENV({ OPENROUTER_API_KEY: undefined }), store(), { purpose: "write:threads", messages: MSGS, now: NOW, fetcher: noCall }), { ok: false, skipped: "no_key" });
});

test("OR8 the outcome of a call: stored once on its row, kept or failed with the guards' reason, never a text; a store that cannot keep it never stops the post", async () => {
  const st = store();
  const m = await askModel(ENV(), st, { purpose: "write:threads", messages: MSGS, schema: SCHEMA, now: NOW, fetcher: stubFetch(answer(GOOD)) });
  assert.equal(await reportOutcome(st, m, { kept: false, reason: "number_added,role_binding" }), true);
  assert.equal(await reportOutcome(st, m, { kept: true }), true);
  assert.deepEqual(calls(st).map((c) => [c.outcome, c.outcome_reason]), [["failed", "number_added,role_binding"]], "set once");
  assert.equal(await reportOutcome(st, { ok: true }, { kept: true }), false, "an answer with no row");
  assert.equal(await reportOutcome({ outcome: () => { throw new Error("down"); } }, m, { kept: true }), false);
  assert.equal(await reportOutcome({}, m, { kept: true }), false);
  assert.equal(modelOutcome(st.sql, 0, { kept: true }), false);
  // A row made before these columns existed gets them (the desk's migration), and reads as unjudged.
  const old = sqlite();
  old.exec("CREATE TABLE model_calls (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, purpose TEXT NOT NULL, model TEXT NOT NULL, status TEXT NOT NULL, tokens_in INTEGER NOT NULL DEFAULT 0, tokens_out INTEGER NOT NULL DEFAULT 0, cost_usd REAL NOT NULL DEFAULT 0, retention TEXT, detail TEXT)");
  old.exec("INSERT INTO model_calls (at, purpose, model, status) VALUES (?, ?, ?, ?)", new Date(NOW - 1000).toISOString(), "write:threads", "old", "ok");
  const id = recordModelCall(old, { purpose: "write:threads", provider: "openrouter", model: "m", status: "ok", mode: "record", cost_usd: 0.0001 }, { now: NOW });
  assert.equal(id, 2);
  modelOutcome(old, id, { kept: true });
  assert.deepEqual(modelOutcomes(old, { sinceIso: new Date(NOW - 60_000).toISOString() }).map((r) => [r.provider, r.mode, r.outcome, r.calls]).sort(), [["beam", null, null, 1], ["openrouter", "record", "kept", 1]]);
  assert.deepEqual(modelOutcomes(old, { sinceIso: new Date(NOW - 60_000).toISOString(), provider: "openrouter" }).length, 1);
});

test("OR9 the kept-rate readout: per task and channel, the calls, the kept share, the top fail reasons and the dollars; counts only", () => {
  const rows = [
    { purpose: "write:threads", provider: "openrouter", mode: "record", status: "ok", outcome: "kept", reason: null, calls: 6, tokens_in: 6000, tokens_out: 3000, cost_usd: 0.0006 },
    { purpose: "write:threads", provider: "openrouter", mode: "record", status: "ok", outcome: "failed", reason: "number_added,role_binding", calls: 2, tokens_in: 2000, tokens_out: 1000, cost_usd: 0.0002 },
    { purpose: "write:threads", provider: "openrouter", mode: "record", status: "ok", outcome: "failed", reason: "role_binding", calls: 1, tokens_in: 1000, tokens_out: 500, cost_usd: 0.0001 },
    { purpose: "write:threads", provider: "openrouter", mode: "record", status: "bad_json", outcome: null, reason: null, calls: 1, tokens_in: 1000, tokens_out: 400, cost_usd: 0.0001 },
    { purpose: "slides:instagram", provider: "openrouter", mode: "record", status: "ok", outcome: null, reason: null, calls: 1, tokens_in: 900, tokens_out: 500, cost_usd: 0.0001 },
    { purpose: "write:telegram", provider: "anthropic", mode: null, status: "ok", outcome: null, reason: null, calls: 3, tokens_in: 3000, tokens_out: 1500, cost_usd: 0.05 }
  ];
  const r = keptRate(rows);
  assert.deepEqual(r.rows[0], { task: "write", channel: "threads", provider: "openrouter", mode: "record", calls: 10, answered: 9, kept: 6, failed: 3, unjudged: 0, usd: 0.001, tokens_in: 10000, tokens_out: 4900,
    kept_pct: 60, kept_pct_of_answered: 66.7, reasons: [{ reason: "role_binding", calls: 3 }, { reason: "number_added", calls: 2 }, { reason: "model:bad_json", calls: 1 }] });
  assert.deepEqual(r.rows.map((x) => [x.task, x.channel, x.provider, x.mode, x.calls]), [["write", "threads", "openrouter", "record", 10], ["write", "telegram", "anthropic", "live", 3], ["slides", "instagram", "openrouter", "record", 1]]);
  assert.deepEqual([r.rows[2].unjudged, r.rows[2].kept_pct], [1, 0]);
  assert.deepEqual([r.total.calls, r.total.kept, r.total.kept_pct, r.total.usd], [14, 6, 42.9, 0.0511]);
  assert.deepEqual(keptRate([]), { rows: [], total: { task: "all", channel: "all", provider: "all", mode: "all", calls: 0, answered: 0, kept: 0, failed: 0, unjudged: 0, usd: 0, tokens_in: 0, tokens_out: 0, kept_pct: null, kept_pct_of_answered: null, reasons: [] } });
  assert.equal(keptRate(rows, { top: 1 }).rows[0].reasons.length, 1);
});

test("OR10 cta-write in record: the model's body is checked and its verdict stored, the template stays as it is, and the draft is tried once; live writes it", async () => {
  const TEMPLATE = "Education · Pattern breakout · XAUUSD H1\nRounding Top · direction down\n\nBreakout line 3570.54\nThe pattern fails if an H1 candle closes back above 3689.87.\nPrice when read: 3555.10 · 12:09 AM UTC\n\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.";
  const OK = "Rounding Top, direction down.\n\nThe breakout line is at 3570.54.\nIt fails if an H1 candle closes back above 3689.87.\nPrice when read: 3555.10 at 12:09 AM UTC.";
  const st = store();
  addDrafts(st.sql, [
    { id: "pattern:a:threads", channel: "threads", kind: "pattern", text: TEMPLATE, status: "pending" },
    { id: "pattern:b:threads", channel: "threads", kind: "pattern", text: TEMPLATE.replace("Rounding Top", "Double Top"), status: "pending" }
  ], { now: NOW });
  const bodies = [OK, `${OK.replace("Rounding Top", "Double Top")} Target 3427.31.`];
  const fetcher = stubFetch(() => answer(JSON.stringify({ body: bodies.shift(), skip: false })));
  const deps = (env) => ({
    candidates: async () => writeCandidates(st.sql, { channel: "threads", kinds: ["pattern"], sinceIso: new Date(NOW - 3_600_000).toISOString() }),
    ask: (messages) => askModel(env, st, { purpose: "write:threads", messages, maxTokens: 1200, schema: WRITE_SCHEMA, now: NOW, fetcher }),
    check: () => ({ pass: true }),
    record: async ({ draft, ...x }) => recordWrite(st.sql, x, { now: NOW }),
    outcome: (m, v) => reportOutcome(st, m, v)
  });
  const r = await runWrite("threads", deps(ENV()));
  assert.deepEqual([r.written, r.kept, r.recorded, r.would_keep], [0, 0, 2, 1]);
  assert.equal(getDraft(st.sql, "pattern:a:threads").text, TEMPLATE, "the template is what is posted");
  assert.equal(getDraft(st.sql, "pattern:b:threads").text, TEMPLATE.replace("Rounding Top", "Double Top"));
  const ev = (id) => draftEvents(st.sql, id).filter((x) => x.action !== "drafted").map((x) => [x.action, x.detail]);
  assert.deepEqual(ev("pattern:a:threads"), [["write_recorded", "would_keep"]]);
  assert.equal(ev("pattern:b:threads")[0][0], "write_recorded");
  assert.match(ev("pattern:b:threads")[0][1], /number_added/);
  assert.deepEqual(calls(st).map((c) => [c.mode, c.outcome, /number_added/.test(c.outcome_reason ?? "")]), [["record", "kept", false], ["record", "failed", true]]);
  const dump = JSON.stringify([calls(st), draftEvents(st.sql, "pattern:a:threads"), draftEvents(st.sql, "pattern:b:threads")]);
  assert.ok(!dump.includes("The breakout line is at") && !dump.includes("Target 3427.31"), "never the model's text, in the call log or the draft's history");
  assert.deepEqual(recentWrites(st.sql, { limit: 5 }).map((x) => x.action), ["write_recorded", "write_recorded"]);
  // Tried once: a second run asks nothing.
  const again = await runWrite("threads", { ...deps(ENV()), ask: noCall });
  assert.deepEqual([again.written, again.kept, again.recorded], [0, 0, undefined]);
  assert.equal(fetcher.seen.length, 2);
  // Live: a kept rewrite replaces the template.
  addDrafts(st.sql, [{ id: "pattern:c:threads", channel: "threads", kind: "pattern", text: TEMPLATE, status: "pending" }], { now: NOW });
  bodies.push(OK);
  const live = await runWrite("threads", deps(ENV({ OPENROUTER_MODE: "live" })));
  assert.deepEqual([live.written, live.kept, live.recorded], [1, 0, undefined]);
  assert.ok(getDraft(st.sql, "pattern:c:threads").text.includes("The breakout line is at 3570.54."));
  assert.deepEqual(calls(st).at(-1).mode, "live");
  assert.equal(calls(st).at(-1).outcome, "kept");
});

test("OR11 the weekly summary in record: asked once, its verdict stored, no text kept; the studio's view of OpenRouter", async () => {
  const posts = [1, 2, 3].map((i) => ({ id: `p${i}`, channel: "threads", kind: i === 1 ? "warroom" : "key_levels", published_at: new Date(NOW - (8 + i) * 86_400_000).toISOString(), metrics: { views: 100 * i, replies: i, reposts: 0, likes: i } }));
  const st = store();
  const f = stubFetch(answer("War Room posts did best last week."));
  const r = await weeklySummary(ENV(), st, posts, { channel: "threads", now: NOW, fetcher: f });
  assert.equal(r.status, "recorded");
  assert.equal(f.seen[0].body.response_format, undefined, "plain text: no schema");
  assert.deepEqual(Object.keys(st.saved[summaryKey("threads")]).sort(), ["recorded", "text", "week", "would_keep"]);
  assert.equal(st.saved[summaryKey("threads")].text, null, "no model text is kept in record");
  assert.equal((await weeklySummary(ENV(), st, posts, { channel: "threads", now: NOW, fetcher: noCall })).status, "done_already");
  assert.deepEqual(calls(st).map((c) => [c.purpose, c.mode, c.outcome !== null]), [["audit_summary:threads", "record", true]]);
});

test("OR12 the studio's view: the switch, the key, today's spend against the cap, and what blocks the next call", async () => {
  const st = store();
  assert.deepEqual((await openrouterStatus({}, st, NOW)).gate, { ready: false, blocked: "mode_off" });
  assert.deepEqual((await openrouterStatus({ OPENROUTER_MODE: "record" }, st, NOW)).gate, { ready: false, blocked: "no_key" });
  assert.deepEqual((await openrouterStatus(ENV(), st, NOW)).gate, { ready: false, blocked: "command_not_read" });
  await askModel(ENV(), st, { purpose: "write:threads", messages: MSGS, schema: SCHEMA, now: NOW, fetcher: stubFetch(answer(GOOD)) });
  const s = await openrouterStatus(ENV(), st, NOW);
  assert.deepEqual(s, { mode: "record", has_key: true, model: "openai/gpt-oss-120b", host: "openrouter.ai", tasks: ["write", "slides", "frames", "reel", "audit_summary"], gate: { ready: true, blocked: null }, waiting_until: null,
    today_usd: 0.000123, today_calls: 1, daily_cap_usd: 1, left_today_usd: 1 });
  assert.ok(!JSON.stringify(s).includes("or-test"), "never the key");
  assert.deepEqual((await modelStatus(ENV(), st, { now: NOW })).openrouter, s);
  st.saved[RATE_KEY] = { until: new Date(NOW + 60_000).toISOString(), reason: "no_credit" };
  assert.deepEqual([(await openrouterStatus(ENV(), st, NOW)).gate.blocked, (await openrouterStatus(ENV(), st, NOW)).waiting_until], ["paid", new Date(NOW + 60_000).toISOString()]);
  delete st.saved[RATE_KEY];
  st.saved.agent_model = { enabled: false };
  assert.equal((await openrouterStatus(ENV(), st, NOW)).gate.blocked, "off");
});
