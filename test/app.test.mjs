// The CTA app's HTTP face: the public page's API, the studio behind Access (the JWT checked here, fail closed),
// a person's decision, the dry run, publishing held while CONTENT_PUBLISH is off; the X and Telegram publishers;
// the organ's DNA within the platform's external ceiling.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fresh, freshValue } from "./fresh.mjs";
import { DatabaseSync } from "node:sqlite";
import { handle, accountOf, accountFor, publishDraft, SECRETS, STUDIO_SECRETS, roleOf, channelsOf, renderImages, collectInsights, runSchedule, cardPathOf, agentReplies, aboutLedeLive, agentWrite, PUBLIC_MEDIA, draftAnalysis, agentTrends, agentComments, rewordCards, reelWords, desk, reelCheck, REEL_CHECK_KEY, voiceFor, queueReelCheck, reelCheckQueued, REEL_CHECK_REQUEST_KEY, REEL_CHECK_STALE_MS } from "../src/app.mjs";
import { PATTERN_SEEN_KEY } from "../src/analysis-drafts.mjs";
import { ABOUT_LEDE } from "../src/agent/write.mjs";
import { resetKeyCacheForTests } from "../src/access.mjs";
import { CONNECT_SECRETS } from "../src/oauth.mjs";
import { AGENT_SECRETS, KERNEL_AGENT, KERNEL_CAPABILITIES } from "../src/agent/router.mjs";
import { recheck, expireStale, expireDraft, addDrafts, listDrafts, getDraft, draftEvents, decideDraft, recordPublish, requeueFailed, deskCounts, channelStatusCounts, storedToken, storeToken, draftIdsWithPrefix, kindCountsSince, publishedPosts, draftsNeedingImage, attachImage, attachSlides, framesPublished, mediaOf, noteDraft, publishedSince, saveMetrics, storedSettings, saveChannelSettings, channelCountsSince, searchDrafts, editDraft, duplicateDraft, calendarMonth, listMedia, nextApproved, approvedCounts, claimSlot, slotOutcome, recentSlots, addLink, getLink, countClick, listLinks, listHashtagSets, saveHashtagSet, studioSetting, saveStudioSetting, kindMixSince, addAbTest, listAbTests, measuredPosts, copiedSince, putOAuthState, takeOAuthState, saveConnection, connectionsOf, removeConnection, saveCreds, credsOf, credsStatus, recordModelCall, modelOutcome, modelOutcomes, modelSpendSince, recentModelCalls, replySeen, answeredInThread, repliesSentSince, recordReply, recentReplies, forgetReplies, commentedPost, commentsSentSince, authorCommentedSince, recordComment, recentComments, autoCandidates, writeCandidates, recordWrite, recentWrites, claimPublish, failStuckPublishing, STUCK_NOTE, putReelCheck, endReelCheck, draftsWithPrefixSince, ARCHIVE_LAST_CHANNELS, postKey, onePatternPost } from "../src/desk.mjs";
import { editCheck } from "../src/compose.mjs";
import { publishX, publishTelegram, publishTo } from "../src/publishers.mjs";
import { CHANNELS, CHANNEL_SPECS } from "../src/channels.mjs";

const TEAM = "cryptophys.cloudflareaccess.com";
const AUD = "a".repeat(64);
const b64url = (bytes) => Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const enc = (obj) => b64url(new TextEncoder().encode(JSON.stringify(obj)));
const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid: "k1" };
const certsFetch = async () => new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
const NOW = Math.floor(Date.now() / 1000); // seconds
async function jwt(claims) {
  const head = enc({ alg: "RS256", kid: "k1" }), body = enc({ iss: `https://${TEAM}`, aud: [AUD], exp: NOW + 600, ...claims });
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(new Uint8Array(sig))}`;
}

function sqlite() {
  const db = new DatabaseSync(":memory:");
  return { exec(q, ...b) { const s = db.prepare(q); const out = /^\s*SELECT|\bRETURNING\b/i.test(q) ? s.all(...b) : (s.run(...b), []); return { toArray: () => out.map((r) => ({ ...r })) }; } };
}
/** The ContentDesk Durable Object's RPC surface over node:sqlite. */
function deskStub() {
  const sql = sqlite();
  const api = {
    add: async (d, now, actor) => addDrafts(sql, d, { now, ...(actor ? { actor } : {}) }), list: async (i) => listDrafts(sql, i ?? {}),
    get: async (id) => { const d = getDraft(sql, id); return d ? { ...d, events: draftEvents(sql, id) } : null; },
    decide: async (i, now) => decideDraft(sql, i, { now }), published: async (i, now) => recordPublish(sql, i, { now }), expire: async (i, now) => expireDraft(sql, i, { now }), claimPublish: async (i, now) => claimPublish(sql, i, { now }), requeue: async (i, now) => requeueFailed(sql, i, { now }),
    counts: async () => deskCounts(sql), channelCountsByStatus: async () => channelStatusCounts(sql), token: async (c) => storedToken(sql, c), saveToken: async (c, t, now) => { storeToken(sql, c, t, { now }); return true; },
    idsWithPrefix: async (p) => draftIdsWithPrefix(sql, p), draftsSince: async (p, s) => draftsWithPrefixSince(sql, p, s), kindCounts: async (k, s) => kindCountsSince(sql, k, s), archive: async (n) => publishedPosts(sql, { limit: n }),
    putReelCheck: async (i, now) => putReelCheck(sql, i, { now }), endReelCheck: async (i, now) => endReelCheck(sql, i, { now }),
    needingImage: async (n, retry) => draftsNeedingImage(sql, { limit: n, retry }), attachImage: async (i, now) => attachImage(sql, i, { now }), attachSlides: async (i, now) => attachSlides(sql, i, { now }), framesPublished: async (i, now) => framesPublished(sql, i, { now }), commentedPost: async (id) => commentedPost(sql, id), commentsSentSince: async (x) => commentsSentSince(sql, x), authorCommentedSince: async (a, x) => authorCommentedSince(sql, a, x), recordComment: async (r) => recordComment(sql, r), recentComments: async (n) => recentComments(sql, { limit: n }),
    media: async (id) => mediaOf(sql, id), note: async (i, now) => noteDraft(sql, i, { now }),
    publishedSince: async (s, n) => publishedSince(sql, s, { limit: n }), saveMetrics: async (i, now) => saveMetrics(sql, i, { now }),
    settings: async () => storedSettings(sql), saveSettings: async (i, now) => saveChannelSettings(sql, i, { now }), channelCounts: async (s) => channelCountsSince(sql, s),
    library: async (i) => searchDrafts(sql, i ?? {}), calendar: async (m) => calendarMonth(sql, m), mediaList: async (i) => listMedia(sql, i ?? {}),
    edit: async (i, now) => editDraft(sql, { ...i, check: (x) => editCheck(x, i.checkOptions ?? {}) }, { now }),
    duplicate: async (i, now) => duplicateDraft(sql, { ...i, check: (x) => editCheck(x, i.checkOptions ?? {}) }, { now }),
    nextApproved: async (c, now) => nextApproved(sql, c, { now: now ?? Date.now() }), expireStale: async (now) => expireStale(sql, { now: now ?? Date.now() }), approvedCounts: async () => approvedCounts(sql), claimSlot: async (i, now) => claimSlot(sql, i, { now }),
    slotOutcome: async (i) => { slotOutcome(sql, i); return true; }, recentSlots: async (n) => recentSlots(sql, { limit: n }),
    addLink: async (i, now) => addLink(sql, i, { now }), link: async (s) => getLink(sql, s), click: async (i, now) => { countClick(sql, i, { now }); return true; },
    links: async () => listLinks(sql), hashtagSets: async () => listHashtagSets(sql), saveHashtagSet: async (i, now) => saveHashtagSet(sql, i, { now }),
    autoCandidates: async (i) => autoCandidates(sql, i),
    writeCandidates: async (i) => writeCandidates(sql, i), recordWrite: async (i, now) => recordWrite(sql, i, { now }), recentWrites: async (n) => recentWrites(sql, { limit: n }),
    replySeen: async (id) => replySeen(sql, id), answeredInThread: async (p, a) => answeredInThread(sql, p, a), repliesSentSince: async (s) => repliesSentSince(sql, s), recordReply: async (r) => recordReply(sql, r), recentReplies: async (n) => recentReplies(sql, { limit: n }), forgetReplies: async (b) => forgetReplies(sql, b),
    recordModelCall: async (i, now) => recordModelCall(sql, i, { now }), modelOutcome: async (id, v) => modelOutcome(sql, id, v ?? {}), modelOutcomes: async (i) => modelOutcomes(sql, i ?? {}), modelSpendSince: async (s, p) => modelSpendSince(sql, s, p ?? null), recentModelCalls: async (n) => recentModelCalls(sql, { limit: n }),
    studioSetting: async (k) => studioSetting(sql, k), saveStudioSetting: async (i, now) => saveStudioSetting(sql, i, { now }), kindMix: async (f, t) => kindMixSince(sql, f, t),
    addAbTest: async (i, now) => { addAbTest(sql, i, { now }); return true; }, abTests: async () => listAbTests(sql), measuredPosts: async () => measuredPosts(sql), copiedSince: async (s) => copiedSince(sql, s),
    putOAuthState: async (i, now) => putOAuthState(sql, i, { now }), takeOAuthState: async (i, now) => takeOAuthState(sql, i, { now }),
    saveConnection: async (i, now) => saveConnection(sql, i, { now }), connections: async () => connectionsOf(sql), removeConnection: async (i, now) => removeConnection(sql, i, { now }),
    saveCreds: async (i, now) => saveCreds(sql, i, { now }), creds: async (i) => credsOf(sql, i), credsStatus: async () => credsStatus(sql)
  };
  return { sql, api, ns: { idFromName: () => "desk", get: () => api } };
}
// The static files: /about is the real page (the about_lede_ok gate reads it); any other path names itself.
const ASSETS = { fetch: async (req) => new URL(req.url).pathname === "/about" ? new Response(readFileSync("public/about.html", "utf8"), { status: 200, headers: { "content-type": "text/html" } })
  : new Response(`asset ${new URL(req.url).pathname}`, { status: 200, headers: { "content-type": "text/html" } }) };
// Two decisions inside the window the recap covers (between 48 and 24 hours before the run).
const ago = (h) => new Date(Math.floor((Date.now() - h * 3_600_000) / 900_000) * 900_000).toISOString();
const RECAPS = [
  { bar_close: ago(30), session: "london", stance: "SELL", bias: "BEARISH", outcome: "hit", patterns: [] },
  { bar_close: ago(31), session: "london", stance: "WAIT", bias: "BEARISH", outcome: "hit", patterns: [] }
];
function env(extra = {}) {
  const d = deskStub();
  return { d, env: { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, CONTENT_DESK: d.ns, ASSETS, PROJECTION: { recaps: async () => ({ recaps: RECAPS }), analysis: async () => ({ at: "2026-11-17T22:09:00.000Z", price: 3887.6, zones: [], patterns: [], structure: {} }) }, ...extra } };
}
/** xauusd's PublicProjection.patterns() (xauusd #654) as a reading would give it: each chart's close at the reading's time. */
function patternsFrom(r) {
  const t = Date.parse(r?.at);
  return { version: "cryptophys.public-patterns.v1", at_close_ms: t, closed: { M15: t, H1: t, H4: t, D1: t }, patterns: r?.patterns, ...(r?.price != null ? { price: r.price, price_at: r.at } : {}) };
}
const opts = { fetchImpl: certsFetch, now: NOW };
const req = (path, { token, method = "GET", body, origin = "https://cta.cryptophys.work" } = {}) => new Request(`https://cta.cryptophys.work${path}`, {
  method, body: body == null ? undefined : JSON.stringify(body),
  headers: { ...(token ? { "cf-access-jwt-assertion": token } : {}), ...(origin ? { origin } : {}), ...(body != null ? { "content-type": "application/json" } : {}) }
});

test("the public face: health, the brand's profile and links, the empty archive, the page; no studio data", async () => {
  resetKeyCacheForTests();
  const { env: e } = env();
  assert.deepEqual(await (await handle(req("/health"), e, opts)).json(), { ok: true, service: "cryptophys-cta", publish: "off", publish_channels: [], version: { id: null, tag: null, timestamp: null } });
  const p = await (await handle(req("/api/public/profile"), e, opts)).json();
  assert.equal(p.brand.id, "xauusd-ai-cta");
  assert.match(p.brand.disclaimer, /not an invitation to buy or sell and not financial advice/);
  assert.deepEqual(p.links, [{ channel: "threads", label: "Threads", url: "https://www.threads.net/@cryptophys.adm" }], "the account the token posts as (owner 2026-11-20)");
  assert.deepEqual(await (await handle(req("/api/public/archive"), e, opts)).json(), { posts: [] });
  const page = await handle(req("/"), e, opts);
  assert.equal(await page.text(), "asset /index.html");
  assert.match(page.headers.get("content-security-policy"), /script-src 'self'/);
});

test("the studio: 403 without a valid Access JWT, the page and API with one; a service token reads but never decides", async () => {
  resetKeyCacheForTests();
  const { env: e } = env();
  for (const p of ["/studio", "/studio/", "/api/studio/drafts", "/api/studio/status"]) assert.equal((await handle(req(p), e, opts)).status, 403, p);
  // A person opening the studio page without a sign-in gets the sign-in page (still 403, no-store); the API keeps JSON.
  const page = await handle(req("/studio"), e, opts);
  assert.equal(await page.text(), "asset /signin");
  assert.equal(page.headers.get("cache-control"), "no-store");
  assert.match(page.headers.get("content-security-policy"), /script-src 'self'/);
  assert.equal((await (await handle(req("/api/studio/drafts"), e, opts)).json()).error, "access_denied");
  assert.equal((await handle(req("/studio/studio.js"), e, opts)).status, 403, "a studio asset is never served without a sign-in");
  assert.equal((await handle(req("/api/studio/drafts", { token: "a.b.c" }), e, opts)).status, 403);
  const person = await jwt({ email: "Owner@Example.com" });
  assert.equal(await (await handle(req("/studio", { token: person }), e, opts)).text(), "asset /studio/");
  // The studio's script is served as itself, never as the page (2026-11-16: it came back as HTML and nothing ran).
  assert.equal(await (await handle(req("/studio/studio.js", { token: person }), e, opts)).text(), "asset /studio/studio.js");
  assert.equal(await (await handle(req("/studio/", { token: person }), e, opts)).text(), "asset /studio/");
  assert.deepEqual(await (await handle(req("/api/studio/whoami", { token: person }), e, opts)).json(), { subject: "owner@example.com", type: "user", role: "approver", can_decide: true, can_write: true, roles_set: false });
  const st = await (await handle(req("/api/studio/status", { token: person }), e, opts)).json();
  assert.equal(st.publish, "off");
  assert.deepEqual(Object.keys(st.channels), CHANNELS);
  assert.ok(Object.values(st.channels).every((c) => c.configured === false), "no account secret yet");
  const svc = await jwt({ common_name: "ci.access" });
  assert.equal((await handle(req("/api/studio/drafts", { token: svc }), e, opts)).status, 200);
  assert.equal((await handle(req("/api/studio/decide", { token: svc, method: "POST", body: { id: "x", decision: "approve" } }), e, opts)).status, 403);
});

test("drafting and deciding: drafts from the projection, an approval held while publishing is off, a rejection needs a reason", async () => {
  resetKeyCacheForTests();
  const { env: e, d } = env({ CONTENT_CHANNELS: "threads,x" });
  const person = await jwt({ email: "owner@example.com" });
  const made = await (await handle(req("/api/studio/draft-now", { token: person, method: "POST", body: {} }), e, opts)).json();
  assert.ok(made.recap.added.length >= 1, JSON.stringify(made));
  assert.deepEqual(made.cards, { status: "no_browser" }, "Draft now makes the cards too (here: no browser bound)");
  const list = await (await handle(req("/api/studio/drafts?status=pending", { token: person }), e, opts)).json();
  assert.ok(list.drafts.length >= 1);
  const id = list.drafts[0].id;
  const post = (body, extra = {}) => handle(req("/api/studio/decide", { token: person, method: "POST", body, ...extra }), e, opts);
  assert.equal((await post({ id, decision: "reject" })).status, 400, "a rejection needs a reason");
  assert.equal((await post({ id, decision: "publish" })).status, 400);
  assert.equal((await post({ id, decision: "approve" }, { origin: "https://evil.example" })).status, 403, "cross-origin refused");
  const ok = await (await post({ id, decision: "approve" })).json();
  assert.deepEqual([ok.status, ok.publish.held], ["approved", "publishing_off"]);
  const dry = await (await handle(req(`/api/studio/preview?id=${encodeURIComponent(id)}`, { token: person }), e, opts)).json();
  assert.equal(dry.dry_run, true);
  assert.ok(!JSON.stringify(dry).includes("SECRET"));
  assert.equal(getDraft(d.sql, id).decided_by, "owner@example.com");
});

test("publishing on: an approved Telegram draft goes out with the channel's secrets; a channel without a built publisher waits", async () => {
  const { env: e, d } = env({ CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "telegram,youtube", TELEGRAM_BOT_TOKEN: "123:SECRET", TELEGRAM_CHAT_ID: "@xauusd_ai_cta" });
  assert.deepEqual(await accountOf(e, "telegram"), { bot_token: "123:SECRET", chat_id: "@xauusd_ai_cta", refreshed_at: null });
  assert.equal(await accountOf(e, "threads"), null);
  assert.equal(await accountOf(e, "youtube"), null);
  addDrafts(d.sql, [{ id: "t1", channel: "telegram", kind: "daily_recap", text: "Education only — moreover, a robust day. Not financial advice.", status: "pending" }, { id: "y1", channel: "youtube", kind: "daily_recap", text: "Education only. Not financial advice.", status: "pending" }]);
  for (const id of ["t1", "y1"]) decideDraft(d.sql, { id, decision: "approve", actor: "owner" });
  const calls = [];
  const fetcher = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return Response.json({ ok: true, result: { message_id: 77 } }); };
  const r = await publishDraft(e, getDraft(d.sql, "t1"), { fetcher });
  assert.equal(r.status, "published");
  assert.deepEqual(calls[0].body, { chat_id: "@xauusd_ai_cta", text: "Education only. Also, a solid day. Not financial advice.", disable_web_page_preview: true }, "humanized before it goes out (owner: \"Everything, templates too\")");
  assert.equal(getDraft(d.sql, "t1").remote_id, "77");
  assert.equal(getDraft(d.sql, "t1").text, "Education only. Also, a solid day. Not financial advice.", "the archive keeps the text that went out");
  assert.deepEqual(await publishDraft(e, getDraft(d.sql, "y1"), { fetcher }), { status: "approved", held: "account_not_configured" }, "YouTube is built; without its OAuth app it waits");
  assert.deepEqual(await (await handle(req("/api/public/archive"), e, opts)).json().then((a) => a.posts.map((p) => p.id)), ["t1"], "the archive shows what was published (a Telegram-only post, once)");
  // the digest (owner 2026-11-23): each post carries its card's path, or null; never the stored URL
  const one = (await (await handle(req("/api/public/archive"), e, opts)).json()).posts[0];
  assert.equal(one.image, null, "a post without a card");
  assert.equal("image_url" in one, false, "the stored URL is not passed on");
  assert.equal(cardPathOf("https://cta.cryptophys.work/media/0123456789abcdef0123456789abcdef.jpg"), "/media/0123456789abcdef0123456789abcdef.jpg");
  assert.equal(cardPathOf("https://cta.cryptophys.work/media/0123456789abcdef0123456789abcdef.webm"), null, "a video has no card here");
  for (const bad of [null, "", "https://evil.example/x.jpg", "/media/../secret.jpg", "javascript:alert(1)"]) assert.equal(cardPathOf(bad), null, String(bad));
});

test("X and Telegram publishers: the token only in the header (X), a dry run shows no secret; planned channels refuse", async () => {
  const calls = [];
  const fx = async (url, init) => { calls.push({ url, init }); return Response.json({ data: { id: "1857" } }, { status: 201 }); };
  assert.deepEqual(await publishX({ account: { access_token: "XSECRET" }, text: "hi", fetcher: fx }), { remote_id: "1857" });
  assert.equal(calls[0].url, "https://api.x.com/2/tweets");
  assert.equal(calls[0].init.headers.authorization, "Bearer XSECRET");
  assert.ok(!calls[0].url.includes("XSECRET"));
  for (const p of [publishX({ account: { access_token: "XSECRET" }, text: "x", dryRun: true }), publishTelegram({ account: { bot_token: "TSECRET", chat_id: "@c" }, text: "x", dryRun: true })]) assert.ok(!JSON.stringify(await p).includes("SECRET"));
  await assert.rejects(publishX({ account: {}, text: "x", fetcher: fx }), /not configured/);
  await assert.rejects(publishTelegram({ account: { bot_token: "t" }, text: "x", fetcher: fx }), /not configured/);
  await assert.rejects(publishTo("tiktok", { draft: { text: "x" }, media: async () => ({ bytes: new Uint8Array(10), mime: "video/webm" }) }), /tiktok account not configured/);
  await assert.rejects(publishTo("myspace", { draft: { text: "x" } }), /not built yet/);
  assert.deepEqual(Object.keys(SECRETS), CHANNELS);
  assert.deepEqual(CHANNELS.filter((c) => CHANNEL_SPECS[c].publisher === "built"), ["threads", "instagram", "x", "telegram", "youtube", "tiktok"]);
  assert.deepEqual(channelsOf({ CONTENT_CHANNELS: "threads, bogus, x" }), ["threads", "x"]);
});

test("the organ's DNA: one portal organ within the platform's external ceiling, no AI task", () => {
  const dna = JSON.parse(readFileSync(new URL("../organism.json", import.meta.url), "utf8"));
  assert.equal(dna.schema, "cta-organism.v1");
  assert.equal(dna.organs.length, 1);
  const o = dna.organs[0];
  assert.equal(o.service, JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "")).name);
  assert.deepEqual([o.$schema_version, o.access, o.rollback, o.deploy_unit, o.drift.via], [1, false, false, null, "rpc"]);
  const CEILING = new Set(["signals.observe", "reports.publish", "memory.recall", "memory.remember"]);
  for (const a of o.agents) {
    assert.equal(a.voter, false);
    assert.ok(a.tier_max <= 1);
    if (a.id === "cta-model-router") continue;
    assert.ok(a.capabilities.every((c) => CEILING.has(c)), a.id);
  }
  // The platform's CTA_CEILING (ADR-0007 amendment; owner 2026-11-27: "usulan saya"): exactly one named agent with exactly
  // the two router capabilities; anything more and the census refuses the agent whole.
  assert.deepEqual(o.agents.find((a) => a.id === "cta-model-router"), { id: "cta-model-router", display_name: "CTA model router client", capabilities: ["model_router.status", "model_router.report_paid"], tier_max: 1, voter: false });
  assert.deepEqual([...KERNEL_CAPABILITIES], ["model_router.status", "model_router.report_paid"]);
  assert.equal(KERNEL_AGENT, "cta-model-router");
  const cfgServices = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "")).services;
  assert.deepEqual(cfgServices.find((s) => s.binding === "AGENTS"), { binding: "AGENTS", service: "cryptophys-ai-kernel", entrypoint: "AgentRpc", props: { host_worker: "cryptophys-cta" } }, "host-pinned to this Worker");
  assert.deepEqual(o.engines, [], "no model writes public text");
});

test("the native deploy block in organism.json equals wrangler.jsonc, and the organ claims no platform unit", () => {
  const dna = JSON.parse(readFileSync(new URL("../organism.json", import.meta.url), "utf8"));
  const cfg = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, ""));
  const d = dna.deploy;
  assert.equal(dna.organs[0].deploy_unit, null, "the census refuses an external organ that claims a platform deploy unit");
  assert.deepEqual([d.unit, d.script, d.config, d.entry], [cfg.name, cfg.name, "wrangler.jsonc", cfg.main]);
  assert.deepEqual(d.custom_domains, cfg.routes.filter((r) => r.custom_domain).map((r) => r.pattern));
  assert.equal(d.workers_dev, cfg.workers_dev);
  assert.deepEqual(d.assets, cfg.assets);
  assert.deepEqual(d.durable_objects, cfg.durable_objects.bindings.map(({ name, class_name }) => ({ binding: name, class_name })));
  assert.deepEqual(d.do_migrations, cfg.migrations);
  assert.deepEqual(d.services, cfg.services);
  assert.deepEqual(d.browser, cfg.browser);
  assert.deepEqual(d.version_metadata, cfg.version_metadata, "the running version's binding (src/version.mjs)");
  assert.deepEqual(d.compatibility_flags, cfg.compatibility_flags);
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.deepEqual(Object.keys(pkg.dependencies ?? {}), ["@anthropic-ai/sdk", "@cloudflare/puppeteer"], "two runtime dependencies, declared in the deploy block");
  assert.match(d.build, /@cloudflare\/puppeteer and @anthropic-ai\/sdk/);
  assert.deepEqual(d.crons, cfg.triggers.crons);
  assert.deepEqual(d.secrets_kept, [...Object.values(SECRETS).flatMap((s) => Object.values(s)), ...STUDIO_SECRETS, ...CONNECT_SECRETS, ...AGENT_SECRETS]);
  const src = readFileSync(new URL("../src/index.mjs", import.meta.url), "utf8");
  for (const e of [...d.entrypoints, ...d.durable_objects.map((o) => o.class_name)]) assert.match(src, new RegExp(`export class ${e}\\b`));
  assert.equal(d.via, "forge");
  assert.deepEqual(d.vars, Object.keys(cfg.vars), "every var is declared, and every non-secret value is a plain var");
  assert.match(cfg.vars.ACCESS_AUD, /^[0-9a-f]{64}$/, "the Access audience is a plain var, not resolved at deploy");
  assert.ok(d.secrets_kept.every((s) => !(s in cfg.vars)), "a secret is never a var");
});


test("Instagram cards: rendered for drafts that need one, then served publicly only once the draft is approved", async () => {
  resetKeyCacheForTests();
  const { d, env: e } = env({ PUBLIC_ORIGIN: "https://cta.cryptophys.work" });
  const text = "Education · Pattern forming · XAUUSD H4\nAscending Triangle\n\nUpper line 4098.20 · lower line 4071.60\n\nChart by TradingView.\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.\n#XAUUSD";
  addDrafts(d.sql, [
    { id: "pattern:H4:asc:forming:4098:4072:instagram", kind: "pattern", channel: "instagram", text, status: "needs_image" },
    { id: "pattern:H4:bad:forming:4098:4072:instagram", kind: "pattern", channel: "instagram", text: text + "\nx", status: "needs_image" }
  ], { now: Date.now() - 1000 });
  const jpeg = new Uint8Array(30_000); jpeg[0] = 0xff; jpeg[1] = 0xd8;
  let rendered = 0;
  const render = async (draft) => { rendered += 1; if (draft.id.includes(":bad:")) throw new Error("the TradingView chart did not load"); return jpeg; };
  assert.deepEqual(await renderImages(e, {}), { status: "no_browser" });
  const r = await renderImages(e, { launch: () => ({}), render });
  assert.equal(rendered, 2);
  assert.deepEqual(r.rendered.map((x) => x.status), ["pending", "render_failed"]);
  const ok = getDraft(d.sql, "pattern:H4:asc:forming:4098:4072:instagram");
  assert.equal(ok.status, "pending");
  assert.ok(ok.guardian.pass, JSON.stringify(ok.guardian));
  const m = /^https:\/\/cta\.cryptophys\.work\/media\/([0-9a-f]{32})\.jpg$/.exec(ok.image_url);
  assert.ok(m, ok.image_url);
  const failed = getDraft(d.sql, "pattern:H4:bad:forming:4098:4072:instagram");
  assert.equal(failed.status, "needs_image", "a failed card leaves its draft waiting");
  assert.equal(draftEvents(d.sql, failed.id)[0].action, "render_failed");
  // A card is tried three times by the schedule; then only the studio's "render now" (retry) tries it again.
  await renderImages(e, { launch: () => ({}), render }); await renderImages(e, { launch: () => ({}), render });
  assert.equal(rendered, 4);
  assert.deepEqual(await renderImages(e, { launch: () => ({}), render }), { waiting: 0, rendered: [] });
  assert.equal((await renderImages(e, { launch: () => ({}), render, retry: true })).waiting, 1);

  // Before approval: not public; the studio sees it.
  assert.equal((await handle(req(`/media/${m[1]}.jpg`), e, opts)).status, 404);
  assert.equal((await handle(req(`/api/studio/media?id=${m[1]}`), e, opts)).status, 403);
  const studio = await handle(req(`/api/studio/media?id=${m[1]}`, { token: await jwt({ email: "owner@example.com", sub: "u1" }) }), e, opts);
  assert.equal(studio.status, 200);
  assert.equal(studio.headers.get("content-type"), "image/jpeg");
  assert.equal(studio.headers.get("cache-control"), "private, no-store");
  // Approved (with levels: an analysis draft is not blocked for its price levels): public.
  const approved = decideDraft(d.sql, { id: ok.id, decision: "approve", actor: "owner@example.com" });
  assert.equal(approved.status, "approved", JSON.stringify(approved.guardian));
  const pub = await handle(req(`/media/${m[1]}.jpg`), e, opts);
  assert.equal(pub.status, 200);
  assert.deepEqual([...new Uint8Array(await pub.arrayBuffer())].slice(0, 2), [0xff, 0xd8]);
  assert.equal((await handle(req(`/media/${"0".repeat(32)}.jpg`), e, opts)).status, 404);
  // While the post goes out (status publishing, the claim): still served, because Threads and Instagram fetch the card
  // during the publish call (regression: 2026-11-25 15:15 and 16:10, Threads "400 An unknown error occurred").
  assert.equal(claimPublish(d.sql, { id: ok.id }).ok, true);
  assert.equal(getDraft(d.sql, ok.id).status, "publishing");
  assert.equal((await handle(req(`/media/${m[1]}.jpg`), e, opts)).status, 200, "served while publishing");
  assert.deepEqual(PUBLIC_MEDIA, ["approved", "publishing", "published"]);
  // Published, the Archive names its card by path (the digest, owner 2026-11-23; orchestrator review of #73), never the stored URL.
  recordPublish(d.sql, { id: ok.id, remoteId: "ig1" });
  const [post] = (await (await handle(req("/api/public/archive"), e, opts)).json()).posts;
  assert.equal(post.id, ok.id);
  assert.equal(post.image, `/media/${m[1]}.jpg`, "the published post's own JPEG card");
  assert.equal("image_url" in post, false, "the stored URL is not passed on");
  assert.equal((await handle(req(post.image), e, opts)).status, 200, "the path the page fetches is served");
});

test("the studio's render-now: a person only, same origin", async () => {
  resetKeyCacheForTests();
  const { env: e } = env();
  const person = await jwt({ email: "owner@example.com", sub: "u1" });
  const service = await jwt({ common_name: "svc.access", sub: "" });
  assert.equal((await handle(req("/api/studio/render-now", { token: service, method: "POST", body: {} }), e, opts)).status, 403);
  assert.equal((await handle(req("/api/studio/render-now", { token: person, method: "POST", body: {}, origin: "https://evil.example" }), e, opts)).status, 403);
  const r = await handle(req("/api/studio/render-now", { token: person, method: "POST", body: {} }), e, { ...opts, launch: null });
  assert.deepEqual(await r.json(), { status: "no_browser" });
});

test("video drafts: rendered as a WebM after their card, served as video only once approved, never as a .jpg", async () => {
  resetKeyCacheForTests();
  const { d, env: e } = env({ PUBLIC_ORIGIN: "https://cta.cryptophys.work" });
  const text = "Education · Pattern forming · XAUUSD H4\nAscending Triangle\n\nChart by TradingView.\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.\n#XAUUSD";
  addDrafts(d.sql, [{ id: "pattern:H4:asc:forming:4098:4072:youtube", kind: "pattern", channel: "youtube", text, status: "needs_video" }], { now: Date.now() - 1000 });
  const webm = new Uint8Array(1_200_000); webm.set([0x1a, 0x45, 0xdf, 0xa3]);
  const calls = [];
  const r = await renderImages(e, { launch: () => ({}), render: async () => { calls.push("card"); return new Uint8Array(1); }, renderMovie: async () => { calls.push("video"); return { bytes: webm, mime: "video/webm" }; } });
  assert.deepEqual(calls, ["video"], "a video channel renders the video (which makes its own card)");
  assert.equal(r.rendered[0].status, "pending");
  const draft = getDraft(d.sql, "pattern:H4:asc:forming:4098:4072:youtube");
  const id = /\/media\/([0-9a-f]{32})\.webm$/.exec(draft.image_url)?.[1];
  assert.ok(id, draft.image_url);
  assert.equal((await handle(req(`/media/${id}.webm`), e, opts)).status, 404, "not before approval");
  decideDraft(d.sql, { id: draft.id, decision: "approve", actor: "owner@example.com" });
  const res = await handle(req(`/media/${id}.webm`), e, opts);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "video/webm");
  assert.equal(new Uint8Array(await res.arrayBuffer()).length, webm.length, "the chunks come back whole");
  assert.equal((await handle(req(`/media/${id}.jpg`), e, opts)).status, 404, "a video is never served as an image");
});


test("the performance report: metrics read for the last two weeks' posts, shown to the studio; a person asks for a read now", async () => {
  resetKeyCacheForTests();
  const { d, env: e } = env({ THREADS_ACCESS_TOKEN: "T", THREADS_USER_ID: "U", TELEGRAM_BOT_TOKEN: "B", TELEGRAM_CHAT_ID: "@c", CONTENT_INSIGHTS: "threads" });
  const at = Date.now();
  addDrafts(d.sql, [
    { id: "p1", channel: "threads", kind: "pattern", text: "Education only. Not financial advice.", status: "pending" },
    { id: "p2", channel: "telegram", kind: "pattern", text: "Education only. Not financial advice.", status: "pending" },
    { id: "p3", channel: "threads", kind: "pattern", text: "Education only. Not financial advice.", status: "pending" }
  ], { now: at - 40 * 86_400_000 });
  // Approved within the hour (an analysis older than 2 hours expires instead of being approved).
  for (const id of ["p1", "p2", "p3"]) decideDraft(d.sql, { id, decision: "approve", actor: "owner" }, { now: at - 40 * 86_400_000 + 3_600_000 });
  recordPublish(d.sql, { id: "p1", remoteId: "th1" }, { now: at - 86_400_000 });
  recordPublish(d.sql, { id: "p2", remoteId: "tg1" }, { now: at - 86_400_000 });
  recordPublish(d.sql, { id: "p3", remoteId: "th-old" }, { now: at - 20 * 86_400_000 });
  const fetcher = async (url) => { assert.match(String(url), /\/th1\/insights/); return new Response(JSON.stringify({ data: [{ name: "views", values: [{ value: 640 }] }, { name: "likes", values: [{ value: 12 }] }] })); };
  const r = await collectInsights(e, { now: at, fetcher });
  assert.deepEqual([r.posts, r.read, r.skipped, r.failed], [2, 1, { telegram: "not_read" }, []], "the old post is past the window; Telegram has no metrics");
  const person = await jwt({ email: "owner@example.com", sub: "u1" });
  const perf = await (await handle(req("/api/studio/performance", { token: person }), e, opts)).json();
  assert.deepEqual([perf.channels.threads.views, perf.channels.threads.likes, perf.channels.telegram.posts], [640, 12, 1]);
  assert.equal(perf.posts.find((p) => p.id === "p1").metrics.views, 640);
  assert.equal((await handle(req("/api/studio/performance"), e, opts)).status, 403);
  const drafts = await (await handle(req("/api/studio/drafts?status=published", { token: person }), e, opts)).json();
  assert.equal(drafts.drafts.find((x) => x.id === "p1").metrics.likes, 12, "the queue shows each post's metrics");
  const service = await jwt({ common_name: "svc.access", sub: "" });
  assert.equal((await handle(req("/api/studio/insights-now", { token: service, method: "POST", body: {} }), e, opts)).status, 403);
  const now2 = await (await handle(req("/api/studio/insights-now", { token: person, method: "POST", body: {} }), e, { ...opts, fetchImpl: fetcher })).json();
  assert.equal(now2.read, 1);
});

test("the bridge deploy workflow: main or by hand, no Worker secret, no delete, publishing off, the Forge's checks", () => {
  const wf = readFileSync(new URL("../.github/workflows/deploy.yml", import.meta.url), "utf8");
  const ci = readFileSync(new URL("../.github/workflows/test.yml", import.meta.url), "utf8");
  const code = wf.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
  assert.match(code, /on:\n  push:\n    branches: \[main\]\n  workflow_dispatch:/);
  assert.match(code, /permissions:\n  contents: read/);
  assert.doesNotMatch(code, /secret put|secret bulk|wrangler@[\d.]+ delete|pull_request/, "no Worker secret, no delete, never from a pull request");
  const pinned = (s) => [...s.matchAll(/wrangler@([\d.]+)/g)].map((m) => m[1]);
  assert.ok(pinned(code).length >= 2 && new Set([...pinned(code), ...pinned(ci)]).size === 1, "one wrangler version, the same as test.yml");
  assert.match(code, /if: needs\.credentials\.outputs\.ready == 'true'/, "skipped, not red, without the token");
  assert.match(code, /CONTENT_PUBLISH/);
  const deploys = [...code.matchAll(/wrangler@[\d.]+ deploy([^\n]*)/g)].map((m) => m[1].trim());
  assert.deepEqual(deploys, ["--dry-run", '--tag "${GITHUB_SHA:0:12}" --message "commit ${GITHUB_SHA}"'], "the deploy runs what the dry run validated, its version named by the commit (owner 2026-11-24)");
  assert.match(code, /j\?\.version\?\.tag === tag/, "health waits for this commit's version, not only for the publish settings");
  assert.doesNotMatch(code, /--var/, "no variable is set from the workflow: wrangler.jsonc is the Worker's whole config");
  assert.match(code, /deploy\.health/);
  assert.match(code, /deploy\.smoke/);
  const cfg = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, ""));
  // Owner 2026-11-17: publishing on for Telegram only, other channels after it works ("setelah sukses baru ke channel lain").
  // Then Threads (owner 2026-11-17 "ya lanjutkan", after Telegram's first post and the Threads account connected).
  assert.deepEqual([cfg.vars.CONTENT_PUBLISH, cfg.vars.PUBLISH_CHANNELS], ["on", "telegram,threads,instagram,tiktok,youtube"]);
  assert.match(code, /PUBLISH_CHANNELS/, "the deploy refuses publishing on without a named channel list");
  assert.doesNotMatch(code, /health\.publish !== "off"/, "the post-deploy check compares the live Worker with the config, not with off");
  assert.match(code, /j\?\.publish === want\.CONTENT_PUBLISH/, "health must match the configured publish mode and channels");
  assert.match(code, /mismatches < 12/, "a publish mismatch is retried for a bounded time, then fails the run");
  assert.match(code, /if \(!health && last\)[^\n]*process\.exit\(1\)/);
});

test("the pages: no inline script or style (CSP 'self'), the studio's four views, and no other company's name", () => {
  const read = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url), "utf8");
  for (const page of ["index.html", "performance.html", "archive.html", "about.html", "disclaimer.html", "privacy.html", "terms.html", "signin.html", "studio/index.html"]) {
    const html = read(page);
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>|<style\b|\sstyle=|\son[a-z]+=/i, `${page}: inline script, style or handler`);
  }
  const studio = read("studio/index.html");
  for (const v of ["dashboard", "queue", "performance", "channels"]) assert.match(studio, new RegExp(`id="view-${v}"`));
  for (const id of ["publish", "who", "tabs", "queue", "channels", "perf", "draftnow", "rendernow", "insightsnow", "err"]) assert.match(studio, new RegExp(`id="${id}"`), id);
  // Every public page, Sign in (also the studio's 403 page) and Performance included (review of #70): the whole file, head
  // and footer too, never names Nexus or Omega and gives no advice. Performance carries its own disclaimer in <main>
  // ("Not advice and not an invitation to trade"; no © line in its footer, owner decision 2).
  const publicPages = ["index.html", "performance.html", "archive.html", "about.html", "disclaimer.html", "privacy.html", "terms.html", "signin.html"];
  const disclaimer = { "performance.html": /\bnot advice and not an invitation to trade\b/i };
  for (const page of publicPages) {
    const html = read(page);
    for (const href of ["/", "/archive", "/about", "/disclaimer", "/privacy", "/terms", "/studio"]) assert.match(html, new RegExp(`href="${href}"`), `${page} links ${href}`);
    assert.match(html, disclaimer[page] ?? /not financial advice/i, `${page} carries the disclaimer`);
    assert.doesNotMatch(html, /\b(nexus|omega)\b/i, `${page}: never Nexus or Omega publicly`);
    assert.doesNotMatch(html, /\b(buy now|sell now|entry at|take profit at|stop loss at|guaranteed)\b/i, `${page}: no advice`);
  }
  const all = [...publicPages, "studio/index.html", "cta.css", "studio/studio.js"].map(read).join("\n");
  assert.doesNotMatch(all, /\b(meta platforms|facebook)\b|\bmeta for developers\b/i, "our own brand only");
  assert.doesNotMatch(all, /\binnerHTML\b/, "text goes in as text");
});

test("channel settings through the studio API: a person saves, a service token only reads; the drafting honours them", async () => {
  resetKeyCacheForTests();
  const { env: e, d } = env({ CONTENT_CHANNELS: "threads,x" });
  const person = await jwt({ email: "owner@example.com" });
  const svc = await jwt({ common_name: "ci.access" });
  const get = async (token) => (await handle(req("/api/studio/settings", { token }), e, opts)).json();
  const post = (body, extra = {}) => handle(req("/api/studio/settings", { token: person, method: "POST", body, ...extra }), e, opts);
  assert.equal((await handle(req("/api/studio/settings"), e, opts)).status, 403, "behind Access");
  const first = await get(person);
  assert.deepEqual([first.can_edit, first.timezone, first.formats.instagram, first.settings.x.enabled], [true, "Asia/Jakarta", ["image"], true]);
  assert.equal((await get(svc)).can_edit, false);
  assert.equal((await handle(req("/api/studio/settings", { token: svc, method: "POST", body: { channel: "x", settings: { enabled: false } } }), e, opts)).status, 403);
  assert.equal((await post({ channel: "x", settings: { enabled: false } }, { origin: "https://evil.example" })).status, 403);
  assert.equal((await post({ channel: "x", settings: { format: "video" } })).status, 400);
  assert.equal((await post({ channel: "myspace", settings: {} })).status, 400);
  const saved = await (await post({ channel: "x", settings: { enabled: false, schedule: [{ days: ["mon"], time: "19:00" }] } })).json();
  assert.deepEqual([saved.ok, saved.settings.enabled, saved.settings.schedule], [true, false, [{ days: ["mon"], time: "19:00" }]]);
  const after = await get(person);
  assert.deepEqual([after.settings.x.enabled, after.meta.x.updated_by], [false, "owner@example.com"]);
  assert.ok(!JSON.stringify(after).match(/token|secret/i), "never a token");
  assert.equal((await handle(req("/api/studio/settings", { token: person, method: "DELETE" }), e, opts)).status, 405);
  // A desk that cannot be read: the page gets an error, never the defaults to save over the stored settings.
  const broken = env({ CONTENT_CHANNELS: "threads,x" });
  const api = broken.d.ns.get();
  api.settings = async () => { throw new Error("desk down"); };
  assert.equal((await handle(req("/api/studio/settings", { token: person }), broken.env, opts)).status, 502);
  // X is off: the next drafting run makes Threads drafts only.
  const made = await (await handle(req("/api/studio/draft-now", { token: person, method: "POST", body: {} }), e, opts)).json();
  assert.ok(made.recap.added.length >= 1);
  assert.ok(listDrafts(d.sql, {}).every((x) => x.channel === "threads"), JSON.stringify(listDrafts(d.sql, {}).map((x) => x.channel)));
});

test("Create through the studio API: templates, the live check, and a composed post queued by a person", async () => {
  resetKeyCacheForTests();
  const { env: e, d } = env({ CONTENT_CHANNELS: "threads,x,instagram" });
  const person = await jwt({ email: "owner@example.com" });
  const svc = await jwt({ common_name: "ci.access" });
  const t = await (await handle(req("/api/studio/templates?kind=custom&channels=threads,x,tiktok", { token: person }), e, opts)).json();
  assert.deepEqual(Object.keys(t.texts), ["threads", "x"], "only the Worker's channels");
  assert.equal((await handle(req("/api/studio/templates?kind=meme", { token: person }), e, opts)).status, 400);
  const text = "Education · XAUUSD\n\nGold held its range through London.\n\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.\n#XAUUSD";
  const post = (path, body, token = person, extra = {}) => handle(req(path, { token, method: "POST", body, ...extra }), e, opts);
  const c = await (await post("/api/studio/check", { kind: "custom", channel: "threads", text })).json();
  assert.deepEqual([c.guardian.pass, c.length, c.limit], [true, text.length, 500]);
  assert.equal((await post("/api/studio/check", { kind: "custom", channel: "threads", text }, svc)).status, 403);
  assert.equal((await post("/api/studio/compose", { kind: "custom", posts: [{ channel: "threads", text }] }, svc)).status, 403, "a service token never writes");
  assert.equal((await post("/api/studio/compose", { kind: "custom", posts: [{ channel: "threads", text }] }, person, { origin: "https://evil.example" })).status, 403);
  const no = await post("/api/studio/compose", { kind: "custom", posts: [{ channel: "threads", text: text.replace("Gold held", "Buy now, gold held") }, { channel: "x", text }] });
  assert.equal(no.status, 400);
  assert.equal((await no.json()).results.threads.guardian.pass, false);
  assert.equal(listDrafts(d.sql, {}).length, 0, "nothing saved when one channel fails");
  const yes = await (await post("/api/studio/compose", { kind: "custom", posts: [{ channel: "threads", text }] })).json();
  assert.equal(yes.ok, true);
  assert.match(yes.added[0], /^manual:\d{4}-\d{2}-\d{2}:[0-9a-f]{8}:threads$/);
  const saved = getDraft(d.sql, yes.added[0]);
  assert.deepEqual([saved.status, saved.kind], ["pending", "custom"]);
  assert.deepEqual(draftEvents(d.sql, yes.added[0]).map((x) => [x.action, x.actor]), [["composed", "owner@example.com"]]);
  assert.equal((await post("/api/studio/compose", { kind: "custom", posts: [{ channel: "tiktok", text }] })).status, 400, "a channel the Worker does not serve");
  assert.equal((await handle(req("/api/studio/compose", { token: person }), e, opts)).status, 405);
});

test("content management through the studio API: library, edit, duplicate, calendar, media; writes by a person only", async () => {
  resetKeyCacheForTests();
  const { env: e, d } = env({ CONTENT_CHANNELS: "threads,x" });
  const person = await jwt({ email: "owner@example.com" });
  const svc = await jwt({ common_name: "ci.access" });
  const text = "Education · XAUUSD\n\nGold held its range through London.\n\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.\n#XAUUSD";
  addDrafts(d.sql, [{ id: "m:threads", kind: "custom", channel: "threads", text, status: "pending" }]);
  const get = async (p, token = person) => (await handle(req(p, { token }), e, opts)).json();
  const post = (p, body, token = person) => handle(req(p, { token, method: "POST", body }), e, opts);
  const lib = await get("/api/studio/library?q=london&channel=threads");
  assert.deepEqual([lib.total, lib.drafts[0].id, lib.can_edit], [1, "m:threads", true]);
  assert.equal((await get("/api/studio/library", svc)).can_edit, false);
  assert.equal((await post("/api/studio/edit", { id: "m:threads", text: text.replace("London", "Asia") }, svc)).status, 403);
  const refused = await post("/api/studio/edit", { id: "m:threads", text: text.replace("Gold held", "Nexus: gold held") });
  assert.equal(refused.status, 400);
  assert.ok((await refused.json()).guardian.failures.some((f) => f.check === "internal"));
  const ok = await (await post("/api/studio/edit", { id: "m:threads", text: text.replace("London", "Asia") })).json();
  assert.deepEqual([ok.ok, ok.status], [true, "pending"]);
  assert.match(getDraft(d.sql, "m:threads").text, /Asia/);
  const dup = await (await post("/api/studio/duplicate", { id: "m:threads" })).json();
  assert.match(dup.id, /^manual:\d{4}-\d{2}-\d{2}:[0-9a-f]{8}:threads$/);
  assert.equal((await post("/api/studio/duplicate", {})).status, 400);
  const month = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 7);
  const cal = await get("/api/studio/calendar");
  assert.equal(cal.month, month);
  assert.equal(Object.values(cal.days).reduce((n, x) => n + x.created, 0), 2);
  assert.equal((await handle(req("/api/studio/calendar?month=nope", { token: person }), e, opts)).status, 400);
  assert.deepEqual(await get("/api/studio/media-library"), { media: [], total: 0, offset: 0, limit: 24 });
});

test("the per-channel scheduler: a scheduled channel posts in its slots only, one post per slot, never twice, never late", async () => {
  resetKeyCacheForTests();
  const { env: e, d } = env({ CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "telegram,x", CONTENT_CHANNELS: "telegram,x", TELEGRAM_BOT_TOKEN: "123:SECRET", TELEGRAM_CHAT_ID: "@c" });
  const text = "Education only. Not financial advice.";
  addDrafts(d.sql, [1, 2, 3].map((n) => ({ id: `t${n}:telegram`, channel: "telegram", kind: "custom", text: `${text} ${n}`, status: "pending" })));
  saveChannelSettings(d.sql, { channel: "telegram", settings: { ...JSON.parse(JSON.stringify((await import("../src/settings.mjs")).defaultSettings("telegram"))), schedule: [{ days: ["mon"], time: "19:00" }] }, actor: "owner" });
  const MON_1900 = Date.parse("2026-11-16T12:00:00Z"); // Monday 19:00 WIB
  for (const n of [2, 1, 3]) decideDraft(d.sql, { id: `t${n}:telegram`, decision: "approve", actor: "owner" }, { now: MON_1900 - (4 - n) * 3_600_000 });
  // An approval of a scheduled channel's draft waits for the slot, even with publishing on.
  const held = await publishDraft(e, getDraft(d.sql, "t1:telegram"), { now: MON_1900 - 60_000 });
  assert.deepEqual([held.held, held.next.wib], ["waiting_for_slot", "2026-11-16T19:00"]);
  const calls = [];
  const fetcher = async (url, init) => { calls.push(JSON.parse(init.body)); return Response.json({ ok: true, result: { message_id: 90 + calls.length } }); };
  assert.deepEqual((await runSchedule(e, { now: MON_1900 - 60_000, fetcher })).slots, [], "before the slot: nothing");
  const r = await runSchedule(e, { now: MON_1900 + 4 * 60_000, fetcher });
  assert.deepEqual(r.slots.map((x) => [x.channel, x.slot, x.id, x.outcome]), [["telegram", "2026-11-16T19:00", "t1:telegram", "published"]], "the oldest approved first");
  assert.equal(calls.length, 1);
  assert.deepEqual((await runSchedule(e, { now: MON_1900 + 9 * 60_000, fetcher })).slots, [], "a slot is used once");
  assert.equal(getDraft(d.sql, "t2:telegram").status, "approved", "the next one waits for the next slot");
  // A missed slot (the Worker did not run for over 30 minutes) is skipped, never posted late.
  const NEXT = MON_1900 + 7 * 86_400_000;
  assert.deepEqual((await runSchedule(e, { now: NEXT + 31 * 60_000, fetcher })).slots, []);
  assert.equal(calls.length, 1);
  // Publishing off: nothing at all, not even a Desk read.
  const off = env({ CONTENT_CHANNELS: "telegram" });
  off.env.CONTENT_DESK = { idFromName: () => { throw new Error("no desk call while publishing is off"); } };
  assert.deepEqual(await runSchedule(off.env, { now: MON_1900 }), { status: "publishing_off" });
  // An empty slot is recorded; the studio shows the schedule.
  addDrafts(d.sql, []);
  const person = await jwt({ email: "owner@example.com" });
  const sch = await (await handle(req("/api/studio/schedule", { token: person }), e, opts)).json();
  assert.equal(sch.channels.telegram.scheduled, true);
  assert.equal(sch.channels.telegram.waiting, 2);
  assert.equal(sch.channels.telegram.next_draft.id, "t2:telegram");
  assert.equal(sch.channels.x.scheduled, false);
  assert.deepEqual(sch.recent.map((x) => [x.key, x.outcome, x.draft_id]), [["telegram@2026-11-16T19:00", "published", "t1:telegram"]]);
  assert.ok(!JSON.stringify(sch).includes("SECRET"));
});

test("marketing through the HTTP face: a tracked link redirects with UTM tags and counts; sets and the mix by a person", async () => {
  resetKeyCacheForTests();
  const { env: e } = env({ CONTENT_CHANNELS: "threads,x" });
  const person = await jwt({ email: "owner@example.com" });
  const svc = await jwt({ common_name: "ci.access" });
  const post = (p, body, token = person) => handle(req(p, { token, method: "POST", body }), e, opts);
  assert.equal((await post("/api/studio/links", { target: "https://cta.cryptophys.work/archive", campaign: "launch" }, svc)).status, 403);
  assert.equal((await post("/api/studio/links", { target: "https://evil.example/", campaign: "launch" })).status, 400, "never an open redirect");
  const made = await (await post("/api/studio/links", { target: "https://cta.cryptophys.work/archive", campaign: "launch", label: "Archive" })).json();
  assert.match(made.slug, /^[a-z]{8}$/);
  const go = await handle(req(`/go/${made.slug}/threads`), e, opts);
  assert.equal(go.status, 302);
  assert.equal(go.headers.get("location"), "https://cta.cryptophys.work/archive?utm_source=threads&utm_medium=social&utm_campaign=launch");
  assert.equal((await handle(req("/go/zzzzzzzz/threads"), e, opts)).status, 404);
  const list = await (await handle(req("/api/studio/links", { token: person }), e, opts)).json();
  assert.deepEqual([list.links[0].total, list.links[0].short.x], [1, `https://cta.cryptophys.work/go/${made.slug}/x`]);
  assert.equal((await post("/api/studio/hashtag-sets", { name: "core", tags: "#XAUUSD #gold" })).status, 200);
  assert.deepEqual((await (await handle(req("/api/studio/hashtag-sets", { token: person }), e, opts)).json()).sets.map((x) => x.tags), ["#XAUUSD #gold"]);
  assert.equal((await post("/api/studio/hashtag-sets", { name: "core", remove: true })).status, 200);
  assert.equal((await post("/api/studio/mix", { targets: { key_levels: 50 } })).status, 400);
  assert.equal((await post("/api/studio/mix", { targets: { key_levels: 20, pattern: 30, daily_recap: 30, custom: 20 } })).status, 200);
  const mix = await (await handle(req("/api/studio/mix", { token: person }), e, opts)).json();
  assert.deepEqual([mix.targets.custom, mix.updated_by, mix.total], [20, "owner@example.com", 0]);
});

test("growth through the studio API: an A/B pair from Create, its result once measured, best times, evergreen", async () => {
  resetKeyCacheForTests();
  const { env: e, d } = env({ CONTENT_CHANNELS: "threads" });
  const person = await jwt({ email: "owner@example.com" });
  const text = "Education · XAUUSD\n\nGold held its range through London.\n\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.\n#XAUUSD";
  const made = await (await handle(req("/api/studio/compose", { token: person, method: "POST", body: { kind: "custom", posts: [{ channel: "threads", text, text_b: text.replace("held", "kept") }] } }), e, opts)).json();
  assert.equal(made.ok, true, JSON.stringify(made));
  assert.equal(made.added.length, 2);
  for (const id of made.added) { decideDraft(d.sql, { id, decision: "approve", actor: "owner" }); recordPublish(d.sql, { id, remoteId: id }); }
  saveMetrics(d.sql, { id: made.added[0], channel: "threads", metrics: { views: 1000, likes: 10 } });
  saveMetrics(d.sql, { id: made.added[1], channel: "threads", metrics: { views: 1000, likes: 30 } });
  const g = await (await handle(req("/api/studio/growth", { token: person }), e, opts)).json();
  assert.deepEqual([g.ab.length, g.ab[0].state, g.ab[0].winner, g.measured], [1, "measured", "B", 2]);
  assert.ok("threads" in g.best_times);
  assert.deepEqual(g.evergreen, [], "not old enough yet");
});

test("team roles: unset, every person approves; set, approvers decide and set channels and the mix, editors write only", async () => {
  resetKeyCacheForTests();
  assert.equal(roleOf({}, { type: "user", subject: "a@x.com" }), "approver");
  assert.equal(roleOf({ STUDIO_APPROVERS: " Owner@Example.com , boss@x.com" }, { type: "user", subject: "owner@example.com" }), "approver");
  assert.equal(roleOf({ STUDIO_APPROVERS: "owner@example.com" }, { type: "user", subject: "writer@example.com" }), "editor");
  assert.equal(roleOf({}, { type: "service", subject: "ci" }), "service");
  const { env: e, d } = env({ CONTENT_CHANNELS: "threads", STUDIO_APPROVERS: "owner@example.com" });
  const owner = await jwt({ email: "owner@example.com" });
  const writer = await jwt({ email: "writer@example.com" });
  const who = await (await handle(req("/api/studio/whoami", { token: writer }), e, opts)).json();
  assert.deepEqual([who.role, who.can_decide, who.can_write, who.roles_set], ["editor", false, true, true]);
  const text = "Education · XAUUSD\n\nGold held its range through London.\n\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.\n#XAUUSD";
  const post = (p, body, token) => handle(req(p, { token, method: "POST", body }), e, opts);
  const made = await (await post("/api/studio/compose", { kind: "custom", posts: [{ channel: "threads", text }] }, writer)).json();
  assert.equal(made.ok, true, "an editor writes");
  const id = made.added[0];
  const denied = await post("/api/studio/decide", { id, decision: "approve" }, writer);
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).error, "approver_only");
  assert.equal((await post("/api/studio/settings", { channel: "threads", settings: { enabled: false } }, writer)).status, 403);
  assert.equal((await post("/api/studio/mix", { targets: { key_levels: 25, pattern: 25, daily_recap: 25, custom: 25 } }, writer)).status, 403);
  assert.equal((await (await handle(req("/api/studio/settings", { token: writer }), e, opts)).json()).can_edit, false);
  assert.equal((await post("/api/studio/hashtag-sets", { name: "core", tags: "#XAUUSD" }, writer)).status, 200, "an editor manages hashtag sets");
  const ok = await (await post("/api/studio/decide", { id, decision: "approve" }, owner)).json();
  assert.equal(ok.status, "approved", "the approver decides");
  assert.deepEqual(draftEvents(d.sql, id).map((x) => [x.action, x.actor]).sort(), [["approved", "owner@example.com"], ["composed", "writer@example.com"]], "who wrote and who approved, in the history");
});

test("connecting an account through the studio: approver only, the state round trip, tokens sealed and never shown", async () => {
  resetKeyCacheForTests();
  const KEY = Buffer.alloc(32, 9).toString("base64");
  const { env: e, d } = env({ CONTENT_CHANNELS: "threads,x,telegram", THREADS_APP_ID: "app", THREADS_APP_SECRET: "APPSECRET", TOKEN_ENC_KEY: KEY, STUDIO_APPROVERS: "owner@example.com" });
  const owner = await jwt({ email: "owner@example.com" });
  const writer = await jwt({ email: "writer@example.com" });
  const provider = async (url, init) => {
    const u = String(url);
    if (u.includes("cloudflareaccess.com")) return certsFetch(url, init);
    if (u.startsWith("https://graph.threads.net/oauth/access_token")) return Response.json({ access_token: "SHORT-TOKEN", user_id: 42 });
    if (u.startsWith("https://graph.threads.net/access_token")) return Response.json({ access_token: "LONG-TOKEN", expires_in: 5184000 });
    if (u.startsWith("https://graph.threads.net/v1.0/me")) return Response.json({ id: "42", username: "xauusd-ai-cta" });
    return Response.json({ error: "unexpected " + u }, { status: 500 });
  };
  const o = { fetchImpl: provider, now: NOW };
  const post = (p, body, token) => handle(req(p, { token, method: "POST", body }), e, o);
  assert.equal((await post("/api/studio/connect/start", { channel: "threads" }, writer)).status, 403, "an editor never connects");
  assert.equal((await post("/api/studio/connect/start", { channel: "x" }, owner)).status, 400, "X's app is not set up");
  assert.equal((await post("/api/studio/connect/start", { channel: "telegram" }, owner)).status, 400, "Telegram is a bot");
  const start = await (await post("/api/studio/connect/start", { channel: "threads" }, owner)).json();
  const auth = new URL(start.url);
  assert.equal(auth.origin + auth.pathname, "https://threads.net/oauth/authorize");
  assert.equal(auth.searchParams.get("redirect_uri"), "https://cta.cryptophys.work/studio/oauth/callback");
  const state = auth.searchParams.get("state");
  // Someone else's sign-in cannot finish it; an unknown state neither.
  const cb = (q, token) => handle(req(`/studio/oauth/callback?${new URLSearchParams(q)}`, { token }), e, o);
  assert.match((await cb({ state: "f".repeat(48), code: "c" }, owner)).headers.get("location"), /oauth=error/);
  assert.match((await cb({ state, code: "c" }, writer)).headers.get("location"), /only\+an\+approver/);
  const ok = await cb({ state, code: "c0de" }, owner);
  assert.equal(ok.status, 302);
  assert.equal(ok.headers.get("location"), "/studio?oauth=ok&channel=threads#channels");
  assert.match((await cb({ state, code: "c0de" }, owner)).headers.get("location"), /unknown\+or\+used/, "a state works once");
  const stored = storedToken(d.sql, "threads");
  assert.match(stored.access_token, /^enc1:/, "sealed at rest");
  assert.ok(!stored.access_token.includes("LONG-TOKEN"));
  const acct = await accountOf(e, "threads", { stored: { access_token: "LONG-TOKEN" }, connection: { account_id: "42" } });
  assert.deepEqual([acct.access_token, acct.user_id], ["LONG-TOKEN", "42"]);
  const conns = await (await handle(req("/api/studio/connections", { token: owner }), e, o)).json();
  assert.deepEqual([conns.channels.threads.connected, conns.channels.threads.via, conns.channels.threads.account_name, conns.can_connect], [true, "oauth", "@xauusd-ai-cta", true]);
  assert.equal(conns.role, "approver", "the page can say who is signed in and as what");
  assert.equal(typeof conns.who, "string");
  assert.equal(conns.channels.x.app_configured, false);
  const text = JSON.stringify(conns);
  for (const secret of ["LONG-TOKEN", "SHORT-TOKEN", "APPSECRET", KEY, "enc1:"]) assert.ok(!text.includes(secret), `never ${secret}`);
  const check = await (await post("/api/studio/connect/check", { channel: "threads" }, owner)).json();
  assert.deepEqual(check.check, { id: "42", name: "@xauusd-ai-cta" });
  assert.equal((await post("/api/studio/connect/disconnect", { channel: "threads" }, owner)).status, 200);
  assert.equal(storedToken(d.sql, "threads"), null);
});


test("entered in the studio (owner 2026-11-17): Set up app, Paste token, Set bot; sealed, checked first, approver only, never echoed", async () => {
  resetKeyCacheForTests();
  const KEY = Buffer.alloc(32, 7).toString("base64");
  const owner = await jwt({ email: "owner@example.com" });
  const writer = await jwt({ email: "writer@example.com" });
  const provider = async (url, init) => {
    const u = String(url);
    if (u.includes("cloudflareaccess.com")) return certsFetch(url, init);
    if (u.startsWith("https://graph.threads.net/v1.0/me")) return new URL(u).searchParams.get("access_token") === "PASTED-TOKEN-123456" ? Response.json({ id: "77", username: "cta" }) : Response.json({ error: { message: "Invalid OAuth access token" } }, { status: 400 });
    if (u.startsWith("https://api.telegram.org/botBOT:TOKEN-abcdef/getMe")) return Response.json({ ok: true, result: { id: 5, username: "cta_bot" } });
    if (u.startsWith("https://api.telegram.org/botBOT:TOKEN-abcdef/getChat?")) return Response.json({ ok: true, result: { title: "CTA" } });
    if (u.startsWith("https://api.telegram.org/botBOT:TOKEN-abcdef/getChatMember")) return Response.json({ ok: true, result: { status: "administrator", can_post_messages: true } });
    return Response.json({ error: "unexpected " + u }, { status: 500 });
  };
  const o = { fetchImpl: provider, now: NOW };

  // Without the token key nothing is stored (never in the clear).
  const bare = env({ CONTENT_CHANNELS: "threads,x,telegram", STUDIO_APPROVERS: "owner@example.com" });
  const postBare = (p, body, token) => handle(req(p, { token, method: "POST", body }), bare.env, o);
  assert.equal((await postBare("/api/studio/connect/app", { channel: "x", app_id: "client-id-1", app_secret: "client-secret-xyz" }, owner)).status, 409);

  const { env: e, d } = env({ CONTENT_CHANNELS: "threads,x,telegram", TOKEN_ENC_KEY: KEY, STUDIO_APPROVERS: "owner@example.com" });
  const post = (p, body, token) => handle(req(p, { token, method: "POST", body }), e, o);
  assert.equal((await post("/api/studio/connect/app", { channel: "x", app_id: "client-id-1", app_secret: "client-secret-xyz" }, writer)).status, 403, "an editor never sets an app");
  assert.equal((await handle(req("/api/studio/connect/app", { token: owner }), e, o)).status, 405, "POST only");
  // Set up app → Connect works with the app entered in the studio.
  const app = await (await post("/api/studio/connect/app", { channel: "x", app_id: "client-id-1", app_secret: "client-secret-xyz" }, owner)).json();
  assert.deepEqual([app.ok, app.hint], [true, "…id-1"]);
  assert.match(credsOf(d.sql, { channel: "x", kind: "app" }), /^enc1:/, "sealed at rest");
  const start = await (await post("/api/studio/connect/start", { channel: "x" }, owner)).json();
  assert.equal(new URL(start.url).searchParams.get("client_id"), "client-id-1");
  // Paste token: checked with the provider first; a bad one is never stored.
  assert.equal((await post("/api/studio/connect/token", { channel: "threads", access_token: "WRONG-TOKEN-0000" }, owner)).status, 400);
  assert.equal(credsOf(d.sql, { channel: "threads", kind: "manual" }), null);
  const pasted = await (await post("/api/studio/connect/token", { channel: "threads", access_token: "PASTED-TOKEN-123456" }, owner)).json();
  assert.deepEqual([pasted.ok, pasted.hint, pasted.check.name], [true, "…3456", "@cta"]);
  const acct = await accountFor(e, "threads");
  assert.deepEqual([acct.access_token, acct.user_id], ["PASTED-TOKEN-123456", "77"], "the account id comes from the provider");
  // Set bot (Telegram): the bot must be able to post.
  const bot = await (await post("/api/studio/connect/token", { channel: "telegram", bot_token: "BOT:TOKEN-abcdef", chat_id: "@cta_channel" }, owner)).json();
  assert.deepEqual([bot.ok, bot.check.can_post], [true, true]);
  // The page sees what is set, never a secret.
  const conns = await (await handle(req("/api/studio/connections", { token: owner }), e, o)).json();
  assert.deepEqual([conns.channels.x.app_configured, conns.channels.x.app_source, conns.channels.x.app_hint], [true, "studio", "…id-1"]);
  assert.deepEqual([conns.channels.threads.connected, conns.channels.threads.via, conns.channels.telegram.connected], [true, "studio", true]);
  const text = JSON.stringify(conns) + JSON.stringify(app) + JSON.stringify(pasted) + JSON.stringify(bot);
  for (const secret of ["client-secret-xyz", "PASTED-TOKEN-123456", "BOT:TOKEN-abcdef", KEY, "enc1:"]) assert.ok(!text.includes(secret), `never ${secret}`);
  // Disconnect deletes the pasted token; Remove app deletes the app.
  assert.equal((await post("/api/studio/connect/disconnect", { channel: "threads" }, owner)).status, 200);
  assert.equal(credsOf(d.sql, { channel: "threads", kind: "manual" }), null);
  assert.equal(await accountFor(e, "threads"), null);
  assert.equal((await post("/api/studio/connect/app", { channel: "x", clear: true }, owner)).status, 200);
  assert.equal(credsOf(d.sql, { channel: "x", kind: "app" }), null);
});

test("publishing per channel (owner 2026-11-17: Telegram first, the others after it works): PUBLISH_CHANNELS names them; unset publishes nothing", async () => {
  const { publishChannels, publishesTo } = await import("../src/app.mjs");
  assert.deepEqual(publishChannels({ CONTENT_PUBLISH: "on" }), [], "on without a list: no channel (fail closed)");
  assert.deepEqual(publishChannels({ CONTENT_PUBLISH: "off", PUBLISH_CHANNELS: "telegram" }), [], "off wins");
  assert.deepEqual(publishChannels({ CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: " telegram , nope ,x" }), ["telegram", "x"], "unknown names dropped");
  assert.equal(publishesTo({ CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "telegram" }, "threads"), false);
  const { env: e, d } = env({ CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "telegram", TELEGRAM_BOT_TOKEN: "123:SECRET", TELEGRAM_CHAT_ID: "@xauusd_ai_cta", X_ACCESS_TOKEN: "XSECRET" });
  addDrafts(d.sql, [{ id: "x1", channel: "x", kind: "daily_recap", text: "Education only. Not financial advice.", status: "pending" }]);
  decideDraft(d.sql, { id: "x1", decision: "approve", actor: "owner" });
  const calls = [];
  const r = await publishDraft(e, getDraft(d.sql, "x1"), { fetcher: async (url) => { calls.push(url); return Response.json({}); } });
  assert.deepEqual([r.status, r.held, calls.length], ["approved", "channel_not_publishing", 0], "an approved X draft waits: X is not named yet");
  assert.deepEqual((await (await handle(req("/health"), e, opts)).json()).publish_channels, ["telegram"]);
});

test("Publish now (owner 2026-11-17: approved while publishing was off, then no way out): an approver sends an approved or failed post on a publishing channel", async () => {
  resetKeyCacheForTests();
  const owner = await jwt({ email: "owner@example.com" });
  const writer = await jwt({ email: "writer@example.com" });
  const sent = [];
  let fail = true;
  const fetchImpl = async (url, init) => {
    const u = String(url);
    if (u.includes("cloudflareaccess.com")) return certsFetch(url, init);
    if (u.includes("api.telegram.org/bot123:SECRET/sendMessage")) { sent.push(JSON.parse(init.body)); return fail ? Response.json({ ok: false, description: "Bad Request: chat not found" }, { status: 400 }) : Response.json({ ok: true, result: { message_id: 9 } }); }
    return Response.json({ error: "unexpected " + u }, { status: 500 });
  };
  const o = { fetchImpl, now: NOW };
  const { env: e, d } = env({ CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "telegram", CONTENT_CHANNELS: "telegram,x", STUDIO_APPROVERS: "owner@example.com", TELEGRAM_BOT_TOKEN: "123:SECRET", TELEGRAM_CHAT_ID: "-1001234567890" });
  const text = "Education only. Not financial advice.";
  addDrafts(d.sql, [{ id: "t1", channel: "telegram", kind: "custom", text, status: "pending" }, { id: "x1", channel: "x", kind: "custom", text, status: "pending" }, { id: "t2", channel: "telegram", kind: "custom", text, status: "pending" }]);
  for (const id of ["t1", "x1"]) decideDraft(d.sql, { id, decision: "approve", actor: "owner" }); // approved while publishing was off: waiting
  const post = (body, token) => handle(req("/api/studio/publish-now", { token, method: "POST", body }), e, o);
  assert.equal((await post({ id: "t1" }, writer)).status, 403, "an editor never publishes");
  assert.match((await (await post({ id: "x1" }, owner)).json()).error, /does not publish yet/);
  assert.match((await (await post({ id: "t2" }, owner)).json()).error, /only an approved or failed draft/, "a pending draft is approved first");
  const first = await (await post({ id: "t1" }, owner)).json();
  assert.deepEqual([first.ok, first.status, getDraft(d.sql, "t1").status], [false, "failed", "failed"], "Telegram refused: recorded as failed");
  assert.match(first.error, /chat not found/, "the platform's refusal comes back in the answer, not only HTTP 400");
  fail = false;
  const again = await (await post({ id: "t1" }, owner)).json();
  assert.deepEqual([again.ok, again.status, getDraft(d.sql, "t1").status, getDraft(d.sql, "t1").remote_id], [true, "published", "published", "9"], "tried again: requeued, then sent");
  assert.ok(draftEvents(d.sql, "t1").some((ev) => ev.action === "requeued"), "the retry is in the draft's history");
  assert.equal(sent.length, 2);
  assert.match((await (await post({ id: "t1" }, owner)).json()).error, /only an approved or failed draft/, "never twice");
});

test("Telegram with the card: sendPhoto (multipart) with the caption when it fits, else the photo then the text", async () => {
  const calls = [];
  const fetcher = async (url, init) => { calls.push({ url: String(url), form: init.body instanceof FormData ? init.body : null, json: typeof init.body === "string" ? JSON.parse(init.body) : null }); return Response.json({ ok: true, result: { message_id: calls.length } }); };
  const image = async () => ({ bytes: new Uint8Array([255, 216, 255]), mime: "image/jpeg" });
  const account = { bot_token: "123:SECRET", chat_id: "-1001234567890" };
  const short = await publishTelegram({ account, text: "Education · XAUUSD\nChart by TradingView.", image, fetcher });
  assert.deepEqual([calls.length, /sendPhoto$/.test(calls[0].url), calls[0].form.get("caption"), calls[0].form.get("photo").type, short.remote_id], [1, true, "Education · XAUUSD\nChart by TradingView.", "image/jpeg", "1"]);
  calls.length = 0;
  const long = await publishTelegram({ account, text: "x".repeat(1500), image, fetcher });
  assert.deepEqual([calls.length, /sendPhoto$/.test(calls[0].url), calls[0].form.get("caption"), /sendMessage$/.test(calls[1].url), long.remote_id], [2, true, null, true, "2"], "over 1024: the photo, then the text");
  const dry = await publishTo("telegram", { account, draft: { text: "t", image_url: "https://cta.cryptophys.work/media/0123456789abcdef0123456789abcdef.jpg" }, dryRun: true, media: image });
  assert.match(dry.requests[0].url, /sendPhoto/);
  assert.ok(!JSON.stringify(dry).includes("SECRET"));
  const text = await publishTo("telegram", { account, draft: { text: "t", image_url: null }, dryRun: true });
  assert.match(text.requests[0].url, /sendMessage/, "a text post stays a message");
});

test("Create: the format chosen per channel before the post is made; an edit keeps the post's media", async () => {
  resetKeyCacheForTests();
  const { env: e, d } = env({ CONTENT_CHANNELS: "telegram,x" });
  const person = await jwt({ email: "owner@example.com" });
  const post = (body) => handle(req("/api/studio/compose", { token: person, method: "POST", body }), e, opts);
  const text = "Education · XAUUSD\n\nGold held its range through London.\n\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.\n#XAUUSD";
  assert.equal((await post({ kind: "custom", posts: [{ channel: "x", text, format: "video" }] })).status, 400, "X cannot post a video yet");
  const r = await (await post({ kind: "custom", posts: [{ channel: "telegram", text, format: "image" }] })).json();
  assert.equal(r.ok, true, JSON.stringify(r));
  const made = getDraft(d.sql, r.added[0]);
  assert.deepEqual([made.status, /Chart by TradingView/.test(made.text)], ["needs_image", true]);
  const edited = editDraft(d.sql, { id: made.id, text: made.text.replace("London", "Asia"), actor: "owner@example.com", check: (x) => editCheck(x) });
  assert.equal(edited.status, "needs_image", "an edit keeps the card it was made with");
  const st = await (await handle(req("/api/studio/status", { token: person }), e, opts)).json();
  assert.deepEqual([st.channels.telegram.formats, st.channels.telegram.format], [["text", "image"], "text"], "the Create page's choices and default");
});

test("the queue by channel (owner 2026-11-17): one tab per channel, the status tabs within it", async () => {
  resetKeyCacheForTests();
  const { env: e, d } = env({ CONTENT_CHANNELS: "telegram,x" });
  const text = "Education only. Not financial advice.";
  addDrafts(d.sql, [{ id: "t1", channel: "telegram", kind: "custom", text, status: "pending" }, { id: "t2", channel: "telegram", kind: "custom", text, status: "needs_image" }, { id: "x1", channel: "x", kind: "custom", text, status: "pending" }]);
  assert.deepEqual(listDrafts(d.sql, { channel: "telegram" }).map((x) => x.id).sort(), ["t1", "t2"]);
  assert.deepEqual(listDrafts(d.sql, { channel: "telegram", status: "pending" }).map((x) => x.id), ["t1"]);
  assert.deepEqual(channelStatusCounts(d.sql), { telegram: { pending: 1, needs_image: 1 }, x: { pending: 1 } });
  const person = await jwt({ email: "owner@example.com" });
  const q = await (await handle(req("/api/studio/drafts?channel=x&status=pending", { token: person }), e, opts)).json();
  assert.deepEqual([q.drafts.map((x) => x.id), q.by_channel.telegram.needs_image], [["x1"], 1]);
  const js = readFileSync(new URL("../public/studio/studio.js", import.meta.url), "utf8");
  assert.match(js, /function renderChannelTabs/);
  assert.match(js, /"All channels"/);
});

test("Threads and X with the card (owner 2026-11-17 \"Ok\"): Threads IMAGE from the public card URL; X uploads the card, then posts with its media id", async () => {
  const card = "https://cta.cryptophys.work/media/0123456789abcdef0123456789abcdef.jpg";
  const image = async () => ({ bytes: new Uint8Array([255, 216, 255]), mime: "image/jpeg" });
  // Threads: the container is an IMAGE with the card's URL; a text draft stays TEXT.
  const th = await publishTo("threads", { account: { user_id: "7", access_token: "TSECRET" }, draft: { text: "t", image_url: card }, dryRun: true });
  assert.deepEqual([th.requests[0].params.media_type, th.requests[0].params.image_url], ["IMAGE", card]);
  assert.equal((await publishTo("threads", { account: { user_id: "7", access_token: "TSECRET" }, draft: { text: "t", image_url: null }, dryRun: true })).requests[0].params.media_type, "TEXT");
  assert.ok(!JSON.stringify(th).includes("TSECRET"));
  // X: media upload (multipart, tweet_image), then the post with the media id.
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url: String(url), form: init.body instanceof FormData ? init.body : null, json: typeof init.body === "string" ? JSON.parse(init.body) : null, auth: init.headers?.authorization });
    return String(url).endsWith("/media/upload") ? Response.json({ data: { id: "1880028106020515840" } }) : Response.json({ data: { id: "99" } });
  };
  const r = await publishX({ account: { access_token: "XSECRET" }, text: "Education · XAUUSD\nChart by TradingView.", image, fetcher });
  assert.deepEqual([calls.length, calls[0].url.endsWith("/2/media/upload"), calls[0].form.get("media_category"), calls[0].form.get("media").type], [2, true, "tweet_image", "image/jpeg"]);
  assert.deepEqual([calls[1].json.media.media_ids, r.remote_id], [["1880028106020515840"], "99"]);
  await assert.rejects(publishX({ account: { access_token: "XSECRET" }, text: "t", image, fetcher: async () => Response.json({ title: "Forbidden", detail: "missing media.write" }, { status: 403 }) }), /media upload 403 missing media\.write/);
  const dry = await publishTo("x", { account: { access_token: "XSECRET" }, draft: { text: "t", image_url: card }, dryRun: true, media: image });
  assert.deepEqual(dry.requests.map((q) => q.url.replace(/^https:\/\/api\.x\.com/, "")), ["/2/media/upload", "/2/tweets"]);
  assert.ok(!JSON.stringify(dry).includes("XSECRET"));
});

test("Create → War Room through the studio API (owner 2026-11-18): the source's reading as analysis; an AI Worker without it says so", async () => {
  resetKeyCacheForTests();
  const asked = [];
  const reading = { source: "4h", label: "4H", at: "2026-11-18T16:00:00.000Z", bias: "bullish", analysts: 9, reasons: ["Buyers defended the weekly pivot range."], metrics: ["weekly pivot central range"] };
  const base = env({ CONTENT_CHANNELS: "threads,x" });
  const e = { ...base.env, PROJECTION: { ...base.env.PROJECTION, warroom: async (input) => { asked.push(input); return reading; } } };
  const person = await jwt({ email: "owner@example.com" });
  const t = await (await handle(req("/api/studio/templates?kind=warroom&ref=4h&channels=threads", { token: person }), e, opts)).json();
  assert.deepEqual(asked, [{ source: "4h" }]);
  assert.deepEqual([t.ref, t.options.map((o) => o.ref), t.at], ["4h", ["news", "15m", "1h", "4h", "1d"], reading.at]);
  assert.match(t.texts.threads, /^Education · XAUUSD 4H War Room reading\n\nBias on the 4-hour chart: Bullish \(9 analysts heard\)\./);
  const c = await (await handle(req("/api/studio/check", { token: person, method: "POST", body: { kind: "warroom", channel: "threads", text: t.texts.threads } }), e, opts)).json();
  assert.equal(c.guardian.pass, true, JSON.stringify(c.guardian.failures));
  const old = { ...base.env };
  const n = await (await handle(req("/api/studio/templates?kind=warroom&ref=1d&channels=threads", { token: person }), old, opts)).json();
  assert.deepEqual([n.texts.threads, n.note], [null, "No reading from this source right now (the AI Worker has no War Room reading yet)."]);
  const bad = await (await handle(req("/api/studio/templates?kind=warroom&ref=5m&channels=threads", { token: person }), e, opts)).json();
  assert.equal(bad.ref, "news", "an unknown source reads the news");
});

test("the Agent page's API (owner 2026-11-25, the CTA agent's Checks): a person reads the Threads drafts' checks; nothing changes", async () => {
  resetKeyCacheForTests();
  const { env: e, d } = env();
  addDrafts(d.sql, [
    { id: "th1", channel: "threads", kind: "custom", text: "Education · XAUUSD\n\nGold held its range.\n\nEducational analysis by Cryptophys. Not financial advice.\n#XAUUSD #gold #education", status: "pending" },
    { id: "tg1", channel: "telegram", kind: "custom", text: "Education only. Not financial advice.", status: "pending" }
  ]);
  assert.equal((await handle(req("/api/studio/agent"), e, opts)).status, 403, "behind Access");
  const a = await (await handle(req("/api/studio/agent", { token: await jwt({ email: "owner@example.com" }) }), e, opts)).json();
  assert.deepEqual(a.checks.map((c) => c.id), ["th1"], "Threads only");
  assert.deepEqual([a.channel, a.active, a.channels.filter((c) => c.active).map((c) => c.id)], ["threads", true, ["threads", "instagram", "telegram", "youtube", "tiktok"]]);
  // Telegram is managed now (owner 2026-12-02: "lanjutkan untuk tiktok dan telegram"): its own drafts' checks.
  const tg = await (await handle(req("/api/studio/agent?channel=telegram", { token: await jwt({ email: "owner@example.com" }) }), e, opts)).json();
  assert.deepEqual([tg.channel, tg.active, tg.checks.map((c) => c.id)], ["telegram", true, ["tg1"]]);
  const x = await (await handle(req("/api/studio/agent?channel=x", { token: await jwt({ email: "owner@example.com" }) }), e, opts)).json();
  assert.deepEqual([x.channel, x.active, "checks" in x, "audit" in x], ["x", false, false, false], "a channel the agent does not manage yet: no data");
  assert.equal(a.checks[0].text.endsWith("Not financial advice."), true, "what Threads gets: no hashtag line");
  assert.equal(a.topic_tag, "XAUUSD");
  assert.equal(getDraft(d.sql, "th1").text.endsWith("#education"), true, "the draft itself is unchanged");
});

test("cta-profile's Score now (src/agent/profile.mjs): a person scores Threads and Telegram from their APIs, read only; the Agent page shows it on both tabs", async () => {
  resetKeyCacheForTests();
  const { env: e, d } = env({ THREADS_ACCESS_TOKEN: "th-token", THREADS_USER_ID: "1", TELEGRAM_BOT_TOKEN: "123:abc", TELEGRAM_CHAT_ID: "@cryptophys" });
  const asked = [];
  const fetchImpl = async (url, init) => {
    const u = String(url);
    if (u.startsWith("https://graph.threads.net/") || u.startsWith("https://api.telegram.org/")) {
      asked.push([init?.method ?? "GET", u.replace(/access_token=[^&]+/, "access_token=x")]);
      if (u.startsWith("https://graph.threads.net/v1.0/me?")) return Response.json({ id: "1", username: "cryptophys", name: "Cryptophys", threads_biography: "Gold (XAUUSD) key levels, explained as they form.", threads_profile_picture_url: "https://x/y.jpg", is_verified: false });
      return Response.json({ ok: true, result: { id: -100, title: "Cryptophys", username: "cryptophys", description: "Gold key levels.", pinned_message: false } });
    }
    return certsFetch(url, init);
  };
  const o = { ...opts, fetchImpl };
  const person = await jwt({ email: "owner@example.com", sub: "u1" });
  const post = (body, extra = {}) => handle(req("/api/studio/agent/profile", { method: "POST", body, ...extra }), e, o);
  assert.equal((await post({ channel: "threads" })).status, 403, "behind Access");
  assert.equal((await post({ channel: "threads" }, { token: await jwt({ common_name: "svc.access", sub: "" }) })).status, 403, "never a service token");
  assert.equal((await post({ channel: "x" }, { token: person })).status, 400);
  const before = await (await handle(req("/api/studio/agent", { token: person }), e, o)).json();
  assert.deepEqual(before.profile, { scored: null, can_score: true });
  const r = await (await post({ channel: "threads" }, { token: person })).json();
  assert.equal(r.channels.threads.status, "scored");
  assert.ok(asked.every(([m]) => m === "GET"), "read only");
  const a = await (await handle(req("/api/studio/agent", { token: person }), e, o)).json();
  assert.equal(a.profile.scored.channel, "threads");
  assert.equal(a.profile.scored.score, r.channels.threads.score);
  assert.equal(a.profile.scored.items.find((x) => x.id === "highlights").mode, "n/a");
  // Telegram: not managed by the agent yet, its profile still read and shown.
  await post({ channel: "telegram" }, { token: person });
  const tg = await (await handle(req("/api/studio/agent?channel=telegram", { token: person }), e, o)).json();
  assert.deepEqual([tg.active, tg.profile.scored.channel, tg.profile.scored.items.find((x) => x.id === "pinned_three").earned], [true, "telegram", 0]);
  assert.equal((await post({ channel: "telegram" }, { token: person, origin: "https://evil.example" })).status, 403, "same origin");
  assert.ok(d.sql.exec("SELECT COUNT(*) AS n FROM events WHERE action = 'settings_saved' AND draft_id = 'studio:agent_profile:threads'").toArray()[0].n >= 1, "logged");
});

test("the model's switch (the CTA agent's router): an approver turns it off and on, same origin; the Agent page shows it", async () => {
  resetKeyCacheForTests();
  const { env: e } = env({ REFLECTION_API_KEY: "rk-test" });
  const person = await jwt({ email: "owner@example.com", sub: "u1" });
  const service = await jwt({ common_name: "svc.access", sub: "" });
  const post = (body, extra = {}) => handle(req("/api/studio/agent/model", { method: "POST", body, ...extra }), e, opts);
  const first = await (await handle(req("/api/studio/agent", { token: person }), e, opts)).json();
  // Command's CTA row is the switch (owner 2026-11-27: "usulan saya"); the studio's switch only turns Beam off.
  assert.deepEqual([first.model.enabled, first.model.reason, first.model.connected, first.model.command], [true, null, false, null], "not stopped here; Command not connected yet");
  assert.equal((await post({ enabled: false }, { token: service })).status, 403, "never a service token");
  assert.equal((await post({ enabled: false }, { token: person, origin: "https://evil.example" })).status, 403, "same origin only");
  assert.equal((await post({ enabled: "no" }, { token: person })).status, 400);
  assert.equal((await post({ enabled: false }, { token: person })).status, 200);
  const a = await (await handle(req("/api/studio/agent", { token: person }), e, opts)).json();
  assert.deepEqual([a.model.enabled, a.model.has_key, a.model.reason, a.model.host, a.model.cap_usd], [false, true, "turned off in the studio", "api.reflection.ai", 1]);
  assert.ok(!JSON.stringify(a).includes("rk-test"), "the key never reaches the page");
  await post({ enabled: true }, { token: person });
  assert.equal((await (await handle(req("/api/studio/agent", { token: person }), e, opts)).json()).model.enabled, true);
});

test("the agent's Replies end to end (owner 2026-11-25): the first run starts a 72-hour dry run that sends nothing; then live; the switch stops it", async () => {
  resetKeyCacheForTests();
  const { env: e, d } = env({ AGENT_REPLIES: "on", CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "threads", THREADS_ACCESS_TOKEN: "T", THREADS_USER_ID: "77" });
  const T0 = Date.parse("2026-11-25T06:00:00Z");
  addDrafts(d.sql, [{ id: "p1", channel: "threads", kind: "custom", text: "Education · XAUUSD\n\nGold held its range.\n\nNot financial advice.", status: "pending" }], { now: T0 - 7_200_000 });
  decideDraft(d.sql, { id: "p1", decision: "approve", actor: "owner" }, { now: T0 - 7_100_000 });
  recordPublish(d.sql, { id: "p1", remoteId: "999" }, { now: T0 });
  const sent = [];
  const fetcher = async (url, init) => {
    const u = String(url);
    if (u.includes("/me?")) return Response.json({ id: "77" });
    if (u.includes("/999/replies")) return Response.json({ data: [{ id: "501", text: "should I buy now?", username: "alice", is_reply_owned_by_me: false }] });
    if (u.endsWith("/77/threads")) { sent.push(Object.fromEntries(new URLSearchParams(String(init.body)))); return Response.json({ id: "c9" }); }
    if (u.includes("/c9?")) return Response.json({ status: "FINISHED" });
    if (u.endsWith("/threads_publish")) return Response.json({ id: "r9" });
    throw new Error(`unexpected ${u}`);
  };
  const first = await agentReplies(e, { now: T0, fetcher, sleep: async () => {} });
  assert.equal(first.status, "dry_run");
  assert.deepEqual([first.channels.threads.logged, sent.length], [1, 0], "the dry run logs and sends nothing");
  assert.equal(studioSetting(d.sql, "agent_replies").value.since, new Date(T0).toISOString(), "the dry run starts at the first run");
  const person = await jwt({ email: "owner@example.com", sub: "u1" });
  const page = await (await handle(req("/api/studio/agent", { token: person }), e, opts)).json();
  assert.deepEqual([page.replies.mode, page.replies.recent[0].status, page.replies.recent[0].username], ["dry_run", "dry_run", "alice"]);
  // live after 72 hours (the post still inside the 3-day window): a new reply is answered, the old one is not read again
  const later = T0 + 72 * 3_600_000;
  assert.equal((await agentReplies(e, { now: later, fetcher, sleep: async () => {} })).status, "dry_run", "live waits for the About lede");
  assert.equal((await handle(req("/api/studio/agent/replies", { method: "POST", body: { about_lede_ok: true }, token: person }), e, opts)).status, 200);
  const f2 = async (url, init) => (String(url).includes("/999/replies") ? Response.json({ data: [{ id: "501", text: "should I buy now?", username: "alice" }, { id: "502", text: "sell or hold?", username: "bob" }] }) : fetcher(url, init));
  const live = await agentReplies(e, { now: later, fetcher: f2, sleep: async () => {} });
  assert.deepEqual([live.status, live.channels.threads.answered, sent.length, sent[0].reply_to_id, sent[0].text.endsWith("Not financial advice.")], ["live", 1, 1, "502", true]);
  // the switch: an approver stops it, logged; then nothing runs
  const post = (body, extra = {}) => handle(req("/api/studio/agent/replies", { method: "POST", body, ...extra }), e, opts);
  assert.equal((await post({ enabled: false }, { token: await jwt({ common_name: "svc.access", sub: "" }) })).status, 403);
  assert.equal((await post({ enabled: false }, { token: person })).status, 200);
  assert.equal((await agentReplies(e, { now: later, fetcher: f2 })).status, "off");
  assert.equal((await agentReplies({ ...e, AGENT_REPLIES: "off" }, { now: later, fetcher: f2 })).status, "off", "the var stops it too");
});

test("Replies past a deleted post (2026-11-28): skipped, the others read, logged once per post id, never fetched again", async () => {
  resetKeyCacheForTests();
  const { env: e, d } = env({ AGENT_REPLIES: "on", CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "threads", THREADS_ACCESS_TOKEN: "T", THREADS_USER_ID: "77" });
  const T0 = Date.parse("2026-11-28T06:00:00Z");
  // the deleted post is the newest, so it is read first: before the fix it stopped the run before the other
  for (const [id, remote, at] of [["gone1", "17962433250012216", T0 - 1_800_000], ["live1", "888", T0 - 3_600_000]]) {
    addDrafts(d.sql, [{ id, channel: "threads", kind: "custom", text: "Education · XAUUSD\n\nGold held its range.\n\nNot financial advice.", status: "pending" }], { now: at - 7_200_000 });
    decideDraft(d.sql, { id, decision: "approve", actor: "owner" }, { now: at - 7_100_000 });
    recordPublish(d.sql, { id, remoteId: remote }, { now: at });
  }
  const asked = [];
  const fetcher = async (url) => {
    const u = String(url);
    if (u.includes("/me?")) return Response.json({ id: "77" });
    if (u.includes("/17962433250012216/replies")) { asked.push("gone"); return Response.json({ error: { message: "Unsupported get request. Object with ID '17962433250012216' does not exist", code: 100 } }, { status: 400 }); }
    if (u.includes("/888/replies")) { asked.push("live"); return Response.json({ data: [{ id: "601", text: "🔥", username: "carol" }] }); }
    throw new Error(`unexpected ${u}`);
  };
  const logged = [], log = console.log;
  console.log = (...a) => { if (a[0] === "cta_replies_post_gone") logged.push(JSON.parse(a[1])); else log(...a); };
  try {
    const first = await agentReplies(e, { now: T0, fetcher });
    assert.deepEqual([first.channels.threads.read, first.channels.threads.skipped.post_gone, first.channels.threads.error], [1, 1, undefined], JSON.stringify(first));
    const second = await agentReplies(e, { now: T0 + 15 * 60_000, fetcher });
    assert.equal(second.channels.threads.error, undefined);
    assert.equal(second.channels.threads.skipped.post_gone, undefined, "remembered: not read again");
  } finally { console.log = log; }
  assert.deepEqual(asked, ["gone", "live", "live"], "the deleted post is asked for once");
  assert.deepEqual(logged, [{ channel: "threads", remote_id: "17962433250012216", post_id: "gone1" }], "logged once per post id");
  assert.deepEqual(studioSetting(d.sql, "agent_replies_gone").value.ids, ["threads:17962433250012216"]);
});

test("auto-approve end to end (owner 2026-11-25): a Threads pattern draft goes out by itself 15 minutes after it is ready; an edited one waits", async () => {
  resetKeyCacheForTests();
  const { env: e, d } = env({ CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "threads,telegram", THREADS_ACCESS_TOKEN: "T", THREADS_USER_ID: "77", TELEGRAM_BOT_TOKEN: "B", TELEGRAM_CHAT_ID: "@c" });
  const T0 = Date.parse("2026-11-25T06:00:00Z");
  const text = "Education · Pattern breakout · XAUUSD H1\nFlag\n\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.";
  addDrafts(d.sql, [
    { id: "pattern:a:threads", channel: "threads", kind: "pattern", text, status: "pending" },
    { id: "pattern:b:threads", channel: "threads", kind: "pattern", text, status: "pending" },
    { id: "pattern:a:telegram", channel: "telegram", kind: "pattern", text, status: "pending" },
    { id: "custom:x:threads", channel: "threads", kind: "custom", text, status: "pending" }
  ], { now: T0 });
  const edited = editDraft(d.sql, { id: "pattern:b:threads", text: text.replace("Flag", "Flag (edited)"), actor: "owner@example.com", check: () => ({ guardian: { pass: true, failures: [] } }) }, { now: T0 + 60_000 });
  assert.equal(edited.ok, true, JSON.stringify(edited));
  const posted = [];
  const fetcher = async (url, init) => {
    const u = String(url);
    if (u.includes("/me?")) return Response.json({ id: "77" });
    if (u.endsWith("/77/threads")) { posted.push(Object.fromEntries(new URLSearchParams(String(init.body)))); return Response.json({ id: "c1" }); }
    if (u.includes("/c1?")) return Response.json({ status: "FINISHED" });
    if (u.endsWith("/threads_publish")) return Response.json({ id: "p1" });
    if (u.includes("threads_publishing_limit")) return Response.json({ data: [{ quota_usage: 0, config: { quota_total: 250 } }] });
    throw new Error(`unexpected ${u}`);
  };
  const person = await jwt({ email: "owner@example.com" });
  const queue = await (await handle(req("/api/studio/drafts?status=pending&channel=threads", { token: person }), e, opts)).json();
  assert.equal(queue.drafts.find((x) => x.id === "pattern:a:threads").auto_at, "2026-11-25T06:00:00.000Z", "the queue shows when it goes out by itself: as soon as it is ready");
  assert.equal(queue.drafts.find((x) => x.id === "pattern:b:threads").auto_at, null, "an edited draft waits for a person");
  assert.equal("auto_at" in queue.drafts.find((x) => x.id === "custom:x:threads"), false, "never a custom post");
  assert.equal((await runSchedule(e, { now: T0 - 60_000, fetcher })).auto, undefined, "nothing before it is ready");
  const r = await runSchedule(e, { now: T0 + 60_000, fetcher });
  assert.deepEqual(r.auto.map((x) => [x.id, x.status, x.publish]), [["pattern:a:threads", "approved", "published"]]);
  assert.equal(getDraft(d.sql, "pattern:a:threads").decided_by, "auto-approve");
  assert.equal(posted.length, 1);
  assert.deepEqual([getDraft(d.sql, "pattern:b:threads").status, getDraft(d.sql, "pattern:a:telegram").status, getDraft(d.sql, "custom:x:threads").status], ["pending", "pending", "pending"], "edited, another channel without the rule, a custom post: they wait");
});

test("cta-carousel end to end (owner 2026-12-02: \"Daily, from the D1 close\", \"Auto-approve\"): drafted once at the daily close on Threads, its cards attached, approved by Threads' map rule, published as one carousel", async () => {
  resetKeyCacheForTests();
  const CLOSE = "2026-12-01T22:00:00.000Z";
  const zones = {
    D1: [{ role: "supply", low: 4151.8, high: 4155, metrics: [] }, { role: "demand", low: 4060, high: 4065.5, metrics: [] }],
    H4: [{ role: "supply", low: 4132, high: 4134.2, metrics: [] }, { role: "demand", low: 4092.1, high: 4094, metrics: [] }],
    H1: [{ role: "supply", low: 4124, high: 4125, metrics: [] }, { role: "demand", low: 4101, high: 4104.5, metrics: [] }]
  };
  let reading = { at: "2026-12-01T22:09:00.000Z", price: 4118.4, zones: [], patterns: [], structure: {}, zones_by_chart: zones, closed: { D1: CLOSE, H4: CLOSE, H1: CLOSE } };
  const base = env({ CONTENT_CHANNELS: "threads,telegram", CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "threads", THREADS_ACCESS_TOKEN: "T", THREADS_USER_ID: "77" });
  const e = { ...base.env, PROJECTION: { ...base.env.PROJECTION, analysis: async () => reading } };
  const d = base.d;
  const at = Date.parse("2026-12-01T22:09:30Z");
  const r = await draftAnalysis(e, { now: at });
  const carousels = r.drafts.filter((x) => x.id.startsWith("carousel:"));
  assert.deepEqual(carousels, [{ id: "carousel:D1:20261201T220000Z:threads", status: "needs_image" }], "Threads only, waiting for its cards");
  assert.ok(r.drafts.some((x) => x.id === "levels:D1+H4+H1:20261201T220000Z:threads"), "the map as before");
  const stored = getDraft(d.sql, "carousel:D1:20261201T220000Z:threads");
  assert.equal(stored.slides.length, 8);
  assert.match(stored.slides[2].card_text, /^Education · XAUUSD key-level map · D1 \+ H4 \+ H1 close/);
  assert.equal(stored.overlay.chart, "D1");
  // once per close
  assert.deepEqual((await draftAnalysis(e, { now: at + 60_000 })).drafts.filter((x) => x.id.startsWith("carousel:")), []);
  // no D1 close in the run: none
  reading = { ...reading, closed: { ...reading.closed, D1: "2026-11-30T22:00:00.000Z" }, at: "2026-12-01T23:09:00.000Z" };
  const later = await draftAnalysis(e, { now: Date.parse("2026-12-01T23:09:30Z") });
  assert.equal(later.drafts.filter((x) => x.id.startsWith("carousel:")).length, 0);
  // its cards: one per slide, the chart slide from the map's card
  const jpeg = (n) => { const b = new Uint8Array(30_000 + n); b[0] = 0xff; b[1] = 0xd8; return b; };
  const asked = [];
  const rendered = await renderImages(e, { launch: () => ({}), now: at + 120_000, render: async () => jpeg(0), renderMovie: async () => { throw new Error("no video"); },
    renderSlides: async (draft) => { asked.push(draft.id); return draft.slides.map((x, i) => ({ bytes: jpeg(i), alt: x.alt })); } });
  assert.deepEqual(asked, ["carousel:D1:20261201T220000Z:threads"]);
  assert.deepEqual(rendered.rendered.find((x) => x.id === stored.id), { id: stored.id, status: "pending", cards: 8 });
  const ready = getDraft(d.sql, stored.id);
  assert.ok(ready.slides.every((x) => /^https:\/\/cta\.cryptophys\.work\/media\/[0-9a-f]{32}\.jpg$/.test(x.image_url)));
  // Threads' Key-level map rule approves it (the default), then one carousel goes out.
  const log = [];
  let n = 500;
  const fetcher = async (url, init) => {
    const u = String(url), m = init?.method ?? "GET";
    const body = init?.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : null;
    log.push({ m, u, body });
    if (u.includes("/me?")) return Response.json({ id: "77" });
    if (m === "POST" && u.endsWith("/77/threads")) { const id = String(n++); log.at(-1).id = id; return Response.json({ id }); }
    if (u.endsWith("/threads_publish")) return Response.json({ id: "post-1" });
    return Response.json({ status: "FINISHED" });
  };
  const run = await runSchedule(e, { now: at + 180_000, fetcher });
  const mine = run.auto.find((x) => x.id === stored.id);
  assert.deepEqual([mine.status, mine.publish], ["approved", "published"]);
  assert.equal(getDraft(d.sql, stored.id).decided_by, "auto-approve");
  const creates = log.filter((x) => x.m === "POST" && x.u.endsWith("/77/threads") && x.body?.is_carousel_item === "true");
  assert.deepEqual(creates.map((x) => x.body.image_url), ready.slides.map((x) => x.image_url), "every card, in order");
  const carousel = log.find((x) => x.body?.media_type === "CAROUSEL");
  assert.equal(carousel.body.children.split(",").length, 8);
  assert.equal(log.filter((x) => x.u.endsWith("/threads_publish") && x.body?.creation_id === carousel.id).length, 1, "one publish, of the carousel container");
  assert.ok(!log.some((x) => x.u.endsWith("/threads_publish") && creates.some((c) => c.id === x.body?.creation_id)), "never an item alone");
  assert.equal(getDraft(d.sql, stored.id).status, "published");
  // a card is public once its draft is published
  const path = new URL(ready.slides[4].image_url).pathname;
  assert.equal((await handle(new Request(`https://cta.cryptophys.work${path}`), e, opts)).status, 200);
});

test("cta-story end to end (owner 2026-12-02: \"Instagram stories, daily\", \"Auto-approve both\"): drafted once at the daily close on Instagram, its frames attached, approved by Instagram's story rule by default, published frame by frame, never in the Archive", async () => {
  resetKeyCacheForTests();
  const CLOSE = "2026-12-01T22:00:00.000Z";
  const zones = { D1: [{ role: "supply", low: 4151.8, high: 4155, metrics: [] }, { role: "demand", low: 4060, high: 4065.5, metrics: [] }], H4: [{ role: "supply", low: 4132, high: 4134.2, metrics: [] }], H1: [{ role: "demand", low: 4101, high: 4104.5, metrics: [] }] };
  const reading = { at: "2026-12-01T22:09:00.000Z", price: 4118.4, zones: [], patterns: [], structure: {}, zones_by_chart: zones, closed: { D1: CLOSE, H4: CLOSE, H1: CLOSE } };
  const base = env({ CONTENT_CHANNELS: "threads,instagram", CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "instagram", INSTAGRAM_ACCESS_TOKEN: "IGAAtoken", INSTAGRAM_USER_ID: "9" });
  const e = { ...base.env, PROJECTION: { ...base.env.PROJECTION, analysis: async () => reading } };
  const d = base.d;
  const at = Date.parse("2026-12-01T22:09:30Z");
  const r = await draftAnalysis(e, { now: at });
  assert.deepEqual(r.drafts.filter((x) => x.id.startsWith("story:")), [{ id: "story:D1:20261201T220000Z:instagram", status: "needs_image" }], "Instagram only");
  assert.deepEqual((await draftAnalysis(e, { now: at + 60_000 })).drafts.filter((x) => x.id.startsWith("story:")), [], "once per close");
  const jpeg = (n) => { const b = new Uint8Array(30_000 + n); b[0] = 0xff; b[1] = 0xd8; return b; };
  const rendered = await renderImages(e, { launch: () => ({}), now: at + 120_000, limit: 10, render: async () => jpeg(0), renderMovie: async () => { throw new Error("no video"); }, renderSlides: async (draft) => draft.slides.map((x, i) => ({ bytes: jpeg(i), alt: x.alt })) });
  assert.deepEqual(rendered.rendered.find((x) => x.id.startsWith("story:")), { id: "story:D1:20261201T220000Z:instagram", status: "pending", cards: 5 });
  const log = [];
  let n = 800;
  const fetcher = async (url, init) => {
    const u = String(url), m = init?.method ?? "GET";
    const body = init?.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : null;
    log.push({ m, u, body });
    if (u.includes("/me?")) return Response.json({ user_id: "9" });
    if (m === "POST" && u.endsWith("/9/media")) return Response.json({ id: String(n++) });
    if (u.endsWith("/media_publish")) return Response.json({ id: `story-${body.creation_id}` });
    return Response.json({ status_code: "FINISHED" });
  };
  const run = await runSchedule(e, { now: at + 180_000, fetcher });
  const mine = run.auto.find((x) => x.id.startsWith("story:"));
  assert.deepEqual([mine.status, mine.publish], ["approved", "published"], "Instagram's default: the story rule");
  assert.ok(!run.auto.some((x) => x.id.startsWith("levels:") && x.id.endsWith(":instagram")), "Instagram's map is not auto-approved by the story rule");
  assert.ok(!run.auto.some((x) => x.id.startsWith("carousel:") && x.id.endsWith(":instagram")), "Instagram's carousel (E3) waits for a person");
  const stories = log.filter((x) => x.m === "POST" && x.u.endsWith("/9/media"));
  assert.deepEqual(stories.map((x) => x.body.media_type), ["STORIES", "STORIES", "STORIES", "STORIES", "STORIES"]);
  assert.equal(log.filter((x) => x.u.endsWith("/media_publish")).length, 5);
  const pub = getDraft(d.sql, "story:D1:20261201T220000Z:instagram");
  assert.deepEqual([pub.status, pub.remote_id], ["published", "story-800"]);
  const archive = await (await handle(req("/api/public/archive"), e, opts)).json();
  assert.ok(!archive.posts.some((p) => p.id.startsWith("story:")), "a story is not in the Archive (24 hours on Instagram)");
});

test("a story that fails at frame 3 keeps frames 1 and 2 as live; a person's retry sends frames 3 to 5 only (orchestrator review of #127)", async () => {
  resetKeyCacheForTests();
  const { env: e, d } = env({ CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "instagram", INSTAGRAM_ACCESS_TOKEN: "IGAAtoken", INSTAGRAM_USER_ID: "9" });
  const T0 = Date.parse("2026-12-01T22:10:00Z");
  const frame = (i) => ({ title: `Frame ${i}`, body: ["Education. Not financial advice."], image_url: `https://cta.cryptophys.work/media/${i.toString(16).padStart(32, "0")}.jpg` });
  addDrafts(d.sql, [{ id: "story:D1:x:instagram", kind: "story", channel: "instagram", text: "Education · XAUUSD story\n\nChart by TradingView.\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.", image_url: frame(1).image_url, slides: [1, 2, 3, 4, 5].map(frame), status: "approved" }], { now: T0 });
  let failOn = "c3";
  const sent = [];
  let n = 1;
  const fetcher = async (url, init) => {
    const u = String(url), m = init?.method ?? "GET";
    const body = init?.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : null;
    if (u.includes("/me?")) return Response.json({ user_id: "9" });
    if (m === "POST" && u.endsWith("/9/media")) { sent.push(body.image_url); return Response.json({ id: `c${n++}` }); }
    if (u.endsWith("/media_publish")) return body.creation_id === failOn ? Response.json({ error: { message: "temporarily blocked", code: 4 } }, { status: 400 }) : Response.json({ id: `s-${body.creation_id}` });
    return Response.json({ status_code: "FINISHED" });
  };
  const r1 = await publishDraft(e, getDraft(d.sql, "story:D1:x:instagram"), { now: T0 + 60_000, fetcher, slot: true });
  assert.equal(r1.status, "failed");
  const failed = getDraft(d.sql, "story:D1:x:instagram");
  assert.deepEqual(failed.slides.map((x) => x.published_id ?? null), ["s-c1", "s-c2", null, null, null]);
  assert.match(failed.error, /instagram story 3 of 5 publish \(2 published before\)/);
  // a person's Publish now: back to approved, then published from frame 3
  assert.equal(requeueFailed(d.sql, { id: "story:D1:x:instagram", actor: "owner@example.com" }, { now: T0 + 120_000 }), true);
  failOn = null; sent.length = 0;
  // code 4 started Instagram's backoff (src/ig-budget.mjs): held, nothing sent, until it ends
  const held = await publishDraft(e, getDraft(d.sql, "story:D1:x:instagram"), { now: T0 + 180_000, fetcher, slot: true });
  assert.equal(held.held, "ig_backoff");
  assert.equal(sent.length, 0);
  saveStudioSetting(d.sql, { key: "ig_backoff", value: { until: new Date(T0 + 200_000).toISOString() }, actor: "test" }, { now: T0 + 200_000 }); // the backoff has ended
  const r2 = await publishDraft(e, getDraft(d.sql, "story:D1:x:instagram"), { now: T0 + 240_000, fetcher, slot: true });
  assert.equal(r2.status, "published");
  assert.deepEqual(sent, [3, 4, 5].map((i) => frame(i).image_url), "frames 1 and 2 are not sent again");
  assert.equal(getDraft(d.sql, "story:D1:x:instagram").remote_id, "s-c1", "the story's id is its first frame's");
});

test("cta-repurpose end to end (owner 2026-12-02: \"Weekly review series\", \"Auto-approve both\"): Tuesday 12:00 WIB, last week's patterns on Threads from our own record, once, approved by Threads' Daily recap rule", async () => {
  resetKeyCacheForTests();
  const base = env({ CONTENT_CHANNELS: "threads,telegram", CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "threads", THREADS_ACCESS_TOKEN: "T", THREADS_USER_ID: "77" });
  const reading = { at: "2026-12-08T05:09:00.000Z", price: 4118.4, zones: [], patterns: [], structure: {} };
  const e = { ...base.env, PROJECTION: { ...base.env.PROJECTION, analysis: async () => reading } };
  const d = base.d;
  const text = "Education · Pattern breakout · XAUUSD H1\nFlag\n\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.";
  addDrafts(d.sql, [
    { id: "pattern:H1:wedge_rising:confirmed:1:2:threads", channel: "threads", kind: "pattern", text, status: "approved" },
    { id: "pattern:H4:flag:confirmed:3:4:threads", channel: "threads", kind: "pattern", text, status: "approved" }
  ], { now: Date.parse("2026-12-02T03:00:00Z") });
  for (const [id, t] of [["pattern:H1:wedge_rising:confirmed:1:2:threads", "2026-12-02T03:01:00Z"], ["pattern:H4:flag:confirmed:3:4:threads", "2026-12-03T03:01:00Z"]]) recordPublish(d.sql, { id, remoteId: "r" + id.length }, { now: Date.parse(t) });
  const TUE = Date.parse("2026-12-08T05:09:30Z");
  const r = await draftAnalysis(e, { now: TUE });
  assert.deepEqual(r.review, { part: 1 });
  assert.deepEqual(r.drafts.filter((x) => x.id.startsWith("review:")), [{ id: "review:2026-11-29:1:threads", status: "pending" }], "Threads only");
  assert.match(getDraft(d.sql, "review:2026-11-29:1:threads").text, /2 chart patterns confirmed on gold last week: 1 on H1 and 1 on H4\./);
  assert.deepEqual((await draftAnalysis(e, { now: TUE + 60_000 })).review, { part: 1, skipped: "done_already" });
  assert.equal((await draftAnalysis(e, { now: TUE + 3_600_000 })).review, undefined, "only at 12:00 WIB");
  // Wednesday: fewer than 3 days of recaps kept: nothing to say.
  assert.deepEqual((await draftAnalysis(e, { now: TUE + 86_400_000 })).review, { part: 2, skipped: "nothing_to_say" });
  const fetcher = async (url, init) => {
    const u = String(url);
    if (u.includes("/me?")) return Response.json({ id: "77" });
    if (u.endsWith("/77/threads")) return Response.json({ id: "c1" });
    if (u.endsWith("/threads_publish")) return Response.json({ id: "p1" });
    return Response.json({ status: "FINISHED" });
  };
  const run = await runSchedule(e, { now: TUE + 120_000, fetcher });
  assert.deepEqual(run.auto.filter((x) => x.id.startsWith("review:")).map((x) => [x.id, x.publish]), [["review:2026-11-29:1:threads", "published"]], "Threads' Daily recap rule approves it");
});

test("cta-trends and cta-comment end to end (owner 2026-12-02: \"Build now, off until approved\", \"10/day, no dry run\"): nothing reaches Meta before THREADS_KEYWORD_SEARCH is approved; then the day's posts, one checked comment under one, the studio's view and switch, the connect's permission", async () => {
  resetKeyCacheForTests();
  const AGENTS = { syscall: async (agent, capability) => (capability === "model_router.status" ? { outcome: "succeeded", result: { schema: "model_router.status.v1", system: "cta", state: { state: "on", mode: "free_only" }, global: { paid_off: false } } } : { outcome: "succeeded", result: {} }) };
  const vars = { CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "threads", THREADS_ACCESS_TOKEN: "T", THREADS_USER_ID: "77", REFLECTION_API_KEY: "rk-test", AGENTS, THREADS_APP_ID: "app", THREADS_APP_SECRET: "sec", TOKEN_ENC_KEY: btoa(String.fromCharCode(...new Uint8Array(32).fill(7))) };
  const NOW = Date.parse("2026-12-03T05:30:00Z");
  const calls = [];
  const fetcher = async (url, init) => {
    const u = String(url), m = init?.method ?? "GET", body = init?.body ? (String(init.body).startsWith("{") ? JSON.parse(init.body) : Object.fromEntries(new URLSearchParams(String(init.body)))) : null;
    calls.push({ m, u, body });
    if (u.includes("/keyword_search?")) return Response.json({ data: [
      { id: "501", text: "Gold held its range all week while the dollar moved, which tells you how much the market waits for the data.", username: "goldwatcher", permalink: "https://www.threads.net/@goldwatcher/post/501", timestamp: "2026-12-03T04:00:00+0000" },
      { id: "502", text: "Our own post", username: "cryptophys", timestamp: "2026-12-03T04:00:00+0000" },
      { id: "503", text: "a reply", username: "x", is_reply: true, timestamp: "2026-12-03T04:00:00+0000" }] });
    if (u.startsWith("https://api.reflection.ai/")) return Response.json({ choices: [{ message: { content: "Waiting for the data is often the whole read in a quiet week." } }], usage: { prompt_tokens: 300, completion_tokens: 30 } }, { headers: { "reflection-data-retention": "zero" } });
    if (u.includes("/me?")) return Response.json({ id: "77" });
    if (m === "POST" && u.endsWith("/77/threads")) return Response.json({ id: "cc1" });
    if (u.endsWith("/threads_publish")) return Response.json({ id: "comment-1" });
    return Response.json({ status: "FINISHED" });
  };
  // Before Meta's approval: off, and no call at all.
  const off = env(vars);
  assert.deepEqual(await agentTrends(off.env, { now: NOW, fetcher }), { status: "off", why: "waiting for Meta's approval of threads_keyword_search (THREADS_KEYWORD_SEARCH is not \"approved\")" });
  assert.equal((await agentComments(off.env, { now: NOW, fetcher })).status, "off");
  assert.equal(calls.length, 0, "nothing reaches Meta before the approval");
  const person = await jwt({ email: "owner@example.com", sub: "u1" });
  const start = await (await handle(req("/api/studio/connect/start", { method: "POST", body: { channel: "threads" }, token: person }), off.env, opts)).json();
  assert.ok(start.url, JSON.stringify(start));
  assert.ok(!new URL(start.url).searchParams.get("scope").includes("threads_keyword_search"), "not asked before the approval");
  // Approved.
  const { env: e, d } = env({ ...vars, THREADS_KEYWORD_SEARCH: "approved" });
  connectionsOf(d.sql); // the schema
  d.sql.exec("INSERT INTO connections (channel, account_id, account_name, scopes, connected_at, connected_by) VALUES ('threads', '77', '@cryptophys', NULL, ?, 'owner')", new Date(NOW).toISOString());
  const tr = await agentTrends(e, { now: NOW, fetcher });
  assert.deepEqual(tr.channels.threads, { status: "read", posts: 1, formulas: tr.channels.threads.formulas });
  assert.equal(calls.filter((c) => c.u.includes("/keyword_search?")).length, 3, "the three searches, GET only");
  assert.ok(calls.every((c) => c.m === "GET"));
  saveStudioSetting(d.sql, { key: "agent_replies", value: { about_lede_ok: true }, actor: "owner" });
  const r = await agentComments(e, { now: NOW, fetcher });
  assert.deepEqual([r.status, r.channels.threads.sent], ["ran", 1]);
  const reply = calls.find((c) => c.m === "POST" && c.u.endsWith("/77/threads"));
  assert.equal(reply.body.reply_to_id, "501", "under the other account's post");
  assert.match(reply.body.text, /Not financial advice\.$/);
  assert.equal(recentComments(d.sql)[0].status, "sent");
  // Within the hour's cap and never twice: the next run has nothing left.
  assert.equal((await agentComments(e, { now: NOW + 60_000, fetcher })).channels.threads.sent, 0);
  // The studio: the trends without the posts' text, the comments, and the approver's switch.
  // Read at the test's own clock (sent_today counts the last 24 hours): with the real clock it failed from a day after NOW.
  const a = await (await handle(req("/api/studio/agent", { token: person }), e, { ...opts, now: Math.floor((NOW + 120_000) / 1000) })).json();
  assert.deepEqual([a.trends.mode, a.trends.posts.length, "text" in a.trends.posts[0], a.comments.mode, a.comments.sent_today], ["on", 1, false, "live", 1]);
  const svc = await jwt({ common_name: "svc.access", sub: "" });
  assert.equal((await handle(req("/api/studio/agent/comments", { method: "POST", body: { enabled: false }, token: svc }), e, opts)).status, 403, "never a service token");
  assert.equal((await handle(req("/api/studio/agent/comments", { method: "POST", body: { enabled: false }, token: person }), e, opts)).status, 200);
  assert.equal((await agentComments(e, { now: NOW + 3_600_000, fetcher })).why, "stopped in the studio");
  const startOn = await (await handle(req("/api/studio/connect/start", { method: "POST", body: { channel: "threads" }, token: person }), e, opts)).json();
  assert.ok(startOn.url, JSON.stringify(startOn));
  assert.ok(new URL(startOn.url).searchParams.get("scope").includes("threads_keyword_search"), "asked once approved");
});

test("cta-write end to end (rule 4 amended): the switch, a written post auto-approved and published in the run that wrote it, a failed guard keeps the template, the kill switch", async () => {
  resetKeyCacheForTests();
  const AGENTS = { syscall: async (agent, capability) => (capability === "model_router.status" ? { outcome: "succeeded", result: { schema: "model_router.status.v1", system: "cta", state: { state: "on", mode: "free_only" }, global: { paid_off: false } } } : { outcome: "succeeded", result: {} }) };
  const { env: e, d } = env({ CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "threads", THREADS_ACCESS_TOKEN: "T", THREADS_USER_ID: "77", REFLECTION_API_KEY: "rk-test", AGENTS });
  const T0 = Date.parse("2026-11-25T06:00:00Z");
  const TEMPLATE = "Education · Pattern breakout · XAUUSD H1\nRounding Top · direction down\n\nBreakout line 3570.54\nThe pattern fails if an H1 candle closes back above 3689.87.\nPrice when read: 3555.10 · 12:09 AM UTC\n\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.";
  const GOOD = "Rounding Top, direction down.\n\nThe breakout line is at 3570.54.\nIt fails if an H1 candle closes back above 3689.87.\nPrice when read: 3555.10 at 12:09 AM UTC.";
  addDrafts(d.sql, [
    { id: "pattern:a:threads", channel: "threads", kind: "pattern", text: TEMPLATE, status: "pending" },
    { id: "pattern:b:threads", channel: "threads", kind: "pattern", text: TEMPLATE.replace("Rounding Top", "Double Top"), status: "pending" }
  ], { now: T0 });
  const answers = [GOOD, GOOD.replace("Rounding Top", "Double Top") + " Target 3427.31."];
  const posted = [];
  const fetcher = async (url, init) => {
    const u = String(url);
    if (u.startsWith("https://api.reflection.ai/")) return Response.json({ choices: [{ message: { content: answers.shift() } }], usage: { prompt_tokens: 300, completion_tokens: 60 } }, { headers: { "reflection-data-retention": "zero" } });
    if (u.includes("/me?")) return Response.json({ id: "77" });
    if (u.endsWith("/77/threads")) { posted.push(Object.fromEntries(new URLSearchParams(String(init.body)))); return Response.json({ id: "c1" }); }
    if (u.includes("/c1?")) return Response.json({ status: "FINISHED" });
    if (u.endsWith("/threads_publish")) return Response.json({ id: "p1" });
    if (u.includes("threads_publishing_limit")) return Response.json({ data: [{ quota_usage: 0, config: { quota_total: 250 } }] });
    throw new Error(`unexpected ${u}`);
  };
  const person = await jwt({ email: "owner@example.com", sub: "u1" });
  const post = (path, body, at) => handle(req(path, { method: "POST", body, token: person }), e, { ...opts, now: at / 1000 });
  // off by default: the template stays and nothing is asked of the model
  const a0 = await (await handle(req("/api/studio/agent", { token: person }), e, opts)).json();
  assert.deepEqual([a0.write.mode, a0.write.enabled], ["off", false]);
  assert.equal((await post("/api/studio/agent/write", { enabled: "yes" }, T0)).status, 400);
  assert.equal((await handle(req("/api/studio/agent/write", { token: person }), e, opts)).status, 405, "a known route with the wrong method is 405, not 404");
  assert.equal((await post("/api/studio/agent/write", { enabled: true, kinds: ["custom"] }, T0)).status, 400, "never a custom post");
  assert.equal((await post("/api/studio/agent/model", { enabled: true }, T0)).status, 200);
  assert.equal((await post("/api/studio/agent/write", { enabled: true }, T0)).status, 200);
  assert.equal((await agentWrite(e, { now: T0 + 60_000, fetcher })).status, "off", "still off: About's sentence about the model is not in (about_lede_ok)");
  assert.equal(getDraft(d.sql, "pattern:a:threads").text, TEMPLATE);
  assert.equal((await post("/api/studio/agent/replies", { about_lede_ok: true }, T0)).status, 200);
  // the same run writes first, then approves and publishes at once (window 0, owner 2026-11-25)
  const r = await runSchedule(e, { now: T0 + 5 * 60_000, fetcher });
  assert.deepEqual([r.written.written, r.written.kept], [1, 1], JSON.stringify(r.written));
  assert.deepEqual(r.auto.map((x) => [x.id, x.publish]).sort(), [["pattern:a:threads", "published"], ["pattern:b:threads", "published"]], "the written one and the template kept: both go out in the run that checked them");
  assert.ok(posted.find((p) => p.text?.includes("The breakout line is at 3570.54.")), "the written text went out");
  const a = getDraft(d.sql, "pattern:a:threads"), b = getDraft(d.sql, "pattern:b:threads");
  assert.ok(a.text.startsWith("Education - Pattern breakout - XAUUSD H1\nRounding Top, direction down.\n\nThe breakout line is at 3570.54."), a.text);
  assert.equal(a.guardian.pass, true);
  assert.ok(b.text.startsWith("Education - Pattern breakout - XAUUSD H1\nDouble Top - direction down\n\nBreakout line 3570.54"), "an added number: the template stays (published, humanized)");
  assert.deepEqual(draftEvents(d.sql, "pattern:b:threads").map((x) => x.action).sort(), ["approved", "drafted", "published", "publishing", "write_kept"]);
  assert.match(draftEvents(d.sql, "pattern:b:threads").find((x) => x.action === "write_kept").detail, /number_added/);
  assert.match(draftEvents(d.sql, "pattern:a:threads").find((x) => x.action === "written").detail, /template: Education · Pattern breakout/, "the template is kept in the history");
  assert.equal((await runSchedule(e, { now: T0 + 10 * 60_000, fetcher })).written, undefined, "each draft is tried once");
  assert.deepEqual(r.auto.find((x) => x.id === "pattern:a:threads"), { channel: "threads", id: "pattern:a:threads", kind: "pattern", decided_by: "auto-approve", status: "approved", publish: "published" });
  const page = await (await handle(req("/api/studio/agent", { token: person }), e, { ...opts, now: (T0 + 22 * 60_000) / 1000 })).json();
  assert.equal(page.write.mode, "on");
  assert.deepEqual(page.write.recent.map((x) => x.action).sort(), ["write_kept", "written"]);
  assert.ok(page.model.today.calls >= 2, "each call counts against the model's daily cap");
  // the kill switch: off, and the next fresh draft keeps its template without a model call
  assert.equal((await post("/api/studio/agent/write", { enabled: false }, T0 + 23 * 60_000)).status, 200);
  addDrafts(d.sql, [{ id: "pattern:c:threads", channel: "threads", kind: "pattern", text: TEMPLATE, status: "pending" }], { now: T0 + 24 * 60_000 });
  answers.push("should never be asked");
  await runSchedule(e, { now: T0 + 25 * 60_000, fetcher });
  assert.equal(answers.length, 1, "no model call");
  assert.ok(!draftEvents(d.sql, "pattern:c:threads").some((x) => x.action === "written"), "the template, not a written text");
});

test("the About gate (about_lede_ok): set by an approver only while /about carries the owner's sentence; the event keeps who and when", async () => {
  resetKeyCacheForTests();
  const OLD = "Every post starts as numbers from the Cryptophys system and ends as a short, checked text that a person approved. No post is written freely by a model.";
  assert.ok(readFileSync("public/about.html", "utf8").includes(`<p class="lede">${ABOUT_LEDE}</p>`), "the page carries the owner's sentence (#86)");
  const page = (html) => ({ fetch: async (r) => new URL(r.url).pathname === "/about" ? new Response(html, { status: 200 }) : new Response("x", { status: 404 }) });
  const owner = await jwt({ email: "owner@example.com", sub: "u1" }), viewer = await jwt({ email: "writer@example.com", sub: "u2" });
  const set = (e, token) => handle(req("/api/studio/agent/replies", { method: "POST", body: { about_lede_ok: true }, token }), e, opts);
  const old = env({ STUDIO_APPROVERS: "owner@example.com", ASSETS: page(`<p class="lede">${OLD}</p>`) });
  const r409 = await set(old.env, owner);
  assert.equal(r409.status, 409);
  assert.equal((await r409.json()).error, "lede_not_live");
  assert.equal(studioSetting(old.d.sql, "agent_replies"), null, "nothing saved");
  const live = env({ STUDIO_APPROVERS: "owner@example.com" });
  assert.equal(await aboutLedeLive(live.env, new URL("https://cta.cryptophys.work/")), true);
  assert.equal((await set(live.env, viewer)).status, 403, "not an approver");
  const ok = await set(live.env, owner);
  assert.equal(ok.status, 200);
  const v = studioSetting(live.d.sql, "agent_replies").value;
  assert.deepEqual([v.about_lede_ok, v.about_lede_set_by], [true, "owner@example.com"]);
  assert.ok(Number.isFinite(Date.parse(v.about_lede_set_at)));
  assert.ok(draftEvents(live.d.sql, "studio:agent_replies").some((x) => x.action === "settings_saved" && x.actor === "owner@example.com"), "an event: who and when");
  assert.equal((await handle(req("/api/studio/agent/replies", { method: "POST", body: { about_lede_ok: false }, token: owner }), old.env, opts)).status, 200, "turning it off needs no check");
  const js = readFileSync("public/studio/studio.js", "utf8");
  assert.match(js, /About's sentence about the model is live/);
});

test("one claim before publishing (orchestrator review of #93): two runs publishing one draft at the same moment make exactly one platform call", async () => {
  resetKeyCacheForTests();
  const { env: e, d } = env({ CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "telegram", TELEGRAM_BOT_TOKEN: "123:SECRET", TELEGRAM_CHAT_ID: "@c" });
  addDrafts(d.sql, [{ id: "t1", channel: "telegram", kind: "daily_recap", text: "Education only. Not financial advice.", status: "pending" }]);
  decideDraft(d.sql, { id: "t1", decision: "approve", actor: "owner" });
  let calls = 0;
  const fetcher = async () => { calls++; await new Promise((r) => setTimeout(r, 20)); return Response.json({ ok: true, result: { message_id: 7 } }); };
  const [a, b] = await Promise.all([publishDraft(e, getDraft(d.sql, "t1"), { fetcher }), publishDraft(e, getDraft(d.sql, "t1"), { fetcher })]);
  assert.equal(calls, 1, "exactly one API call");
  assert.ok([a, b].some((x) => x.status === "published") && [a, b].some((x) => x.held === "already_publishing"), JSON.stringify([a, b]));
  assert.equal(getDraft(d.sql, "t1").status, "published");
  assert.deepEqual(draftEvents(d.sql, "t1").filter((x) => x.action === "publishing").length, 1, "one claim");
  // a claim left by a run that died: failed after CLAIM_STALE_MS, for a person to check; never republished by itself
  addDrafts(d.sql, [{ id: "t2", channel: "telegram", kind: "daily_recap", text: "Education only. Not financial advice.", status: "pending" }]);
  decideDraft(d.sql, { id: "t2", decision: "approve", actor: "owner" });
  const T = Date.now();
  assert.equal(claimPublish(d.sql, { id: "t2" }, { now: T }).ok, true);
  assert.deepEqual(claimPublish(d.sql, { id: "t2" }, { now: T + 60_000 }), { ok: false, status: "publishing" }, "never claimed twice");
  assert.deepEqual(failStuckPublishing(d.sql, { now: T + 5 * 60_000 }), [], "a fresh claim stays");
  assert.deepEqual(failStuckPublishing(d.sql, { now: T + 11 * 60_000 }), ["t2"]);
  assert.deepEqual([getDraft(d.sql, "t2").status, getDraft(d.sql, "t2").error], ["failed", STUCK_NOTE]);
  assert.deepEqual(claimPublish(d.sql, { id: "t2" }, { now: T + 12 * 60_000 }), { ok: false, status: "failed" }, "a failed draft is not claimed: a person uses Publish now");
  assert.deepEqual(claimPublish(d.sql, { id: "t1" }, { now: T }), { ok: false, status: "published" }, "a published draft is never claimed");
});


test("the public Archive: one line per post across channels, Telegram only when no other channel has it (owner 2026-11-26)", async () => {
  const { env: e, d } = env({});
  const t = "Education only. Not financial advice.";
  const posts = [
    ["levels:H1:20261125T170000Z:threads", 0], ["levels:H1:20261125T170000Z:telegram", 0],
    ["pattern:H1:rounding_top:confirmed:3690:3575:telegram", 0],
    ["daily:2026-11-24:threads", -60_000], ["daily:2026-11-24:instagram", -30_000],
    ["levels:H1:20261125T160000Z:telegram", -3_600_000], ["levels:H1:20261125T160000Z:threads", -3_590_000]
  ];
  const kind = (id) => (id.startsWith("levels") ? "key_levels" : id.startsWith("pattern") ? "pattern" : "daily_recap");
  addDrafts(d.sql, posts.map(([id]) => ({ id, kind: kind(id), channel: id.split(":").at(-1), text: t, status: "approved" })));
  const at = Date.parse("2026-11-25T17:09:54Z");
  for (const [id, dt] of posts) recordPublish(d.sql, { id, remoteId: "r" }, { now: at + dt });
  const listed = (await (await handle(req("/api/public/archive"), e, opts)).json()).posts.map((p) => [p.id, p.channel]);
  assert.deepEqual(listed, [
    ["pattern:H1:rounding_top:confirmed:3690:3575:telegram", "telegram"],
    ["levels:H1:20261125T170000Z:threads", "threads"],
    ["daily:2026-11-24:instagram", "instagram"],
    ["levels:H1:20261125T160000Z:threads", "threads"]
  ], "Threads + Telegram: the Threads line only; Telegram only: once; Threads + Instagram: once, the newest; newest first (a tie by channel name)");
  assert.equal(new Set(listed.map(([id, ch]) => postKey({ id, channel: ch }))).size, listed.length, "no post twice");
  assert.deepEqual(ARCHIVE_LAST_CHANNELS, ["telegram"]);
  assert.equal(postKey({ id: "manual:2026-11-24:b50daba1:threads", channel: "threads" }), "manual:2026-11-24:b50daba1");
  assert.equal(postKey({ id: "odd", channel: "threads" }), "odd");
});

test("a pattern is posted when it becomes confirmed, not again while it stays so, even as its band moves (owner 2026-11-25)", async () => {
  // 26 Nov: the H1 rising wedge was posted on Threads at 06:09 (3618:3606) and at 07:09 (3622:3620); the bands do not overlap.
  const wedge = (upper, lower) => ({ chart: "H1", pattern: "wedge_rising", name: "Rising Wedge", status: "confirmed", direction: "down", upper, lower, projection: 3580 });
  let reading = { at: "2026-11-26T06:09:00.000Z", price: 3600, zones: [], patterns: [wedge(3618, 3606)], structure: {} };
  const base = env({ CONTENT_CHANNELS: "threads" });
  const e = { ...base.env, PROJECTION: { ...base.env.PROJECTION, analysis: async () => fresh(reading), patterns: async () => patternsFrom(fresh(reading)) } };
  const ids = (r) => r.drafts.map((x) => x.id).filter((x) => x.startsWith("pattern:"));
  const r1 = await draftAnalysis(e, { fast: true, now: Date.parse("2026-11-26T06:09:30Z") });
  assert.deepEqual(ids(r1), ["pattern:H1:wedge_rising:confirmed:3618:3606:threads"], "posted when it is first seen confirmed");
  assert.deepEqual(studioSetting(base.d.sql, PATTERN_SEEN_KEY).value.keys, ["H1:wedge_rising:confirmed"]);
  reading = { ...reading, at: "2026-11-26T07:09:00.000Z", patterns: [wedge(3622, 3620)] };
  assert.deepEqual(ids(await draftAnalysis(e, { fast: true, now: Date.parse("2026-11-26T07:09:30Z") })), [], "the moved band is the same pattern: not again");
  // A failed read (no patterns list) does not reset what was seen; a run without it does, and its return is new.
  reading = { ...reading, at: "2026-11-26T08:09:00.000Z", patterns: undefined };
  await draftAnalysis(e, { fast: true, now: Date.parse("2026-11-26T08:09:30Z") });
  assert.deepEqual(studioSetting(base.d.sql, PATTERN_SEEN_KEY).value.keys, ["H1:wedge_rising:confirmed"]);
  reading = { ...reading, at: "2026-11-26T09:09:00.000Z", patterns: [] };
  await draftAnalysis(e, { fast: true, now: Date.parse("2026-11-26T09:09:30Z") });
  assert.deepEqual(studioSetting(base.d.sql, PATTERN_SEEN_KEY).value.keys, []);
  reading = { ...reading, at: "2026-11-26T10:09:00.000Z", patterns: [wedge(3700, 3690)] };
  // Owner 2026-11-27 ("pastikan tidak duplikasi content", "berlaku juga untuk 1H/4H/1D"): within 16 of its chart's bars,
  // the same name is not posted again even after it was gone; after them, a new post.
  assert.deepEqual(ids(await draftAnalysis(e, { fast: true, now: Date.parse("2026-11-26T10:09:30Z") })), [], "back within 16 H1 bars: not again");
  reading = { ...reading, at: "2026-11-26T22:00:00.000Z", patterns: [] };
  await draftAnalysis(e, { fast: true, now: Date.parse("2026-11-26T22:05:00Z") });
  reading = { ...reading, at: "2026-11-26T22:10:00.000Z", patterns: [wedge(3700, 3690)] };
  assert.deepEqual(ids(await draftAnalysis(e, { fast: true, now: Date.parse("2026-11-26T22:10:00Z") })), ["pattern:H1:wedge_rising:confirmed:3700:3690:threads"], "after the cooldown, gone in between: a new post");
});

test("the public Archive: a pattern posted again before #97 and #100 shows once, as its earliest publish (owner 2026-11-26)", async () => {
  const { env: e, d } = env({});
  const t = "Education only. Not financial advice.";
  const posts = [
    ["pattern:H1:wedge_rising:confirmed:3618:3606:threads", "2026-11-26T06:09:50Z"],
    ["pattern:H1:wedge_rising:confirmed:3622:3620:threads", "2026-11-26T07:09:55Z"],
    ["pattern:H1:broadening_right_angled_descending:confirmed:3600:3483:telegram", "2026-11-25T16:09:54Z"],
    ["pattern:H1:broadening_right_angled_descending:confirmed:3602:3479:telegram", "2026-11-25T17:09:54Z"],
    ["pattern:H1:rounding_top:confirmed:3690:3571:threads", "2026-11-19T01:41:01Z"],
    ["pattern:H1:rounding_top:confirmed:3690:3575:telegram", "2026-11-25T17:09:54Z"],
    ["levels:H1:20261126T070000Z:threads", "2026-11-26T07:09:55Z"],
    ["levels:H1:20261126T060000Z:threads", "2026-11-26T06:09:50Z"]
  ];
  addDrafts(d.sql, posts.map(([id]) => ({ id, kind: id.startsWith("levels") ? "key_levels" : "pattern", channel: id.split(":").at(-1), text: t, status: "approved" })));
  for (const [id, at] of posts) recordPublish(d.sql, { id, remoteId: "r" }, { now: Date.parse(at) });
  const listed = (await (await handle(req("/api/public/archive"), e, opts)).json()).posts.map((p) => p.id);
  assert.deepEqual(listed, [
    "levels:H1:20261126T070000Z:threads",
    "levels:H1:20261126T060000Z:threads",
    "pattern:H1:wedge_rising:confirmed:3618:3606:threads",
    "pattern:H1:rounding_top:confirmed:3690:3575:telegram",
    "pattern:H1:broadening_right_angled_descending:confirmed:3600:3483:telegram",
    "pattern:H1:rounding_top:confirmed:3690:3571:threads"
  ], "the wedge once (06:09), the broadening once (16:09); the rounding top again after 120 H1 bars (5 days); maps untouched");
  // Archive only: the desk keeps every publish.
  assert.equal(getDraft(d.sql, "pattern:H1:wedge_rising:confirmed:3622:3620:threads").status, "published");
  assert.deepEqual(onePatternPost([{ id: "manual:x:threads", published_at: "2026-11-26T00:00:00Z" }]).length, 1);
});

test("the daily recap asks for 2 days and up to 200 rows and drafts the projection's last 24 hours (owner 2026-11-26: \"1.a\")", async () => {
  const now = Date.parse("2026-11-26T22:17:00Z");
  const asked = [];
  const rows = Array.from({ length: 96 }, (_, i) => ({ bar_close: new Date(now - 60_000 - i * 15 * 60_000).toISOString(), stance: "WAIT", bias: "NEUTRAL", session: "london" }));
  const base = env({ CONTENT_CHANNELS: "threads" });
  const e = { ...base.env, PROJECTION: { ...base.env.PROJECTION, recaps: async (input) => { asked.push(input); return { delay_hours: 0, recaps: rows }; } } };
  const { draftDay } = await import("../src/app.mjs");
  const r = await draftDay(e, { now });
  assert.deepEqual(asked, [{ days: 2, limit: 200 }]);
  assert.deepEqual([r.bars, r.window_delay_hours, r.added], [96, 0, ["daily:2026-11-26:threads"]]);
  // The day's summary is kept for the weekly review (cta-repurpose): numbers only, the window's day.
  assert.deepEqual(studioSetting(base.d.sql, "recap_days").value.days, [{ day: "2026-11-26", bars: 96, buy: 0, sell: 0, wait: 96, main_bias: "NEUTRAL", directional_hits: 0, directional_misses: 0 }]);
  // Before xauusd RC1 the RPC still gives 50 rows: nothing is drafted, and the log says the reply was cut.
  const old = { ...base.env, PROJECTION: { ...base.env.PROJECTION, recaps: async () => ({ delay_hours: 0, recaps: rows.slice(0, 50) }) } };
  const c = await draftDay(old, { now });
  assert.deepEqual([c.cut, c.rows, c.added], [true, 50, []]);
});

test("the daily recap's read at the close (material plan M2): analysis() only for a window that ends now; the line only with xauusd's read fields", async () => {
  const now = Date.parse("2026-11-26T22:17:00Z");
  const rows = Array.from({ length: 96 }, (_, i) => ({ bar_close: new Date(now - 60_000 - i * 15 * 60_000).toISOString(), stance: "WAIT", bias: "NEUTRAL", session: "london" }));
  const { draftDay } = await import("../src/app.mjs");
  const run = async (delay, analysis) => {
    const base = env({ CONTENT_CHANNELS: "threads" });
    let reads = 0;
    const e = { ...base.env, PROJECTION: { ...base.env.PROJECTION, recaps: async () => ({ delay_hours: delay, recaps: rows }), analysis: async () => { reads += 1; return analysis; } } };
    const r = await draftDay(e, { now });
    return { reads, text: r.added.length ? getDraft(base.d.sql, r.added[0]).text : null };
  };
  const plain = { price: 3887.6, structure: { D1: { trend: "up" } }, structure_map: { range: { H1: { pd_of_price: "discount" } } } };
  const read = { ...plain, structure: { D1: { trend: "up" }, H1: { trend: "up", swing_dir: "up" } }, structure_map: { range: { H1: { pd_of_price: "discount", pd_pct: 31, location: "discount" } } }, amd: { state: "ACCUMULATION" } };
  const none = await run(0, plain);
  assert.equal(none.reads, 1);
  assert.doesNotMatch(none.text, /At the close/, "no read fields: today's recap");
  const withRead = await run(0, read);
  assert.match(withRead.text, /\nAt the close: H1 swing up, in the discount half \(31% of the range\)\. AMD cycle: accumulation \(a range building\)\.\n/);
  assert.equal(withRead.text.replace(/\nAt the close: [^\n]+/, ""), none.text);
  const late = await run(24, read);
  assert.equal(late.reads, 0, "a delayed window is another day's: no read");
  const failed = await (async () => { const base = env({ CONTENT_CHANNELS: "threads" }); const e = { ...base.env, PROJECTION: { ...base.env.PROJECTION, recaps: async () => ({ delay_hours: 0, recaps: rows }), analysis: async () => { throw new Error("down"); } } }; return draftDay(e, { now }); })();
  assert.equal(failed.added.length, 1, "a failed read only leaves the line out");
});

test("the fast pass's market read (material plan M3): a due pattern draft gets the context line when analysis() carries the read; the card's overlay never sees it", async () => {
  const base = env({ CONTENT_CHANNELS: "threads" });
  const read = { at: "2026-11-27T18:16:00.000Z", price: 3641, zones: [], patterns: [], structure: { H1: { trend: "up", swing_dir: "up", internal_dir: "down" } },
    structure_map: { zones_by_chart: { H1: [{ chart: "H1", type: "Order Block", side: "supply", low: 3648, high: 3652, where: "above", sd_confirmed: true }] }, range: { H1: { pd_pct: 62, location: "premium" } } } };
  const e = { ...base.env, PROJECTION: { ...base.env.PROJECTION, analysis: async () => read,
    patterns: async () => freshValue({ version: "cryptophys.public-patterns.v1", at_close_ms: Date.parse("2026-11-27T18:15:00.000Z"), closed: { M15: Date.parse("2026-11-27T18:15:00Z"), H1: Date.parse("2026-11-27T18:00:00Z"), H4: Date.parse("2026-11-27T16:00:00Z"), D1: Date.parse("2026-11-26T22:00:00Z") },
      patterns: [{ chart: "M15", pattern: "broadening_wedge_descending", name: "Descending Broadening Wedge", chapter: 7, status: "confirmed", direction: "up", upper: 3625.34, lower: 3596.4, projection: 3650.11 }], price: 3640.2, price_at: "2026-11-27T18:15:00.000Z" }) } };
  const r = await draftAnalysis(e, { now: Date.parse("2026-11-27T18:20:00Z"), fast: true });
  assert.equal(r.price_from, "patterns");
  const d = getDraft(base.d.sql, r.added[0]);
  assert.match(d.text, /Measured projection: 3650\.11 \(analysis, not a trade objective\)\.\nContext: price in the premium half of the H1 range \(62%\); the projection sits inside an H1 supply order block\.\nPrice when read: 3640\.20/);
  assert.doesNotMatch(JSON.stringify(d.overlay ?? {}), /3648|3652|sd_confirmed/, "the card draws the pattern's own lines only");
});

test("the guardian once more at publish: a draft approved before a rule existed (the 07:09 gap) fails, the platform is never called", async () => {
  const { env: e, d } = env({ CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "telegram", TELEGRAM_BOT_TOKEN: "123:SECRET", TELEGRAM_CHAT_ID: "@xauusd_ai_cta" });
  const gap = "Education - Pattern breakout - XAUUSD H1\nGap - direction up\n\nBreakout line 3631.57\nThe pattern fails if an H1 candle closes back below 3627.36.\nMeasured projection: 0.00 (analysis, not a trade objective).\nPrice when read: 3662.35 - 7:09 AM UTC\n\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.";
  const now = Date.now();
  addDrafts(d.sql, [{ id: "g1:telegram", channel: "telegram", kind: "pattern", text: "Education only. Not financial advice.", status: "pending" }], { now });
  decideDraft(d.sql, { id: "g1:telegram", decision: "approve", actor: "owner" }, { now });
  d.sql.exec("UPDATE drafts SET text = ? WHERE id = ?", gap, "g1:telegram"); // as approved before the rule
  const calls = [];
  const fetcher = async (url) => { calls.push(url); return Response.json({ ok: true, result: { message_id: 1 } }); };
  const r = await publishDraft(e, getDraft(d.sql, "g1:telegram"), { fetcher, now });
  assert.equal(r.status, "failed");
  assert.deepEqual(calls, [], "no platform call");
  assert.match(getDraft(d.sql, "g1:telegram").error, /guardian refused it at publish: .*projection_not_sane/);
  // put back by a person: refused again
  assert.equal(requeueFailed(d.sql, { id: "g1:telegram", actor: "owner" }, { now }), true);
  assert.equal((await publishDraft(e, getDraft(d.sql, "g1:telegram"), { fetcher, now })).status, "failed");
  assert.deepEqual(calls, []);
});

test("the card of a post the Archive leaves out (the 07:09 gap) is not served", async () => {
  const { env: e, d } = env();
  const gap = "Education - Pattern breakout - XAUUSD H1\nGap - direction up\n\nBreakout line 3631.57\nMeasured projection: 0.00 (analysis, not a trade objective).\nNot financial advice.";
  const ok = "Education - Pattern breakout - XAUUSD H1\nGap - direction up\n\nBreakout line 3631.57\nMeasured projection: 3700.00 (analysis, not a trade objective).\nNot financial advice.";
  const now = Date.now();
  addDrafts(d.sql, [{ id: "g:threads", channel: "threads", kind: "pattern", text: ok, status: "needs_image" }, { id: "h:threads", channel: "threads", kind: "pattern", text: ok, status: "needs_image" }], { now });
  const ids = { g: "a1".repeat(16), h: "b2".repeat(16) };
  for (const [k, mid] of Object.entries(ids)) {
    attachImage(d.sql, { id: `${k}:threads`, mediaId: mid, data: "/9j/AAAA", bytes: 6, imageUrl: `https://cta.cryptophys.work/media/${mid}.jpg` }, { now });
    d.sql.exec("UPDATE drafts SET status = 'published', published_at = ? WHERE id = ?", new Date(now).toISOString(), `${k}:threads`);
  }
  d.sql.exec("UPDATE drafts SET text = ? WHERE id = ?", gap, "g:threads");
  assert.equal((await handle(req(`/media/${ids.g}.jpg`), e, opts)).status, 404);
  assert.equal((await handle(req(`/media/${ids.h}.jpg`), e, opts)).status, 200);
});

test("patterns: the 5-minute pass drafts them at once, the hourly run never; no duplicate as the lines move or the pattern drops out and returns", async () => {
  // Owner 2026-11-27: "jika bisa ditrigger langsung ketika pattern 15m confirmed tanpa menunggu jadwal 1H" and
  // "pastikan tidak duplikasi content".
  const base = env();
  let reading;
  const e = { ...base.env, PROJECTION: { ...base.env.PROJECTION, analysis: async () => fresh(reading), patterns: async () => patternsFrom(fresh(reading)) } };
  const m15 = (upper, lower, extra = {}) => ({ chart: "M15", pattern: "flag", name: "Flag", chapter: 23, status: "confirmed", direction: "up", upper, lower, projection: upper + 2 * (upper - lower), ...extra });
  const h1 = { chart: "H1", pattern: "rectangle", name: "Rectangle", chapter: 40, status: "confirmed", direction: "up", upper: 3640, lower: 3620, projection: 3680 };
  const read = (patterns, at) => ({ at: new Date(at).toISOString(), price: 3662.35, zones: [], patterns, structure: {} });
  const ids = (r) => (r.drafts ?? []).filter((x) => x.id.startsWith("pattern:")).map((x) => x.id);
  const t0 = Date.parse("2026-11-27T09:20:00Z");
  reading = read([m15(3660.5, 3655.2), h1], t0);
  const fast = await draftAnalysis(e, { now: t0, fast: true });
  assert.deepEqual(ids(fast).filter((x) => x.endsWith(":threads")), ["pattern:M15:flag:confirmed:3661:3655:threads", "pattern:H1:rectangle:confirmed:3640:3620:threads"], "the 5-minute pass: every chart");
  assert.equal(fast.charts.join(), "M15,H1,H4,D1");
  const hourly = await draftAnalysis(e, { now: t0 + 49 * 60_000 });
  assert.deepEqual(ids(hourly), [], "what the fast pass posted, the hourly run does not post again");
  // 5 minutes later the lines slid (a new rounded id): not again
  reading = read([m15(3668.2, 3663.9), h1], t0 + 5 * 60_000);
  assert.deepEqual(ids(await draftAnalysis(e, { now: t0 + 5 * 60_000, fast: true })), []);
  // it drops out of one reading, then comes back on new lines within 4 hours: not again (the cooldown)
  reading = read([h1], t0 + 10 * 60_000);
  await draftAnalysis(e, { now: t0 + 10 * 60_000, fast: true });
  reading = read([m15(3690.4, 3686.1), h1], t0 + 15 * 60_000);
  assert.deepEqual(ids(await draftAnalysis(e, { now: t0 + 15 * 60_000, fast: true })), [], "same name and status within 4 hours");
  // after the cooldown, and gone in between: a new post
  const later = t0 + 4 * 3_600_000 + 60_000;
  reading = read([], later - 5 * 60_000);
  await draftAnalysis(e, { now: later - 5 * 60_000, fast: true });
  reading = read([m15(3720.4, 3716.1)], later);
  assert.deepEqual(ids(await draftAnalysis(e, { now: later, fast: true })).filter((x) => x.endsWith(":threads")), ["pattern:M15:flag:confirmed:3720:3716:threads"]);
});

test("live patterns end to end: a published confirmed post, then its bust, is posted as invalidated once on that channel; the hourly recap names both and is skipped when nothing changed", async () => {
  const base = env({ CONTENT_CHANNELS: "threads,telegram,instagram" });
  let reading;
  const e = { ...base.env, PROJECTION: { ...base.env.PROJECTION, analysis: async () => fresh(reading), patterns: async () => patternsFrom(fresh(reading)) } };
  const wedge = (extra = {}) => ({ chart: "H1", pattern: "wedge_rising", name: "Rising Wedge", chapter: 50, status: "confirmed", direction: "down", upper: 3622.4, lower: 3606.1, projection: 3580, ...extra });
  // the H1 close the reading carries (xauusd's analysis().closed), the hour of the reading
  const read = (patterns, t, price = 3600) => ({ at: new Date(t).toISOString(), price, zones: [], patterns, structure: {}, closed: { H1: new Date(Math.floor(t / 3_600_000) * 3_600_000).toISOString() } });
  const t0 = Date.parse("2026-11-27T08:20:00Z");
  reading = read([wedge()], t0);
  const first = await draftAnalysis(e, { now: t0, fast: true });
  assert.deepEqual(first.added.filter((x) => x.startsWith("pattern:")).sort(), ["pattern:H1:wedge_rising:confirmed:3622:3606:instagram", "pattern:H1:wedge_rising:confirmed:3622:3606:telegram", "pattern:H1:wedge_rising:confirmed:3622:3606:threads"]);
  // only the Threads copy went out
  base.d.sql.exec("UPDATE drafts SET status = 'published', published_at = ? WHERE id = ?", new Date(t0).toISOString(), "pattern:H1:wedge_rising:confirmed:3622:3606:threads");
  // the hourly recap at 09:09 lists it as active
  reading = read([wedge()], t0 + 49 * 60_000, 3601);
  const h1 = await draftAnalysis(e, { now: Date.parse("2026-11-27T09:09:30Z") });
  assert.deepEqual(h1.added.filter((x) => x.startsWith("precap:")), ["precap:20261127T09:threads", "precap:20261127T09:telegram"]);
  assert.equal(getDraft(base.d.sql, "precap:20261127T09:threads").status, "pending", "text only, no card");
  assert.match(getDraft(base.d.sql, "precap:20261127T09:telegram").text, /• H1 Rising Wedge · down · breakout 3606\.10 · measured projection 3580\.00/);
  // nothing changed by 10:09: no recap
  reading = read([wedge()], Date.parse("2026-11-27T10:09:00Z"), 3602);
  const h2 = await draftAnalysis(e, { now: Date.parse("2026-11-27T10:09:30Z") });
  assert.deepEqual(h2.added.filter((x) => x.startsWith("precap:")), []);
  assert.equal(h2.recap, "unchanged");
  // 10:20: it busts (a close back above its upper line): the invalidated post, on Threads only (where it went out)
  reading = read([wedge({ status: "busted", direction: "up" })], Date.parse("2026-11-27T10:20:00Z"), 3631.2);
  const bust = await draftAnalysis(e, { now: Date.parse("2026-11-27T10:20:00Z"), fast: true });
  assert.deepEqual(bust.added, ["pinvalid:H1:wedge_rising:3622:3606:threads"], "once, only where the confirmed post went out (Threads), with its card");
  assert.ok(getDraft(base.d.sql, "pinvalid:H1:wedge_rising:3622:3606:threads").overlay?.pattern, "it carries the overlay its card draws");
  assert.match(getDraft(base.d.sql, "pinvalid:H1:wedge_rising:3622:3606:threads").text, /An H1 candle closed back above 3622\.40: the breakout did not hold\./);
  const again = await draftAnalysis(e, { now: Date.parse("2026-11-27T10:25:00Z"), fast: true });
  assert.deepEqual([again.status, again.added ?? []], ["same_close", []], "once: the same closes do no draft work");
  // 11:09: the recap names it as invalidated in the last hour
  reading = read([wedge({ status: "busted", direction: "up" })], Date.parse("2026-11-27T11:09:00Z"), 3633);
  const h3 = await draftAnalysis(e, { now: Date.parse("2026-11-27T11:09:30Z") });
  assert.deepEqual(h3.added.filter((x) => x.startsWith("precap:")), ["precap:20261127T11:threads", "precap:20261127T11:telegram"]);
  assert.match(getDraft(base.d.sql, "precap:20261127T11:threads").text, /Invalidated since the last close:\n• H1 Rising Wedge · closed back above 3622\.40/);
  assert.match(getDraft(base.d.sql, "precap:20261127T09:threads").text, /Invalidated since the last close: none/);
});

test("the 5-minute pattern pass is a switch (on in this deploy): off, the hourly run posts every chart's patterns; on, it leaves them to the 5-minute pass", async () => {
  const { fastPassOn } = await import("../src/app.mjs");
  assert.equal(fastPassOn({}), false);
  assert.equal(fastPassOn({ PATTERN_FAST_PASS: "on" }), true);
  assert.equal(fastPassOn({ PATTERN_FAST_PASS: "yes" }), false);
  const reading = { at: "2026-11-27T09:09:00.000Z", price: 3662.35, zones: [], structure: {}, patterns: [
    { chart: "M15", pattern: "flag", name: "Flag", chapter: 23, status: "confirmed", direction: "up", upper: 3660.5, lower: 3655.2, projection: 3671.1 },
    { chart: "H1", pattern: "rectangle", name: "Rectangle", chapter: 40, status: "confirmed", direction: "up", upper: 3640, lower: 3620, projection: 3680 }] };
  const ids = (r) => r.drafts.map((x) => x.id).filter((x) => x.startsWith("pattern:") && x.endsWith(":threads"));
  const off = env({ CONTENT_CHANNELS: "threads" });
  const eOff = { ...off.env, PROJECTION: { ...off.env.PROJECTION, analysis: async () => fresh(reading), patterns: async () => patternsFrom(fresh(reading)) } };
  assert.deepEqual(ids(await draftAnalysis(eOff, { now: Date.parse("2026-11-27T09:09:30Z") })), ["pattern:M15:flag:confirmed:3661:3655:threads", "pattern:H1:rectangle:confirmed:3640:3620:threads"]);
  const on = env({ CONTENT_CHANNELS: "threads", PATTERN_FAST_PASS: "on" });
  const eOn = { ...on.env, PROJECTION: { ...on.env.PROJECTION, analysis: async () => fresh(reading), patterns: async () => patternsFrom(fresh(reading)) } };
  assert.deepEqual(ids(await draftAnalysis(eOn, { now: Date.parse("2026-11-27T09:09:30Z") })), [], "on: the hourly run leaves the patterns to the 5-minute pass");
  const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  assert.match(src("src/index.mjs"), /if \(!fastPassOn\(env\) \|\| !analysisRunDue\(at\)\) return;/, "the pattern cron reads xauusd only while the switch is on and gold trades");
  assert.match(src("wrangler.jsonc"), /"PATTERN_FAST_PASS": "on"/, "on since xauusd's patterns() (#654) is live");
});

test("the 5-minute pass reads xauusd's patterns(); with a price, analysis() only at a close where a draft is due (the market read, material plan M3); unchanged closes do no draft work; a reached projection is not posted; without a price, analysis() only when a draft is due", async () => {
  // Owner 2026-11-27: "pattern confirmed 15m dicek tiap 15m dan langsung dipost ketika muncul confirmed sehingga info
  // ketinggalan atau expired ini bisa dieliminasi"; orchestrator: patterns() (xauusd #654), skip on the per-chart closes.
  const base = env({ CONTENT_CHANNELS: "threads,telegram" });
  const calls = { analysis: 0, patterns: [] };
  let value;
  const e = { ...base.env, PROJECTION: { ...base.env.PROJECTION,
    analysis: async () => { calls.analysis += 1; return { at: "2026-11-27T19:04:00.000Z", price: 3640, zones: [], patterns: [] }; },
    patterns: async (input) => { calls.patterns.push(input ?? null); return freshValue(value); } } };
  const wedge = { chart: "M15", pattern: "broadening_wedge_descending", name: "Descending Broadening Wedge", chapter: 7, status: "confirmed", direction: "up", upper: 3625.34, lower: 3596.4, projection: 3650.11 };
  const close = (t, extra = {}) => ({ version: "cryptophys.public-patterns.v1", at_close_ms: Date.parse(t), closed: { M15: Date.parse(t), H1: Date.parse("2026-11-27T18:00:00Z"), H4: Date.parse("2026-11-27T16:00:00Z"), D1: Date.parse("2026-11-26T22:00:00Z") }, patterns: [wedge], price: 3640.2, price_at: t, ...extra });
  // a new M15 close with a new confirmed pattern and a price: posted, no analysis()
  value = close("2026-11-27T18:15:00.000Z");
  value = { ...value, price_at: Date.parse("2026-11-27T18:15:00.000Z") }; // xauusd sends ms
  const r1 = await draftAnalysis(e, { now: Date.parse("2026-11-27T18:20:00Z"), fast: true });
  assert.deepEqual(r1.added.sort(), ["pattern:M15:broadening_wedge_descending:confirmed:3625:3596:telegram", "pattern:M15:broadening_wedge_descending:confirmed:3625:3596:threads"]);
  assert.match(getDraft(base.d.sql, "pattern:M15:broadening_wedge_descending:confirmed:3625:3596:telegram").text, /Price when read: 3640\.20 · 6:15 PM UTC/);
  assert.equal(r1.price_from, "patterns");
  assert.equal(calls.analysis, 1, "a draft due: one analysis() for the market read; the price stays patterns()' own");
  // the same closes: no draft work
  const r2 = await draftAnalysis(e, { now: Date.parse("2026-11-27T18:25:00Z"), fast: true });
  assert.deepEqual([r2.status, r2.added], ["same_close", undefined]);
  assert.deepEqual(calls.patterns.at(-1), {}, "the whole value every time; the closes per chart decide");
  // a late H1 series rewrote one chart's close under the same at_close_ms: read again (sinceCloseMs would have hidden it)
  value = { ...close("2026-11-27T18:15:00.000Z"), closed: { ...close("2026-11-27T18:15:00.000Z").closed, H1: Date.parse("2026-11-27T18:00:30Z") }, patterns: [wedge, { ...wedge, chart: "H1", pattern: "rectangle", name: "Rectangle", upper: 3700, lower: 3690, projection: 3720 }] };
  const r3 = await draftAnalysis(e, { now: Date.parse("2026-11-27T18:26:00Z"), fast: true });
  assert.deepEqual([r3.status, r3.added.sort()], ["read", ["pattern:H1:rectangle:confirmed:3700:3690:telegram", "pattern:H1:rectangle:confirmed:3700:3690:threads"]]);
  // the next close: a new pattern whose projection the price already reached is not posted (#116)
  value = close("2026-11-27T18:30:00.000Z", { patterns: [wedge, { ...wedge, chart: "M15", pattern: "flag", name: "Flag", upper: 3610, lower: 3600, projection: 3630 }, { ...wedge, chart: "H1", pattern: "rectangle", name: "Rectangle", upper: 3700, lower: 3690, projection: 3720 }], price: 3640.2 });
  const r4 = await draftAnalysis(e, { now: Date.parse("2026-11-27T18:35:00Z"), fast: true });
  assert.deepEqual(r4.added, []);
  assert.deepEqual(r4.dropped.map((x) => x.reason), ["projection_reached", "projection_reached"]);
  assert.equal(calls.analysis, 3, "one read at each close with a draft due (r1, r3, r4), none at the unchanged close");
  calls.analysis = 0;
  // no price in the reading: analysis() only when a draft is due
  value = close("2026-11-27T18:45:00.000Z", { price: undefined, price_at: undefined });
  const r5 = await draftAnalysis(e, { now: Date.parse("2026-11-27T18:50:00Z"), fast: true });
  assert.deepEqual([r5.added, r5.price_from, calls.analysis], [[], null, 0], "nothing new: no analysis()");
  value = close("2026-11-27T19:00:00.000Z", { price: undefined, price_at: undefined, patterns: [wedge, { ...wedge, pattern: "pennant", name: "Pennant", upper: 3660, lower: 3650, projection: 3690 }] });
  const logs = [], log = console.log;
  console.log = (...a) => { logs.push(a.join(" ")); };
  let r6;
  try { r6 = await draftAnalysis(e, { now: Date.parse("2026-11-27T19:05:00Z"), fast: true }); } finally { console.log = log; }
  assert.equal(logs.filter((l) => l.startsWith("cta_fast_pass_price_fallback")).length, 1, "one fallback line per run that used it");
  assert.deepEqual([r6.price_from, calls.analysis], ["analysis", 1], "a draft due: one analysis() for its price");
  assert.match(getDraft(base.d.sql, "pattern:M15:pennant:confirmed:3660:3650:threads").text, /Price when read: 3640\.00/);
});

test("the pattern post is rechecked at publish: a projection the price reached by then is not published (expired, projection_reached_at_publish); one not reached goes out; no price, no recheck", async () => {
  // Owner 2026-11-27: "5m itu mungkin harga sudah bergerak ke target proyeksi"; Threads' slots can be hours later.
  const { env: e0, d } = env({ CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "telegram", TELEGRAM_BOT_TOKEN: "123:SECRET", TELEGRAM_CHAT_ID: "@xauusd_ai_cta" });
  let fresh = { version: "cryptophys.public-patterns.v1", at_close_ms: 1, closed: {}, patterns: [], price: 3652 };
  const calls = { analysis: 0 };
  const e = { ...e0, PROJECTION: { ...e0.PROJECTION, patterns: async () => fresh, analysis: async () => { calls.analysis += 1; return {}; } } };
  const now = Date.now();
  const overlay = { price: 3640, zones: [], pattern: { name: "Flag", chart: "M15", status: "confirmed", direction: "up", upper: 3625.34, lower: 3596.4, projection: 3650.11 } };
  const text = "Education · Pattern breakout · XAUUSD M15\nFlag · direction up\n\nBreakout line 3625.34\nMeasured projection: 3650.11 (analysis, not a trade objective).\nNot financial advice.";
  addDrafts(d.sql, ["p1", "p2", "p3"].map((id) => ({ id: `pattern:M15:${id}:confirmed:3625:3596:telegram`, kind: "pattern", channel: "telegram", text, overlay, status: "pending" })), { now });
  for (const id of ["p1", "p2", "p3"]) decideDraft(d.sql, { id: `pattern:M15:${id}:confirmed:3625:3596:telegram`, decision: "approve", actor: "owner" }, { now });
  const sent = [];
  const fetcher = async (url, init) => { sent.push(url); return Response.json({ ok: true, result: { message_id: sent.length } }); };
  // reached by now (3652 >= 3650.11): not published, expired with the reason and an event
  const r1 = await publishDraft(e, getDraft(d.sql, "pattern:M15:p1:confirmed:3625:3596:telegram"), { fetcher, now });
  assert.deepEqual(r1, { status: "expired", held: "projection_reached_at_publish" });
  assert.deepEqual([getDraft(d.sql, "pattern:M15:p1:confirmed:3625:3596:telegram").status, getDraft(d.sql, "pattern:M15:p1:confirmed:3625:3596:telegram").error], ["expired", "projection_reached_at_publish"]);
  assert.ok(draftEvents(d.sql, "pattern:M15:p1:confirmed:3625:3596:telegram").some((x) => x.action === "expired" && x.detail === "projection_reached_at_publish"));
  assert.equal(sent.length, 0);
  // not reached: published
  fresh = { ...fresh, price: 3645 };
  assert.equal((await publishDraft(e, getDraft(d.sql, "pattern:M15:p2:confirmed:3625:3596:telegram"), { fetcher, now })).status, "published");
  // no price in patterns(): no recheck, and never analysis()
  fresh = { ...fresh, price: undefined };
  assert.equal((await publishDraft(e, getDraft(d.sql, "pattern:M15:p3:confirmed:3625:3596:telegram"), { fetcher, now })).status, "published");
  assert.equal(calls.analysis, 0);
});

test("the invalidated post is not drafted for a stale bust (breakout_stale), though the ledger marks it invalidated for the recap", async () => {
  const base = env({ CONTENT_CHANNELS: "threads" });
  let reading;
  const e = { ...base.env, PROJECTION: { ...base.env.PROJECTION, analysis: async () => reading, patterns: async () => patternsFrom(reading) } };
  const t0 = Date.parse("2026-11-30T08:20:00Z");
  const wedge = (extra = {}) => ({ chart: "H1", pattern: "wedge_rising", name: "Rising Wedge", chapter: 50, status: "confirmed", direction: "down", upper: 3622.4, lower: 3606.1, projection: 3580, confirmed_at_ms: Date.parse("2026-11-30T08:00:00Z"), ...extra });
  reading = { at: new Date(t0).toISOString(), price: 3600, zones: [], patterns: [wedge()] };
  await draftAnalysis(e, { now: t0, fast: true });
  base.d.sql.exec("UPDATE drafts SET status = 'published' WHERE id = ?", "pattern:H1:wedge_rising:confirmed:3622:3606:threads");
  const t1 = t0 + 6 * 3_600_000;
  reading = { at: new Date(t1).toISOString(), price: 3631, zones: [], patterns: [wedge({ status: "busted", direction: "up", projection: null, confirmed_at_ms: t1 - 3 * 3_600_000 })] };
  const r = await draftAnalysis(e, { now: t1, fast: true });
  assert.deepEqual(r.added, []);
  assert.deepEqual(r.dropped, [{ id: "pinvalid:H1:wedge_rising:3622:3606:*", reason: "breakout_stale" }]);
  assert.ok(studioSetting(base.d.sql, "pattern_ledger").value.items[0].invalidated_at, "invalidated in the ledger, so the recap lists it");
});

test("the comments' caps count a failed send too (it may still have posted on Meta), for the day's count and the account's week", () => {
  const sql = sqlite();
  const at = "2026-12-03T05:00:00.000Z";
  recordComment(sql, { post_id: "1", channel: "threads", author: "a".repeat(32), status: "send_failed", detail: "timeout", at });
  recordComment(sql, { post_id: "2", channel: "threads", author: "b".repeat(32), status: "sent", remote_id: "c-2", at });
  recordComment(sql, { post_id: "3", channel: "threads", author: "c".repeat(32), status: "blocked", at });
  assert.equal(commentsSentSince(sql, "2026-12-03T00:00:00.000Z"), 2);
  assert.equal(authorCommentedSince(sql, "a".repeat(32), "2026-12-01T00:00:00.000Z"), true);
  assert.equal(authorCommentedSince(sql, "c".repeat(32), "2026-12-01T00:00:00.000Z"), false);
});

test("cta-write's candidates carry a carousel's slides, so the guardian reads its caption with every slide (E2)", () => {
  const sql = sqlite();
  const now = Date.parse("2026-12-03T00:10:00Z");
  const slides = [{ role: "cover", title: "Gold levels after the daily close", body: ["XAUUSD"] }, { role: "cta", title: "Save it", body: ["Information, not a signal."] }];
  addDrafts(sql, [{ id: "carousel:D1:20261203T000000Z:threads", kind: "carousel", channel: "threads", text: "Education · cards\n\nBody.\n\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.", status: "needs_image", slides }], { now });
  const [c] = writeCandidates(sql, { channel: "threads", kinds: ["carousel"], sinceIso: new Date(now - 3_600_000).toISOString() });
  assert.deepEqual(c.slides, slides);
});

test("E2b end to end: a carousel's slides reworded by Claude at drafting while cta-write is on for carousels; off, no call", async () => {
  const { carouselDraft } = await import("../src/agent/carousel.mjs");
  const { checkContentDraft } = await import("../src/guardian.mjs");
  const CLOSE = "2026-12-01T22:00:00.000Z", at = Date.parse("2026-12-01T22:09:00Z");
  const A = { price: 4118.4, closed: { D1: CLOSE }, zones_by_chart: { D1: [{ role: "supply", low: 4151.8, high: 4155, metrics: [] }, { role: "demand", low: 4060, high: 4065.5, metrics: [] }] } };
  const draft = () => carouselDraft(A, CLOSE, "threads", { check: ({ text }) => checkContentDraft({ text, chart: true, decisionTimes: [], allowLevels: true, now: at }) });
  const kernel = { syscall: async (agent, cap) => (cap === "model_router.status" ? { outcome: "succeeded", result: { schema: "model_router.status.v1", system: "cta", state: { state: "on", mode: "paid_capped", paid_cap_usd: 10 }, global: { paid_off: false } } } : { outcome: "succeeded", result: {} }) };
  const { env: e, d } = env({ ANTHROPIC_API_KEY: "sk-test", AGENTS: kernel });
  const calls = [];
  const fetcher = async (u, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    const slides = JSON.parse(body.messages[0].content).slides.map((x) => (x.n === 1 ? { ...x, title: "Gold after the daily close" } : x));
    return Response.json({ id: "m", type: "message", role: "assistant", model: "test-model", content: [{ type: "text", text: JSON.stringify({ slides }) }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 10 } });
  };
  saveStudioSetting(d.sql, { key: "agent_model_anthropic", value: { model: "test-model", models: { "test-model": { in: 4, out: 20, cache_write: 5, cache_read: 0.2 } } }, actor: "owner" });
  const off = [draft()];
  assert.deepEqual(await rewordCards(e, desk(e), off, { now: at, closed: CLOSE, fetcher }), []);
  assert.equal(calls.length, 0, "cta-write off: no call");
  saveStudioSetting(d.sql, { key: "agent_replies", value: { about_lede_ok: true }, actor: "owner" });
  saveStudioSetting(d.sql, { key: "agent_write", value: { enabled: true, kinds: ["carousel"] }, actor: "owner" }, { now: at });
  const on = [draft()];
  const r = await rewordCards(e, desk(e), on, { now: at, closed: CLOSE, fetcher });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].output_config.effort, "medium");
  assert.equal(calls[0].output_config.format.type, "json_schema");
  assert.deepEqual(r[0].written, [1]);
  assert.equal(on[0].slides[0].title, "Gold after the daily close");
  assert.equal(on[0].status, "needs_image");
});

test("E2b fix (orchestrator, #131): the reel's words pass the guardian with the caption, else the template's whole; stored and read again at publish", async () => {
  const { BRANDS } = await import("../src/brands.mjs");
  const brand = BRANDS.cryptophys ?? Object.values(BRANDS)[0];
  const at = Date.parse("2026-12-01T22:09:00Z");
  const kernel = { syscall: async (agent, cap) => (cap === "model_router.status" ? { outcome: "succeeded", result: { schema: "model_router.status.v1", system: "cta", state: { state: "on", mode: "paid_capped", paid_cap_usd: 10 }, global: { paid_off: false } } } : { outcome: "succeeded", result: {} }) };
  const { env: e, d } = env({ ANTHROPIC_API_KEY: "sk-test", AGENTS: kernel, PUBLIC_DELAY_HOURS: "0" });
  saveStudioSetting(d.sql, { key: "agent_model_anthropic", value: { model: "test-model", models: { "test-model": { in: 4, out: 20, cache_write: 5, cache_read: 0.2 } } }, actor: "owner" });
  saveStudioSetting(d.sql, { key: "agent_replies", value: { about_lede_ok: true }, actor: "owner" });
  saveStudioSetting(d.sql, { key: "agent_write", value: { enabled: true, kinds: ["key_levels"] }, actor: "owner" }, { now: at });
  const text = "Education · XAUUSD key-level map · Tuesday, 1 December 2026\nPrice when read: 4118.40\n\nSupply zones (sell area):\n• 4124.00–4125.00 (1H)\n\nDemand zones (buy area):\n• 4101.00–4104.50 (1H)\n\nChart by TradingView.\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.";
  const draft = { id: "levels:H1:test:youtube", kind: "key_levels", channel: "youtube", text, decision_times: "[]", status: "needs_video" };
  const claude = (title) => async (u, init) => {
    const lines = JSON.parse(JSON.parse(init.body).messages[0].content).lines;
    return Response.json({ id: "m", type: "message", role: "assistant", model: "test-model", content: [{ type: "text", text: JSON.stringify({ title, lines }) }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 10 } });
  };
  // A hook the fact guards allow but the guardian blocks (a promised return): the template's words, whole.
  assert.equal(await reelWords(e, draft, brand, { now: at, fetcher: claude("Risk-free map, 1 December 2026") }), null);
  const ok = await reelWords(e, draft, brand, { now: at, fetcher: claude("Gold map, 1 December 2026") });
  assert.equal(ok.title, "Gold map, 1 December 2026");
  // Stored as rendered, and read again by the guardian (the publish gate's recheck).
  addDrafts(d.sql, [{ ...draft, decision_times: [], status: "needs_video" }], { now: at });
  const mid = "a".repeat(32);
  attachImage(d.sql, { id: draft.id, mediaId: mid, data: "GkXf", bytes: 4, imageUrl: `https://cta.cryptophys.work/media/${mid}.webm`, contentType: "video/webm", delayHours: 0, reelWords: ok }, { now: at });
  const stored = getDraft(d.sql, draft.id);
  assert.deepEqual(stored.reel_words, { title: "Gold map, 1 December 2026", lines: ok.lines });
  assert.equal(recheck(stored, { delayHours: 0, now: at }).pass, true);
  assert.equal(recheck({ ...stored, reel_words: { title: "Risk-free map, 1 December 2026", lines: ok.lines } }, { delayHours: 0, now: at }).pass, false, "a stored reel word that fails, fails the draft");
});

const BRANDS_OF = (await import("../src/brands.mjs")).brandOf((await import("../src/brands.mjs")).DEFAULT_BRAND);
test("E4 queued reel check (owner 2026-12-04: the click's request was cut at 41 and 50 s): the button queues once, the 5-minute tick runs it with the browser, a lost run is retried", async () => {
  const { env: e, d } = env({});
  const at = Date.parse("2026-12-04T11:30:00Z");
  assert.equal(await reelCheckQueued(e, { launch: () => ({}), now: at, check: async () => { throw new Error("nothing queued"); } }), null, "nothing runs without a request");
  const q1 = await queueReelCheck(e, { now: at, actor: "owner" });
  const q2 = await queueReelCheck(e, { now: at + 5_000, actor: "owner" });
  assert.deepEqual([q1.queued, q2.queued, q2.request.at], [true, true, new Date(at).toISOString()], "clicking again keeps the one request");
  const runs = [];
  const check = async (_env, o) => { runs.push(o.actor); assert.equal(studioSetting(d.sql, REEL_CHECK_REQUEST_KEY).value.status, "running"); return { ok: true, status: "FINISHED", voice: true }; };
  assert.equal((await reelCheckQueued(e, { launch: null, now: at + 60_000, check })).reason, "no_browser");
  assert.equal(studioSetting(d.sql, REEL_CHECK_REQUEST_KEY).value.status, "done");
  await queueReelCheck(e, { now: at + 90_000, actor: "owner" });
  const r = await reelCheckQueued(e, { launch: () => ({}), now: at + 120_000, check });
  assert.deepEqual([r.ok, r.voice, runs], [true, true, ["owner"]]);
  const done = studioSetting(d.sql, REEL_CHECK_REQUEST_KEY).value;
  assert.deepEqual([done.status, done.ok], ["done", true]);
  assert.equal(await reelCheckQueued(e, { launch: () => ({}), now: at + 420_000, check }), null, "a done request does not run again");
  // A running request: the button does not queue a second; one whose tick was lost runs again after REEL_CHECK_STALE_MS.
  saveStudioSetting(d.sql, { key: REEL_CHECK_REQUEST_KEY, value: { status: "running", at: new Date(at).toISOString(), by: "owner", started_at: new Date(at + 600_000).toISOString() }, actor: "owner" });
  assert.equal((await queueReelCheck(e, { now: at + 660_000, actor: "owner" })).queued, false);
  assert.equal(await reelCheckQueued(e, { launch: () => ({}), now: at + 660_000, check }), null, "a running check is left alone");
  assert.equal((await reelCheckQueued(e, { launch: () => ({}), now: at + 600_000 + REEL_CHECK_STALE_MS, check })).ok, true);
  assert.equal(runs.length, 2);
  // A check that throws still closes the request.
  await queueReelCheck(e, { now: at + 2_000_000, actor: "owner" });
  const bad = await reelCheckQueued(e, { launch: () => ({}), now: at + 2_100_000, check: async () => { throw new Error("browser gone"); } });
  assert.deepEqual([bad.ok, bad.reason, studioSetting(d.sql, REEL_CHECK_REQUEST_KEY).value.status], [false, "browser gone", "done"]);
});
test("E4 end to end: no Instagram reel before the studio's check; the check (approver) never publishes and its MP4 is public only while it runs; then a daily reel as MP4, approved by a person; a render without MP4 turns the reels off", async () => {
  resetKeyCacheForTests();
  const CLOSE = "2026-12-01T22:00:00.000Z";
  const zones = { D1: [{ role: "supply", low: 4151.8, high: 4155, metrics: [] }, { role: "demand", low: 4060, high: 4065.5, metrics: [] }] };
  const reading = { at: "2026-12-01T22:09:00.000Z", price: 4118.4, zones: [], patterns: [], structure: {}, zones_by_chart: zones, closed: { D1: CLOSE, H4: CLOSE, H1: CLOSE } };
  const base = env({ CONTENT_CHANNELS: "instagram", CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "instagram", INSTAGRAM_ACCESS_TOKEN: "IGAAtoken", INSTAGRAM_USER_ID: "9" });
  const e = { ...base.env, PROJECTION: { ...base.env.PROJECTION, analysis: async () => reading } };
  const d = base.d;
  const at = Date.parse("2026-12-01T22:09:30Z");
  const r1 = await draftAnalysis(e, { now: at });
  assert.ok(!r1.drafts.some((x) => x.id.startsWith("reel:")), "no reel before the check");
  // The check: a fake MP4 render, Instagram's container FINISHED; the media is fetched while the check runs.
  const mp4 = new Uint8Array(40_000); mp4.set([0, 0, 0, 8, 0x66, 0x74, 0x79, 0x70], 0);
  const seen = [];
  const fetcher = async (url, init) => {
    const u = String(url), m = init?.method ?? "GET";
    if (u.includes("/me?")) return Response.json({ user_id: "9" });
    if (m === "POST" && u.endsWith("/9/media")) {
      const body = Object.fromEntries(new URLSearchParams(String(init.body)));
      const path = new URL(body.video_url).pathname;
      seen.push((await handle(new Request(`https://cta.cryptophys.work${path}`), e)).status);
      return Response.json({ id: "77" });
    }
    if (u.endsWith("/media_publish")) throw new Error("the check must never publish");
    return Response.json({ status_code: "FINISHED" });
  };
  const check = await reelCheck(e, { launch: () => ({}), now: at + 30_000, actor: "owner", fetcher, render: async () => ({ bytes: mp4, mime: "video/mp4", layout: { ok: true, boxes: ["ftyp"], fragmented: true, moov_first: true } }) });
  assert.deepEqual([check.ok, check.status, check.mime], [true, "FINISHED", "video/mp4"]);
  assert.deepEqual([check.voice, check.voice_reason], [false, "no AI binding"], "a check without the voice keeps the reels silent");
  // With Workers AI: the check speaks the map's own words (no model call) and records a voiced MP4.
  const { readFileSync } = await import("node:fs");
  const VOICE = new Uint8Array(readFileSync(new URL("./fixtures/voice.aac", import.meta.url)));
  const said = [];
  const voiced = await reelCheck({ ...e, AI: { run: async (m, i) => { said.push(i.text); return VOICE; } } }, { launch: () => ({}), now: at + 40_000, actor: "owner", fetcher,
    render: async (dr, br, o) => ({ bytes: mp4, mime: "video/mp4", voiced: Boolean(o.voice?.adts), layout: { ok: true, boxes: ["ftyp", "moov", "mdat"], fragmented: false, moov_first: true } }) });
  assert.deepEqual([voiced.ok, voiced.voice], [true, true]);
  assert.ok(said.length >= 3 && said.at(-1) === BRANDS_OF.card_disclaimer);
  const failing = await reelCheck({ ...e, AI: { run: async () => new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]) } }, { launch: () => ({}), now: at + 50_000, actor: "owner", fetcher,
    render: async (dr, br, o) => ({ bytes: mp4, mime: "video/mp4", voiced: Boolean(o.voice), layout: { ok: true } }) });
  assert.deepEqual([failing.ok, failing.voice], [true, false]);
  assert.match(failing.voice_reason, /not ADTS AAC/);
  seen.splice(1);
  assert.deepEqual(seen, [200], "Instagram can fetch the MP4 while the check runs");
  const checkDraft = listDrafts(d.sql, { limit: 50 }).find((x) => x.id.startsWith("reelcheck:"));
  assert.equal(checkDraft.status, "checked");
  const mediaId = listMedia(d.sql, { limit: 50 }).media.find((x) => x.draft_id === checkDraft.id).id;
  assert.equal((await handle(new Request(`https://cta.cryptophys.work/media/${mediaId}.mp4`), e)).status, 404, "not after the check");
  assert.equal((await handle(new Request(`https://cta.cryptophys.work/media/${mediaId}.webm`), e)).status, 404, "the extension matches the content type");
  // The next close: a reel draft (MP4 to be recorded), once.
  const CLOSE2 = "2026-12-02T22:00:00.000Z";
  const e2 = { ...e, PROJECTION: { ...e.PROJECTION, analysis: async () => ({ ...reading, at: "2026-12-02T22:09:00.000Z", closed: { D1: CLOSE2, H4: CLOSE2, H1: CLOSE2 } }) } };
  const at2 = Date.parse("2026-12-02T22:09:30Z");
  const r2 = await draftAnalysis(e2, { now: at2 });
  assert.deepEqual(r2.drafts.filter((x) => x.id.startsWith("reel:")), [{ id: "reel:D1:20261202T220000Z:instagram", status: "needs_video" }]);
  // Rendered as MP4 and stored at a .mp4 URL, waiting for a person (no auto-approve).
  const formats = [];
  const out = await renderImages(e2, { launch: () => ({}), now: at2 + 60_000, limit: 10, render: async () => { const b = new Uint8Array(30_000); b[0] = 0xff; b[1] = 0xd8; return b; }, renderSlides: async (dr) => dr.slides.map((x, i) => { const b = new Uint8Array(30_000 + i); b[0] = 0xff; b[1] = 0xd8; return { bytes: b, alt: x.alt }; }),
    renderMovie: async (dr, br, o) => { formats.push([dr.kind, o.format]); return { bytes: mp4, mime: "video/mp4", layout: { ok: true } }; } });
  assert.deepEqual(formats, [["reel", "mp4"]]);
  const reel = getDraft(d.sql, "reel:D1:20261202T220000Z:instagram");
  assert.match(reel.image_url, /^https:\/\/[^/]+\/media\/[0-9a-f]{32}\.mp4$/);
  assert.ok(out.rendered.some((x) => x.id === reel.id));
  const run = await runSchedule(e2, { now: at2 + 120_000, fetcher });
  assert.ok(!run.auto.some((x) => x.id === reel.id), "a person approves a reel");
  // A render that gives no MP4 turns the reels off.
  saveStudioSetting(d.sql, { key: REEL_CHECK_KEY, value: { ok: true }, actor: "owner" });
  const CLOSE3 = "2026-12-03T22:00:00.000Z";
  const e3 = { ...e, PROJECTION: { ...e.PROJECTION, analysis: async () => ({ ...reading, at: "2026-12-03T22:09:00.000Z", closed: { D1: CLOSE3, H4: CLOSE3, H1: CLOSE3 } }) } };
  const at3 = Date.parse("2026-12-03T22:09:30Z");
  await draftAnalysis(e3, { now: at3 });
  await renderImages(e3, { launch: () => ({}), now: at3 + 60_000, limit: 10, render: async () => { const b = new Uint8Array(30_000); b[0] = 0xff; b[1] = 0xd8; return b; }, renderSlides: async (dr) => dr.slides.map((x, i) => { const b = new Uint8Array(30_000 + i); b[0] = 0xff; b[1] = 0xd8; return { bytes: b, alt: x.alt }; }),
    renderMovie: async (dr, br, o) => { if (o.format === "mp4") throw new Error("the browser recorded video/webm;codecs=vp9, not mp4"); return { bytes: mp4, mime: "video/webm" }; } });
  assert.equal(studioSetting(d.sql, REEL_CHECK_KEY).value.ok, false);
  const CLOSE4 = "2026-12-04T22:00:00.000Z";
  const e4 = { ...e, PROJECTION: { ...e.PROJECTION, analysis: async () => ({ ...reading, at: "2026-12-04T22:09:00.000Z", closed: { D1: CLOSE4, H4: CLOSE4, H1: CLOSE4 } }) } };
  assert.ok(!(await draftAnalysis(e4, { now: Date.parse("2026-12-04T22:09:30Z") })).drafts.some((x) => x.id.startsWith("reel:")), "no reel draft once the renderer gives no MP4");
  // The hard cap (owner 2026-12-04: "kita batasi dulu 1 video per hari"): with the check passed again, a reel drafted
  // within REEL_GAP_HOURS holds back the next close's reel; past it, the next close has its reel.
  saveStudioSetting(d.sql, { key: REEL_CHECK_KEY, value: { ok: true }, actor: "owner" });
  const CLOSE5 = "2026-12-05T22:00:00.000Z", at5 = Date.parse("2026-12-05T22:09:30Z");
  addDrafts(d.sql, [{ id: "reel:D1:manual:instagram", kind: "reel", channel: "instagram", text: "x", decision_times: [], status: "needs_video" }], { now: at5 - 3 * 3_600_000 });
  const e5 = { ...e, PROJECTION: { ...e.PROJECTION, analysis: async () => ({ ...reading, at: "2026-12-05T22:09:00.000Z", closed: { D1: CLOSE5, H4: CLOSE5, H1: CLOSE5 } }) } };
  assert.ok(!(await draftAnalysis(e5, { now: at5 })).drafts.some((x) => x.id.startsWith("reel:")), "one reel a day at most");
  const CLOSE6 = "2026-12-06T22:00:00.000Z", at6 = Date.parse("2026-12-06T22:09:30Z");
  const e6 = { ...e, PROJECTION: { ...e.PROJECTION, analysis: async () => ({ ...reading, at: "2026-12-06T22:09:00.000Z", closed: { D1: CLOSE6, H4: CLOSE6, H1: CLOSE6 } }) } };
  assert.deepEqual((await draftAnalysis(e6, { now: at6 })).drafts.filter((x) => x.id.startsWith("reel:")).map((x) => x.id), ["reel:D1:20261206T220000Z:instagram"]);
});

test("cta-write logs why it did not run (cta_write_status, the reason only): off, or the model skipped it", async () => {
  const { env: e, d } = env({});
  const logs = [];
  const log = console.log;
  console.log = (...a) => logs.push(a.join(" "));
  try {
    await agentWrite(e, { now: Date.parse("2026-12-02T12:00:00Z") });
    saveStudioSetting(d.sql, { key: "agent_replies", value: { about_lede_ok: true }, actor: "owner" });
    saveStudioSetting(d.sql, { key: "agent_write", value: { enabled: true }, actor: "owner" });
    addDrafts(d.sql, [{ id: "w1", kind: "daily_recap", channel: "threads", text: "Education · XAUUSD daily recap\n\nGold held its range.\n\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.", status: "pending" }], { now: Date.parse("2026-12-02T11:59:00Z") });
    await agentWrite(e, { now: Date.parse("2026-12-02T12:00:00Z") });
  } finally { console.log = log; }
  const lines = logs.filter((l) => l.startsWith("cta_write_status")).map((l) => JSON.parse(l.slice("cta_write_status ".length)));
  assert.equal(lines[0].status, "off");
  assert.match(lines[0].why, /not turned on/);
  assert.deepEqual([lines[1].status, lines[1].why], ["skipped", "no_key"], "no model key: the skip and its reason");
  assert.ok(!logs.join("\n").includes("Gold held its range"), "never the text");
});

test("E2b: a carousel or story the channel's settings drop (kind_off) is never sent to Claude (2026-12-03: three calls were paid for dropped drafts)", async () => {
  resetKeyCacheForTests();
  const { defaultSettings } = await import("../src/settings.mjs");
  const CLOSE = "2026-12-02T22:00:00.000Z";
  const zones = { D1: [{ role: "supply", low: 4151.8, high: 4155, metrics: [] }, { role: "demand", low: 4060, high: 4065.5, metrics: [] }] };
  const reading = { at: "2026-12-02T23:09:00.000Z", price: 4118.4, zones: [], patterns: [], structure: {}, zones_by_chart: zones, closed: { D1: CLOSE, H4: CLOSE, H1: CLOSE } };
  const kernel = { syscall: async (agent, cap) => (cap === "model_router.status" ? { outcome: "succeeded", result: { schema: "model_router.status.v1", system: "cta", state: { state: "on", mode: "paid_capped", paid_cap_usd: 10 }, global: { paid_off: false } } } : { outcome: "succeeded", result: {} }) };
  const base = env({ CONTENT_CHANNELS: "threads,instagram", ANTHROPIC_API_KEY: "sk-test", AGENTS: kernel });
  const e = { ...base.env, PROJECTION: { ...base.env.PROJECTION, analysis: async () => reading } };
  const d = base.d;
  const at = Date.parse("2026-12-02T23:09:30Z");
  saveStudioSetting(d.sql, { key: "agent_model_anthropic", value: { model: "test-model", models: { "test-model": { in: 4, out: 20, cache_write: 5, cache_read: 0.2 } } }, actor: "owner" });
  saveStudioSetting(d.sql, { key: "agent_replies", value: { about_lede_ok: true }, actor: "owner" });
  saveStudioSetting(d.sql, { key: "agent_write", value: { enabled: true }, actor: "owner" }, { now: at });
  // Key-level maps, the carousel and the story off on both channels (their own kinds since 2026-12-04).
  for (const channel of ["threads", "instagram"]) {
    const s = JSON.parse(JSON.stringify(defaultSettings(channel)));
    s.kinds = s.kinds.filter((k) => !["key_levels", "carousel", "story"].includes(k));
    saveChannelSettings(d.sql, { channel, settings: s, actor: "owner" });
  }
  const calls = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (u, init) => { calls.push(String(u)); return orig(u, init); };
  let r;
  try { r = await draftAnalysis(e, { now: at }); } finally { globalThis.fetch = orig; }
  assert.ok(!r.drafts.some((x) => /^(carousel|story):/.test(x.id)), "dropped by the settings");
  assert.ok(!calls.some((u) => u.includes("api.anthropic.com")), "never sent to the model");
  assert.ok(!r.cards_written, "nothing reworded");
});

test("the carousel and the story are their own kinds (owner 2026-12-04: \"Pisahkan saklarnya\"): with the Key-level map posts off they are still drafted, the maps dropped", async () => {
  const { defaultSettings } = await import("../src/settings.mjs");
  const CLOSE = "2026-12-03T22:00:00.000Z";
  const zones = { D1: [{ role: "supply", low: 4151.8, high: 4155, metrics: [] }, { role: "demand", low: 4060, high: 4065.5, metrics: [] }] };
  const reading = { at: "2026-12-03T23:09:00.000Z", price: 4118.4, zones: [], patterns: [], structure: {}, zones_by_chart: zones, closed: { D1: CLOSE, H4: CLOSE, H1: CLOSE } };
  const base = env({ CONTENT_CHANNELS: "threads,instagram" });
  const e = { ...base.env, PROJECTION: { ...base.env.PROJECTION, analysis: async () => reading } };
  const d = base.d;
  // The owner's settings: the Key-level map unticked, the carousel and the story ticked.
  for (const channel of ["threads", "instagram"]) {
    const s = JSON.parse(JSON.stringify(defaultSettings(channel)));
    s.kinds = s.kinds.filter((k) => k !== "key_levels");
    saveChannelSettings(d.sql, { channel, settings: s, actor: "owner" });
  }
  const r = await draftAnalysis(e, { now: Date.parse("2026-12-03T23:09:30Z") });
  assert.deepEqual(r.drafts.map((x) => x.id).filter((id) => /^(carousel|story):/.test(id)).sort(),
    ["carousel:D1:20261203T220000Z:instagram", "carousel:D1:20261203T220000Z:threads", "story:D1:20261203T220000Z:instagram"]);
  assert.ok(!r.drafts.some((x) => /^levels:/.test(x.id)), "no key-level map post");
  assert.ok(r.dropped.some((x) => /^levels:D1/.test(x.id) && x.reason === "kind_off"), "the maps dropped as kind_off");
});

test("the voiced reel (owner 2026-12-04: \"dengan suara (english)\", \"tanpa musik\"): Claude's narration behind its guards and the guardian, spoken by Workers AI; the reel check records the voice; any failure leaves the reel silent", async () => {
  const { BRANDS } = await import("../src/brands.mjs");
  const { readFileSync } = await import("node:fs");
  const { videoScript } = await import("../src/video.mjs");
  const VOICE = new Uint8Array(readFileSync(new URL("./fixtures/voice.aac", import.meta.url)));
  const brand = BRANDS.cryptophys ?? Object.values(BRANDS)[0];
  const at = Date.parse("2026-12-01T22:09:00Z");
  const kernel = { syscall: async (agent, cap) => (cap === "model_router.status" ? { outcome: "succeeded", result: { schema: "model_router.status.v1", system: "cta", state: { state: "on", mode: "paid_capped", paid_cap_usd: 10 }, global: { paid_off: false } } } : { outcome: "succeeded", result: {} }) };
  const spoken = [];
  const AI = { run: async (model, input) => { spoken.push(input.text); return VOICE; } };
  const { env: e, d } = env({ ANTHROPIC_API_KEY: "sk-test", AGENTS: kernel, PUBLIC_DELAY_HOURS: "0" });
  const ea = { ...e, AI };
  saveStudioSetting(d.sql, { key: "agent_model_anthropic", value: { model: "test-model", models: { "test-model": { in: 4, out: 20, cache_write: 5, cache_read: 0.2 } } }, actor: "owner" });
  saveStudioSetting(d.sql, { key: "agent_replies", value: { about_lede_ok: true }, actor: "owner" });
  saveStudioSetting(d.sql, { key: "agent_write", value: { enabled: true, kinds: ["key_levels"] }, actor: "owner" }, { now: at });
  const text = "Education · XAUUSD key-level map · Tuesday, 1 December 2026\nPrice when read: 4118.40\n\nSupply zones (sell area):\n• 4124.00–4125.00 (1H)\n\nDemand zones (buy area):\n• 4101.00–4104.50 (1H)\n\nChart by TradingView.\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.";
  const draft = { id: "reel:D1:test:instagram", kind: "reel", channel: "instagram", text, decision_times: "[]", status: "needs_video" };
  const claude = (over = {}) => async (u, init) => {
    const lines = JSON.parse(JSON.parse(init.body).messages[1]?.content ?? JSON.parse(init.body).messages[0].content).lines;
    const answer = { title: "Gold's levels today", hook: "Why does gold keep pausing at the same prices?", lesson: "A zone is a price area where buyers or sellers stepped in before, so traders watch how price behaves there.", lines, takeaway: "Mark these zones on your own chart and study how price reacts.", ...over };
    return Response.json({ id: "m", type: "message", role: "assistant", model: "test-model", content: [{ type: "text", text: JSON.stringify(answer) }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 10 } });
  };
  // Not before a reel check that carried the voice, and not without the binding.
  assert.match((await voiceFor(ea, draft, brand, { now: at, fetcher: claude() })).why, /reel check/);
  saveStudioSetting(d.sql, { key: REEL_CHECK_KEY, value: { ok: true, voice: true }, actor: "owner" });
  assert.equal((await voiceFor(e, draft, brand, { now: at, fetcher: claude() })).why, "no AI binding");
  // A beat that fails its guard, or the guardian: silent, and nothing spoken.
  assert.match((await voiceFor(ea, draft, brand, { now: at, fetcher: claude({ takeaway: "You should buy here." }) })).why, /narration: takeaway/);
  assert.equal((await voiceFor(ea, draft, brand, { now: at, fetcher: claude({ hook: "A risk-free way to read gold." }) })).why, "guardian");
  assert.equal(spoken.length, 0);
  // Every beat holds: spoken beat by beat, the outro the brand's disclaimer word for word.
  const v = await voiceFor(ea, draft, brand, { now: at, fetcher: claude() });
  assert.equal(v.title, "Gold's levels today");
  const lines = videoScript(draft, brand, { disclaimers: [] }).lines;
  assert.deepEqual(v.beats.map((b) => b.role), ["hook", "lesson", ...lines.map(() => "line"), "takeaway", "outro"]);
  assert.equal(spoken.at(-1), brand.card_disclaimer);
  assert.ok(v.adts.length === v.beats.length * VOICE.length && v.seconds > 0);
  // renderImages: the voiced render when the voice is there; the silent one (as before) when it is not or it fails.
  const mp4 = new Uint8Array(40_000); mp4.set([0, 0, 0, 8, 0x66, 0x74, 0x79, 0x70], 0);
  const at2 = Date.parse("2026-12-02T22:09:30Z");
  const store = (id) => addDrafts(d.sql, [{ ...draft, id, decision_times: [] }], { now: at2 });
  store("reel:D1:a:instagram"); store("reel:D1:b:instagram");
  const calls = [];
  const logs = [], log = console.log;
  console.log = (...a) => logs.push(a.join(" "));
  try {
    let n = 0;
    await renderImages(ea, { launch: () => ({}), now: at2 + 60_000, limit: 10,
      voiceOf: async () => (n++ === 0 ? { title: "T", beats: [{ role: "hook", text: "Hello there." }], seconds: 1, adts: VOICE } : { why: "model: rate" }),
      renderMovie: async (dr, br, o) => { calls.push([dr.id, o.voice ? "voiced" : "silent", o.format]); return { bytes: mp4, mime: "video/mp4", voiced: Boolean(o.voice), seconds: 1.8 }; } });
  } finally { console.log = log; }
  assert.deepEqual(calls, [["reel:D1:a:instagram", "voiced", "mp4"], ["reel:D1:b:instagram", "silent", "mp4"]]);
  assert.deepEqual(getDraft(d.sql, "reel:D1:a:instagram").reel_words, { title: "T", lines: ["Hello there."] }, "the spoken words are stored and rechecked as public words");
  const status = logs.filter((l) => l.startsWith("cta_voice_status")).map((l) => JSON.parse(l.slice(l.indexOf("{"))));
  assert.deepEqual(status.map((x) => x.status), ["voiced", "silent"]);
  assert.equal(status[1].why, "model: rate");
  // A voice that throws (Workers AI down, a bad answer) never fails the render: the silent reel, with why.
  store("reel:D1:c:instagram");
  const logs2 = [];
  console.log = (...a) => logs2.push(a.join(" "));
  let out;
  try {
    out = await renderImages(ea, { launch: () => ({}), now: at2 + 90_000, limit: 10, voiceOf: async () => { throw new Error("AI 503"); },
      renderMovie: async (dr, br, o) => ({ bytes: mp4, mime: "video/mp4", voiced: Boolean(o.voice) }) });
  } finally { console.log = log; }
  assert.deepEqual(out.rendered.map((x) => [x.id, x.status !== "render_failed"]), [["reel:D1:c:instagram", true]]);
  const s2 = logs2.filter((l) => l.startsWith("cta_voice_status")).map((l) => JSON.parse(l.slice(l.indexOf("{"))));
  assert.deepEqual([s2[0].status, s2[0].why], ["silent", "error: AI 503"]);
});

test("Instagram's budget (owner 2026-12-08): a limit error holds Instagram for 6 hours, Threads unaffected; insights skip Instagram meanwhile; a kind over its daily cap expires", async () => {
  resetKeyCacheForTests();
  const { env: e, d } = env({ CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "instagram,threads", INSTAGRAM_ACCESS_TOKEN: "IGAAtoken", INSTAGRAM_USER_ID: "9", THREADS_ACCESS_TOKEN: "T", THREADS_USER_ID: "U", CONTENT_INSIGHTS: "instagram" });
  const T0 = Date.parse("2026-12-08T15:00:00Z");
  const text = "Education · XAUUSD\n\nChart by TradingView.\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.";
  const img = `https://cta.cryptophys.work/media/${"a".repeat(32)}.jpg`;
  const ig = (id, kind = "pattern") => ({ id, kind, channel: "instagram", text, image_url: img, status: "approved" });
  addDrafts(d.sql, [ig("h1:instagram"), ig("h2:instagram"), { id: "h1:threads", kind: "pattern_recap", channel: "threads", text, status: "approved" }], { now: T0 });
  const calls = [];
  let limited = true;
  const fetcher = async (url, init) => {
    const u = String(url); calls.push(u.replace(/\?.*$/, ""));
    if (u.includes("/me?")) return Response.json({ user_id: "9", id: "U" });
    if (u.includes("graph.instagram.com") && u.endsWith("/9/media")) return limited ? Response.json({ error: { message: "Application request limit reached", code: 4, error_subcode: 2207051 } }, { status: 403 }) : Response.json({ id: "c1" });
    if (u.endsWith("/media_publish")) return Response.json({ id: "ig-post" });
    if (u.includes("threads")) return u.endsWith("/threads_publish") ? Response.json({ id: "th-post" }) : Response.json({ id: "th-c", status: "FINISHED" });
    return Response.json({ status_code: "FINISHED" });
  };
  const r1 = await publishDraft(e, getDraft(d.sql, "h1:instagram"), { now: T0, fetcher, slot: true });
  assert.equal(r1.status, "failed");
  assert.equal(studioSetting(d.sql, "ig_backoff").value.until, "2026-12-08T21:00:00.000Z");
  calls.length = 0;
  const r2 = await publishDraft(e, getDraft(d.sql, "h2:instagram"), { now: T0 + 3_600_000, fetcher, slot: true });
  assert.deepEqual([r2.status, r2.held], ["approved", "ig_backoff"]);
  assert.equal(calls.length, 0, "no Graph call while held");
  const th = await publishDraft(e, getDraft(d.sql, "h1:threads"), { now: T0 + 3_600_000, fetcher, slot: true });
  assert.equal(th.status, "published", "Threads is not held");
  // the insights read skips Instagram while held
  addDrafts(d.sql, [ig("old:instagram")], { now: T0 - 86_400_000 });
  recordPublish(d.sql, { id: "old:instagram", remoteId: "old-ig" }, { now: T0 - 86_400_000 }); // published before the 24 h window
  calls.length = 0;
  const ins = await collectInsights(e, { now: T0 + 3_600_000, fetcher });
  assert.equal(ins.skipped.instagram, "ig_backoff");
  assert.equal(calls.filter((u) => u.includes("/insights")).length, 0);
  // after the backoff: the cap. Three patterns already out in 24 h: the next expires, nothing is called
  limited = false;
  addDrafts(d.sql, ["h0a", "h0b", "h0c"].map((x) => ig(`${x}:instagram`)), { now: T0 });
  for (const x of ["h0a", "h0b", "h0c"]) recordPublish(d.sql, { id: `${x}:instagram`, remoteId: `ig-${x}` }, { now: T0 + 60_000 });
  calls.length = 0;
  saveStudioSetting(d.sql, { key: "ig_backoff", value: { until: new Date(T0 + 7_000_000).toISOString() }, actor: "test" }, { now: T0 }); // (ended; the draft is still fresh)
  const r3 = await publishDraft(e, getDraft(d.sql, "h2:instagram"), { now: T0 + 7_200_000, fetcher, slot: true });
  assert.deepEqual([r3.status, r3.held], ["expired", "ig_daily_cap"]);
  assert.equal(calls.length, 0);
});

// OpenRouter (owner 2026-12-19: "CTA ikut OpenRouter, lanjutkan PR"): the provider's own cases are in test/openrouter.test.mjs;
// here the Worker's whole run, in record (measured, the template posted) and in live.
const OR_KERNEL = { syscall: async (agent, cap) => (cap === "model_router.status" ? { outcome: "succeeded", result: { schema: "model_router.status.v1", system: "cta", state: { state: "on", mode: "paid_capped", paid_cap_usd: 10 }, global: { paid_off: false } } } : { outcome: "succeeded", result: {} }) };
const orAnswer = (content) => Response.json({ id: "gen-1", model: "openai/gpt-oss-120b", choices: [{ finish_reason: "stop", message: { role: "assistant", content } }], usage: { prompt_tokens: 300, completion_tokens: 90, cost: 0.0001 } });
const orCalls = (d) => d.sql.exec("SELECT purpose, provider, model, status, mode, outcome, outcome_reason, cost_usd, detail FROM model_calls ORDER BY id").toArray();

test("OpenRouter in record, end to end: the run measures the rewrite and posts the template; the kept-rate readout counts it; live posts the kept rewrite; off asks nothing", async () => {
  resetKeyCacheForTests();
  const base = { CONTENT_PUBLISH: "on", PUBLISH_CHANNELS: "threads", THREADS_ACCESS_TOKEN: "T", THREADS_USER_ID: "77", OPENROUTER_API_KEY: "or-test", AGENTS: OR_KERNEL };
  const { env: e, d } = env({ ...base, OPENROUTER_MODE: "record" });
  const T0 = Date.parse("2026-12-18T06:00:00Z"); // in the past: the studio token of this file expires ten minutes after the real clock
  const TEMPLATE = "Education · Pattern breakout · XAUUSD H1\nRounding Top · direction down\n\nBreakout line 3570.54\nThe pattern fails if an H1 candle closes back above 3689.87.\nPrice when read: 3555.10 · 12:09 AM UTC\n\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.";
  const GOOD = "Rounding Top, direction down.\n\nThe breakout line is at 3570.54.\nIt fails if an H1 candle closes back above 3689.87.\nPrice when read: 3555.10 at 12:09 AM UTC.";
  addDrafts(d.sql, [
    { id: "pattern:a:threads", channel: "threads", kind: "pattern", text: TEMPLATE, status: "pending" },
    { id: "pattern:b:threads", channel: "threads", kind: "pattern", text: TEMPLATE.replace("Rounding Top", "Double Top"), status: "pending" }
  ], { now: T0 });
  const answers = [GOOD, GOOD.replace("Rounding Top", "Double Top") + " Target 3427.31."];
  const posted = [], asked = [];
  const fetcher = async (url, init) => {
    const u = String(url);
    if (u === "https://openrouter.ai/api/v1/chat/completions") { asked.push(JSON.parse(init.body)); return orAnswer(JSON.stringify({ body: answers.shift(), skip: false })); }
    if (u.includes("/me?")) return Response.json({ id: "77" });
    if (u.endsWith("/77/threads")) { posted.push(Object.fromEntries(new URLSearchParams(String(init.body)))); return Response.json({ id: "c1" }); }
    if (u.includes("/c1?")) return Response.json({ status: "FINISHED" });
    if (u.endsWith("/threads_publish")) return Response.json({ id: "p1" });
    if (u.includes("threads_publishing_limit")) return Response.json({ data: [{ quota_usage: 0, config: { quota_total: 250 } }] });
    throw new Error(`unexpected ${u}`);
  };
  const person = await jwt({ email: "owner@example.com", sub: "u1" });
  const get = async (ee, path, at) => (await handle(req(path, { token: person }), ee, { ...opts, now: at / 1000 })).json();
  saveStudioSetting(d.sql, { key: "agent_model", value: { enabled: true }, actor: "owner" }, { now: T0 });
  saveStudioSetting(d.sql, { key: "agent_replies", value: { about_lede_ok: true }, actor: "owner" }, { now: T0 });
  saveStudioSetting(d.sql, { key: "agent_write", value: { enabled: true }, actor: "owner" }, { now: T0 });
  const r = await runSchedule(e, { now: T0 + 5 * 60_000, fetcher });
  assert.deepEqual([r.written.written, r.written.kept, r.written.recorded, r.written.would_keep], [0, 0, 2, 1], JSON.stringify(r.written));
  assert.equal(asked.length, 2);
  assert.deepEqual([asked[0].model, asked[0].reasoning, asked[0].provider, asked[0].response_format.type], ["openai/gpt-oss-120b", { effort: "low" }, { data_collection: "deny" }, "json_schema"]);
  // Both go out with the template's words: record never posts the model's text.
  assert.deepEqual(r.auto.map((x) => [x.id, x.publish]).sort(), [["pattern:a:threads", "published"], ["pattern:b:threads", "published"]]);
  assert.equal(posted.length, 2);
  assert.ok(posted.every((p) => p.text.includes("Breakout line 3570.54") && !p.text.includes("The breakout line is at") && !p.text.includes("Target")), JSON.stringify(posted));
  assert.deepEqual(draftEvents(d.sql, "pattern:a:threads").map((x) => x.action).sort(), ["approved", "drafted", "published", "publishing", "write_recorded"]);
  assert.equal(draftEvents(d.sql, "pattern:a:threads").find((x) => x.action === "write_recorded").detail, "would_keep");
  assert.match(draftEvents(d.sql, "pattern:b:threads").find((x) => x.action === "write_recorded").detail, /number_added/);
  const rows = orCalls(d);
  assert.deepEqual(rows.map((c) => [c.purpose, c.provider, c.model, c.status, c.mode, c.outcome, c.cost_usd]), [
    ["write:threads", "openrouter", "openai/gpt-oss-120b", "ok", "record", "kept", 0.0001],
    ["write:threads", "openrouter", "openai/gpt-oss-120b", "ok", "record", "failed", 0.0001]]);
  assert.match(rows[1].outcome_reason, /number_added/);
  const stored = JSON.stringify([rows, draftEvents(d.sql, "pattern:a:threads"), draftEvents(d.sql, "pattern:b:threads")]);
  assert.ok(!stored.includes("The breakout line is at") && !stored.includes("Target 3427.31") && !stored.includes("or-test"), "never the model's text, never the key");
  assert.equal((await runSchedule(e, { now: T0 + 10 * 60_000, fetcher })).written, undefined, "each draft is measured once");
  assert.equal(asked.length, 2);
  // The readout: per task and channel, counts and dollars only.
  const kr = await get(e, "/api/studio/agent/kept-rate?days=1", T0 + 11 * 60_000);
  assert.deepEqual([kr.days, kr.provider, kr.openrouter], [1, "all", { mode: "record", has_key: true, model: "openai/gpt-oss-120b", tasks: ["write", "slides", "frames", "reel", "audit_summary"], daily_cap_usd: 1 }]);
  assert.equal(kr.rows.length, 1);
  const row = kr.rows[0];
  assert.deepEqual([row.task, row.channel, row.provider, row.mode, row.calls, row.answered, row.kept, row.failed, row.kept_pct, row.usd], ["write", "threads", "openrouter", "record", 2, 2, 1, 1, 50, 0.0002]);
  assert.ok(row.reasons.some((x) => x.reason === "number_added" && x.calls === 1), JSON.stringify(row.reasons));
  assert.deepEqual([kr.total.calls, kr.total.kept, kr.total.kept_pct], [2, 1, 50]);
  assert.ok(!JSON.stringify(kr).includes("3570.54") && !JSON.stringify(kr).includes("or-test"));
  assert.equal((await get(e, "/api/studio/agent/kept-rate?days=1&provider=anthropic", T0 + 11 * 60_000)).rows.length, 0);
  assert.equal((await get(e, "/api/studio/agent/kept-rate?days=99", T0 + 11 * 60_000)).days, 30);
  assert.equal((await handle(req("/api/studio/agent/kept-rate"), e, opts)).status, 403, "studio only: no token, no readout");
  assert.equal((await handle(req("/api/studio/agent/kept-rate", { method: "POST", body: {}, token: person }), e, opts)).status, 405, "read only");
  // The studio's Agent tab: the switch, the spend against $1, the measured writes.
  const page = await get(e, "/api/studio/agent", T0 + 12 * 60_000);
  assert.deepEqual([page.model.openrouter.mode, page.model.openrouter.has_key, page.model.openrouter.today_calls, page.model.openrouter.today_usd, page.model.openrouter.daily_cap_usd, page.model.openrouter.gate.ready],
    ["record", true, 2, 0.0002, 1, true]);
  assert.deepEqual(page.write.recent.map((x) => x.action), ["write_recorded", "write_recorded"]);
  assert.ok(!JSON.stringify(page).includes("or-test"));
  // Live (the owner's flip, never a session's): the kept rewrite is what goes out.
  const liveEnv = { ...e, OPENROUTER_MODE: "live" };
  addDrafts(d.sql, [{ id: "pattern:c:threads", channel: "threads", kind: "pattern", text: TEMPLATE, status: "pending" }], { now: T0 + 20 * 60_000 });
  answers.push(GOOD);
  const live = await runSchedule(liveEnv, { now: T0 + 25 * 60_000, fetcher });
  assert.deepEqual([live.written.written, live.written.kept, live.written.recorded], [1, 0, undefined], JSON.stringify(live.written));
  assert.ok(posted.at(-1).text.includes("The breakout line is at 3570.54."), "the written text went out");
  assert.deepEqual(orCalls(d).at(-1).mode, "live");
  assert.equal(orCalls(d).at(-1).outcome, "kept");
  // Off (the code's default): no call to OpenRouter; with no other key the template stays.
  const offEnv = { ...e, OPENROUTER_MODE: undefined };
  addDrafts(d.sql, [{ id: "pattern:d:threads", channel: "threads", kind: "pattern", text: TEMPLATE, status: "pending" }], { now: T0 + 30 * 60_000 });
  answers.push("should never be asked");
  await runSchedule(offEnv, { now: T0 + 35 * 60_000, fetcher });
  assert.equal(answers.length, 1, "no model call");
  assert.equal(asked.length, 3);
  assert.ok(posted.at(-1).text.includes("Breakout line 3570.54"));
});

test("OpenRouter in record for a carousel's slides and a reel's words: asked and judged, the template's words stay; live uses the kept ones", async () => {
  const { carouselDraft } = await import("../src/agent/carousel.mjs");
  const { checkContentDraft } = await import("../src/guardian.mjs");
  const { BRANDS } = await import("../src/brands.mjs");
  const brand = BRANDS.cryptophys ?? Object.values(BRANDS)[0];
  const CLOSE = "2026-12-01T22:00:00.000Z", at = Date.parse("2026-12-01T22:09:00Z");
  const A = { price: 4118.4, closed: { D1: CLOSE }, zones_by_chart: { D1: [{ role: "supply", low: 4151.8, high: 4155, metrics: [] }, { role: "demand", low: 4060, high: 4065.5, metrics: [] }] } };
  const draft = () => carouselDraft(A, CLOSE, "threads", { check: ({ text }) => checkContentDraft({ text, chart: true, decisionTimes: [], allowLevels: true, now: at }) });
  const { env: e, d } = env({ OPENROUTER_API_KEY: "or-test", OPENROUTER_MODE: "record", AGENTS: OR_KERNEL, PUBLIC_DELAY_HOURS: "0" });
  saveStudioSetting(d.sql, { key: "agent_replies", value: { about_lede_ok: true }, actor: "owner" });
  saveStudioSetting(d.sql, { key: "agent_write", value: { enabled: true, kinds: ["carousel", "key_levels"] }, actor: "owner" }, { now: at });
  const user = (init) => JSON.parse(JSON.parse(init.body).messages.find((m) => m.role === "user").content);
  const slidesFetch = async (u, init) => orAnswer(JSON.stringify({ slides: user(init).slides.map((x) => ({ n: x.n, title: x.n === 1 ? "Gold after the daily close" : x.title, body: x.body })) }));
  // Slides, record: one call, its verdict kept, the template's slides unchanged.
  const rec = [draft()];
  const before = JSON.stringify(rec[0].slides);
  const r = await rewordCards(e, desk(e), rec, { now: at, closed: CLOSE, fetcher: slidesFetch });
  assert.deepEqual([r.length, r[0].recorded, r[0].would_keep, r[0].would_write], [1, true, true, [1]], JSON.stringify(r));
  assert.equal(JSON.stringify(rec[0].slides), before, "record: the template's slides are what is rendered");
  assert.deepEqual(orCalls(d).map((c) => [c.purpose, c.provider, c.mode, c.outcome]), [["slides:threads", "openrouter", "record", "kept"]]);
  // Slides, live: the kept title is applied.
  const liveEnv = { ...e, OPENROUTER_MODE: "live" };
  const on = [draft()];
  const lr = await rewordCards(liveEnv, desk(liveEnv), on, { now: at, closed: CLOSE, fetcher: slidesFetch });
  assert.deepEqual(lr[0].written, [1]);
  assert.equal(on[0].slides[0].title, "Gold after the daily close");
  // The reel's words: record returns none (the template's words are spoken), and keeps the verdict either way.
  const text = "Education · XAUUSD key-level map · Tuesday, 1 December 2026\nPrice when read: 4118.40\n\nSupply zones (sell area):\n• 4124.00–4125.00 (1H)\n\nDemand zones (buy area):\n• 4101.00–4104.50 (1H)\n\nChart by TradingView.\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.";
  const reel = { id: "levels:H1:test:youtube", kind: "key_levels", channel: "youtube", text, decision_times: "[]", status: "needs_video" };
  const reelFetch = (title) => async (u, init) => orAnswer(JSON.stringify({ title, lines: user(init).lines }));
  assert.equal(await reelWords(e, reel, brand, { now: at, fetcher: reelFetch("Gold map, 1 December 2026") }), null, "record: the template's words");
  assert.equal(await reelWords(e, reel, brand, { now: at, fetcher: reelFetch("Risk-free map, 1 December 2026") }), null);
  assert.deepEqual(orCalls(d).filter((c) => c.purpose === "reel:youtube").map((c) => [c.mode, c.outcome]), [["record", "kept"], ["record", "failed"]]);
  assert.equal((await reelWords(liveEnv, reel, brand, { now: at, fetcher: reelFetch("Gold map, 1 December 2026") })).title, "Gold map, 1 December 2026", "live: the kept words");
  // A reply, a comment and the narration never reach OpenRouter, in record or live.
  for (const ee of [e, liveEnv]) assert.equal(await voiceFor(ee, reel, brand, { now: at, fetcher: async (u) => { throw new Error(`unexpected ${u}`); } }).then((v) => v?.provider ?? null).catch((x) => `threw ${x.message}`), null);
  assert.ok(!orCalls(d).some((c) => /^(reply|comment|narration)/.test(c.purpose)));
});
