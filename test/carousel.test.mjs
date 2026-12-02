// cta-carousel (owner 2026-12-02: "Daily, from the D1 close", "Auto-approve"): the slides from the daily close's map
// (src/agent/carousel.mjs), the Desk's cards (attachSlides, recheck, mediaOf), and the Threads carousel publisher with
// its guards (publishThreadsCarousel, publishTo), each guard tested on its own (orchestrator: "keep the publish guard
// tests explicit").
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { carouselSlides, carouselCaption, carouselDraft, carouselText, checkCarousel, carouselId, slideHtml, CAROUSEL_CHANNELS, SLIDE_MARGIN } from "../src/agent/carousel.mjs";
import { checkContentDraft } from "../src/guardian.mjs";
import { addDrafts, getDraft, attachSlides, mediaOf, decideDraft, recheck, isStale, LEVEL_KINDS } from "../src/desk.mjs";
import { publishThreadsCarousel, publishTo, THREADS_CAROUSEL_LIMITS, THREADS_BASE } from "../src/publishers.mjs";
import { chartMapText } from "../src/analysis-drafts.mjs";
import { BRANDS } from "../src/brands.mjs";

const CLOSE = "2026-12-01T22:00:00.000Z";
const NOW = Date.parse("2026-12-01T22:09:00Z");
const A = {
  at: "2026-12-01T22:09:00Z", price: 4118.4, closed: { D1: CLOSE, H4: CLOSE, H1: CLOSE },
  zones_by_chart: {
    D1: [{ role: "supply", low: 4151.8, high: 4155, strength: "strong", metrics: [] }, { role: "demand", low: 4060, high: 4065.5, strength: "medium", metrics: [] }],
    H4: [{ role: "supply", low: 4132, high: 4134.2, metrics: [] }, { role: "demand", low: 4092.1, high: 4094, metrics: [] }],
    H1: [{ role: "supply", low: 4124, high: 4125, metrics: [] }, { role: "demand", low: 4101, high: 4104.5, metrics: [] }]
  }
};
const guardian = ({ text }) => checkContentDraft({ text, chart: true, decisionTimes: [], allowLevels: true, now: NOW });
const sqlite = () => {
  const db = new DatabaseSync(":memory:");
  return { exec(q, ...b) { const s = db.prepare(q); const out = /^\s*SELECT|\bRETURNING\b/i.test(q) ? s.all(...b) : (s.run(...b), []); return { toArray: () => out.map((r) => ({ ...r })) }; } };
};
const hex = (n) => n.toString(16).padStart(32, "0");
const cardsFor = (slides, { url = (i) => `https://cta.cryptophys.work/media/${hex(i + 1)}.jpg` } = {}) => slides.map((x, i) => ({ mediaId: hex(i + 1), data: "AAAA", bytes: 3, imageUrl: url(i), alt: x.alt }));
const numbersIn = (t) => new Set((String(t).match(/\d+(?:\.\d+)?/g) ?? []).filter((n) => n.includes(".")));

test("the slides: ig-carousel's shape (cover, stake, the map's card, a chart a slide, recap, one ask), numbered, from the map's facts only", () => {
  const slides = carouselSlides(A, CLOSE, { mapText: "map" });
  assert.deepEqual(slides.map((s) => s.role), ["cover", "stake", "chart", "point", "point", "point", "recap", "cta"]);
  assert.deepEqual(slides.map((s) => `${s.n}/${s.total}`), ["1/8", "2/8", "3/8", "4/8", "5/8", "6/8", "7/8", "8/8"]);
  assert.equal(slides[2].card_text, "map");
  assert.ok(slides.every((s) => s.alt.startsWith(`Slide ${s.n} of 8: `)));
  // Every price on a slide is one the analysis holds (no number of its own).
  const facts = new Set([A.price, ...Object.values(A.zones_by_chart).flat().flatMap((z) => [z.low, z.high])].map((x) => x.toFixed(2)));
  for (const s of slides) for (const n of numbersIn([s.title, ...s.body].join(" "))) assert.ok(facts.has(n), `${n} on slide ${s.n}`);
  assert.deepEqual(checkCarousel(slides), { verdict: "READY", checks: checkCarousel(slides).checks });
  assert.equal(carouselSlides({ ...A, zones_by_chart: { H4: A.zones_by_chart.H4 } }, CLOSE), null, "no D1 zone: no carousel (it is the daily close's)");
  // A chart without zones is left out; still 6 slides or more.
  const twoCharts = carouselSlides({ ...A, zones_by_chart: { D1: A.zones_by_chart.D1, H1: [] } }, CLOSE);
  assert.deepEqual(twoCharts.map((s) => s.role), ["cover", "stake", "chart", "point", "recap", "cta"]);
});

test("ig-carousel's rules: FIX outside Threads' 2 to 20 or without the one ask; REVIEW for a long cover, headline or slide", () => {
  const slides = carouselSlides(A, CLOSE);
  assert.equal(checkCarousel(slides.slice(0, 1)).verdict, "FIX");
  assert.equal(checkCarousel(Array.from({ length: 21 }, (_, i) => ({ ...slides[3], n: i + 1 }))).verdict, "FIX");
  assert.equal(checkCarousel(slides.slice(0, -1)).verdict, "FIX", "no closing ask");
  const long = slides.map((s) => (s.role === "cover" ? { ...s, title: "One two three four five six seven" } : s));
  assert.equal(checkCarousel(long).checks.find((c) => c.id === "cover").verdict, "WARN");
  const wordy = slides.map((s) => (s.role === "stake" ? { ...s, body: [Array(30).fill("word").join(" ")] } : s));
  assert.equal(checkCarousel(wordy).checks.find((c) => c.id === "one_idea").verdict, "WARN");
  assert.equal(checkCarousel(wordy).verdict, "REVIEW");
});

test("the draft: Threads and Instagram (E3), needs its cards, the caption is Job B with one ask, and the guardian reads the caption and every slide", () => {
  assert.deepEqual(CAROUSEL_CHANNELS, ["threads", "instagram"]);
  const d = carouselDraft(A, CLOSE, "threads", { mapText: chartMapText(A, { charts: ["D1", "H4", "H1"], closed: CLOSE }, { channel: "threads" }), check: guardian });
  assert.equal(d.id, "carousel:D1:20261201T220000Z:threads");
  assert.equal(d.id, carouselId(CLOSE, "threads"));
  assert.deepEqual([d.kind, d.status, d.guardian.pass], ["carousel", "needs_image", true]);
  assert.match(d.text, /^Education · XAUUSD levels after the daily close, in 8 cards/);
  assert.match(d.text, /Save it for the week\./);
  assert.match(d.text, /Chart by TradingView\./);
  assert.match(d.text, /not financial advice\.$/);
  assert.ok(d.text.length <= 500);
  for (const c of ["telegram", "x", "youtube", "tiktok"]) assert.equal(carouselDraft(A, CLOSE, c, { check: guardian }), null, c);
  // Instagram (E3): the same slides; its caption carries TradingView's credit once and Instagram's hashtags.
  const ig = carouselDraft(A, CLOSE, "instagram", { check: guardian });
  assert.deepEqual([ig.id, ig.status, ig.guardian.pass], ["carousel:D1:20261201T220000Z:instagram", "needs_image", true]);
  assert.equal(ig.text.match(/Chart by TradingView/g).length, 1);
  assert.match(ig.text, /#XAUUSD/);
  // A slide's words are public words: a signal on one blocks the whole draft.
  const text = carouselText(d.text, [...d.slides.slice(0, -1), { ...d.slides.at(-1), body: ["Buy now, entry 4101 with a stop loss."] }]);
  assert.equal(guardian({ text }).pass, false);
  assert.match(carouselText("cap", d.slides), /^cap\nGold levels after the daily close\n/);
});

test("the slide page: words inside the 120-pixel margin, the number and the brand on every slide, escaped", () => {
  const brand = BRANDS["xauusd-ai-cta"];
  const s = carouselSlides(A, CLOSE)[3];
  const html = slideHtml({ ...s, title: "</h1><script>x()</script>" }, brand);
  assert.equal(SLIDE_MARGIN, 120);
  assert.match(html, /\.s\{position:absolute;left:120px;top:120px;width:840px;height:1110px/);
  assert.match(html, /<span>4\/8<\/span>/);
  assert.match(html, /XAUUSD AI · Cryptophys/);
  assert.match(html, /cta\.cryptophys\.work/);
  assert.doesNotMatch(html, /<script>x\(\)/);
  assert.ok([...html.matchAll(/font-size:(\d+)px/g)].every((m) => Number(m[1]) >= 32), "type no smaller than 32 px");
});

test("the Desk: the slides are stored with the draft; attachSlides refuses anything but one valid card per slide of a carousel waiting for its cards", () => {
  const sql = sqlite();
  const d = carouselDraft(A, CLOSE, "threads", { check: guardian });
  addDrafts(sql, [d, { id: "levels:x:threads", kind: "key_levels", channel: "threads", text: "Education · map\n\nEducational analysis by Cryptophys. Not financial advice.", status: "needs_image" }], { now: NOW });
  assert.deepEqual(getDraft(sql, d.id).slides.map((s) => s.role), d.slides.map((s) => s.role));
  const cards = cardsFor(d.slides);
  assert.deepEqual(attachSlides(sql, { id: "nope", cards }), { ok: false, error: "no such draft" });
  assert.deepEqual(attachSlides(sql, { id: "levels:x:threads", cards }), { ok: false, error: "not a carousel or a story" });
  assert.equal(attachSlides(sql, { id: d.id, cards: cards.slice(1) }).error, "one card per slide, 2 to 20");
  assert.equal(attachSlides(sql, { id: d.id, cards: cardsFor(d.slides, { url: (i) => `http://cta.cryptophys.work/media/${hex(i + 1)}.jpg` }) }).error, "bad card", "https only");
  assert.equal(attachSlides(sql, { id: d.id, cards: cardsFor(d.slides, { url: (i) => `https://cta.cryptophys.work/media/${hex(i + 1)}.webm` }) }).error, "bad card", "a JPEG card");
  assert.equal(attachSlides(sql, { id: d.id, cards: cardsFor(d.slides, { url: () => "https://evil.example/x.jpg" }) }).error, "bad card", "this site's /media/<id>.jpg");
  assert.equal(attachSlides(sql, { id: d.id, cards: cards.map((c, i) => (i === 2 ? { ...c, mediaId: "zz" } : c)) }).error, "bad card");
  assert.equal(getDraft(sql, d.id).status, "needs_image", "nothing stored by a refusal");
  const r = attachSlides(sql, { id: d.id, cards }, { now: NOW });
  assert.deepEqual([r.ok, r.status], [true, "pending"]);
  const got = getDraft(sql, d.id);
  assert.equal(got.image_url, cards[0].imageUrl, "the cover is the draft's image");
  assert.deepEqual(got.slides.map((s) => s.image_url), cards.map((c) => c.imageUrl));
  assert.equal(attachSlides(sql, { id: d.id, cards }).error, "the draft is pending, not needs_image", "never twice");
  // A card is public only once its draft is approved (the media route's rule).
  assert.equal(mediaOf(sql, hex(3)).draft_status, "pending");
  decideDraft(sql, { id: d.id, decision: "approve", actor: "auto-approve" }, { now: NOW + 60_000 });
  assert.equal(mediaOf(sql, hex(3)).draft_status, "approved");
});

test("the guardian on a stored carousel reads every slide, and a carousel expires 2 hours after it is made, like a map", () => {
  const d = { ...carouselDraft(A, CLOSE, "threads", { check: guardian }), image_url: "https://cta.cryptophys.work/media/" + hex(1) + ".jpg", decision_times: [] };
  assert.equal(recheck(d, { now: NOW }).pass, true);
  const bad = { ...d, slides: d.slides.map((s) => (s.role === "cta" ? { ...s, body: ["Buy now: entry 4101, stop loss 4090."] } : s)) };
  assert.equal(recheck(bad, { now: NOW }).pass, false, "a signal on a slide fails the draft");
  assert.ok(LEVEL_KINDS.includes("carousel"));
  assert.equal(isStale({ ...d, created_at: new Date(NOW).toISOString() }, { now: NOW + 2 * 3_600_000 + 1 }), true);
});

test("publishThreadsCarousel's guards, each refused before any call: 2 to 20 cards, https only, this site's /media/<id>.jpg only, an account", async () => {
  let calls = 0;
  const fetcher = async () => { calls += 1; return Response.json({}); };
  const account = { user_id: "1", access_token: "tok" };
  const card = (i) => `https://cta.cryptophys.work/media/${hex(i)}.jpg`;
  assert.deepEqual(THREADS_CAROUSEL_LIMITS, { min: 2, max: 20 });
  await assert.rejects(publishThreadsCarousel({ account, text: "t", imageUrls: [card(1)], fetcher }), /2 to 20 cards, not 1/);
  await assert.rejects(publishThreadsCarousel({ account, text: "t", imageUrls: Array.from({ length: 21 }, (_, i) => card(i + 1)), fetcher }), /not 21/);
  await assert.rejects(publishThreadsCarousel({ account, text: "t", imageUrls: [card(1), card(2).replace("https", "http")], fetcher }), /public https card URLs/);
  await assert.rejects(publishThreadsCarousel({ account, text: "t", imageUrls: [card(1), "https://evil.example/a.jpg"], fetcher }), /public https card URLs/);
  await assert.rejects(publishThreadsCarousel({ account, text: "t", imageUrls: [card(1), card(2).replace(".jpg", ".webm")], fetcher }), /public https card URLs/);
  await assert.rejects(publishThreadsCarousel({ account: { user_id: "", access_token: "" }, text: "t", imageUrls: [card(1), card(2)], fetcher }), /not configured/);
  assert.equal(calls, 0, "no call before every guard passes");
});

test("publishThreadsCarousel: an item container per card (in order, is_carousel_item), each FINISHED, then the CAROUSEL container with the text and topic tag, then one publish", async () => {
  const log = [];
  let n = 100;
  const fetcher = async (url, init) => {
    const u = new URL(url), body = init?.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : Object.fromEntries(u.searchParams);
    log.push({ method: init?.method ?? "GET", path: u.pathname, body });
    if (u.pathname === "/v1.0/me") return Response.json({ id: "1" });
    if (u.pathname.endsWith("/threads") && (init?.method ?? "GET") === "POST") return Response.json({ id: String(n++) });
    if (u.pathname.endsWith("/threads_publish")) return Response.json({ id: "999" });
    return Response.json({ status: "FINISHED" });
  };
  const urls = [1, 2, 3].map((i) => `https://cta.cryptophys.work/media/${hex(i)}.jpg`);
  const r = await publishThreadsCarousel({ account: { user_id: "1", access_token: "tok" }, text: "Education · cards\n\nNot financial advice.\n#XAUUSD #gold", imageUrls: urls, fetcher, sleep: async () => {} });
  assert.deepEqual(r, { remote_id: "999", container_id: "103", items: ["100", "101", "102"] });
  const creates = log.filter((x) => x.method === "POST" && x.path.endsWith("/threads"));
  assert.deepEqual(creates.slice(0, 3).map((x) => [x.body.media_type, x.body.image_url, x.body.is_carousel_item]), urls.map((u) => ["IMAGE", u, "true"]));
  const c = creates[3].body;
  assert.deepEqual([c.media_type, c.children, c.topic_tag], ["CAROUSEL", "100,101,102", "XAUUSD"]);
  assert.equal(c.text, "Education · cards\n\nNot financial advice.", "no hashtag line on Threads");
  assert.ok(!("image_url" in c));
  const statusPolls = log.filter((x) => x.method === "GET" && /^\/v1\.0\/(100|101|102|103)$/.test(x.path)).map((x) => x.path.slice(6));
  for (const id of ["100", "101", "102", "103"]) assert.ok(statusPolls.includes(id), `status of ${id} read before going on`);
  const pubs = log.filter((x) => x.path.endsWith("/threads_publish"));
  assert.deepEqual(pubs.map((x) => x.body.creation_id), ["103"], "one publish, of the carousel");
  assert.ok(log.findIndex((x) => x.path.endsWith("/threads_publish")) > log.findIndex((x) => x.path === "/v1.0/103"), "published only after the carousel reads FINISHED");
});

test("publishThreadsCarousel: a failed item stops everything; a carousel that errors is never published; a publish Meta took is recovered, not sent again", async () => {
  const urls = [1, 2].map((i) => `https://cta.cryptophys.work/media/${hex(i)}.jpg`);
  const account = { user_id: "1", access_token: "tok" };
  const make = ({ itemStatus = "FINISHED", carouselStatus = "FINISHED", publishFails = false, after = "FINISHED" } = {}) => {
    const log = []; let n = 100;
    const fetcher = async (url, init) => {
      const u = new URL(url), m = init?.method ?? "GET";
      log.push(`${m} ${u.pathname}`);
      if (u.pathname === "/v1.0/me") return Response.json({ id: "1" });
      if (m === "POST" && u.pathname.endsWith("/threads")) return Response.json({ id: String(n++) });
      if (u.pathname.endsWith("/threads_publish")) return publishFails ? Response.json({ error: { message: "temporary", code: 2 } }, { status: 500 }) : Response.json({ id: "999" });
      if (u.pathname === "/v1.0/1/threads") return Response.json({ data: [{ id: "555", text: "Education · cards", timestamp: new Date().toISOString() }] });
      const id = u.pathname.split("/").pop();
      const status = id === "102" ? (log.some((l) => l.includes("threads_publish")) ? after : carouselStatus) : itemStatus;
      return Response.json(status === "ERROR" ? { status, error_message: "bad image" } : { status });
    };
    return { log, fetcher };
  };
  const a = make({ itemStatus: "ERROR" });
  await assert.rejects(publishThreadsCarousel({ account, text: "Education · cards", imageUrls: urls, fetcher: a.fetcher, sleep: async () => {} }), /threads item 1 status/);
  assert.ok(!a.log.some((l) => l.includes("threads_publish")), "no publish after a failed item");
  const b = make({ carouselStatus: "ERROR" });
  await assert.rejects(publishThreadsCarousel({ account, text: "Education · cards", imageUrls: urls, fetcher: b.fetcher, sleep: async () => {} }), /threads status/);
  assert.ok(!b.log.some((l) => l.includes("threads_publish")), "a carousel that errors is never published");
  const c = make({ publishFails: true, after: "PUBLISHED" });
  const r = await publishThreadsCarousel({ account, text: "Education · cards", imageUrls: urls, fetcher: c.fetcher, sleep: async () => {} });
  assert.deepEqual([r.recovered, r.remote_id], [true, "555"]);
  assert.equal(c.log.filter((l) => l.includes("threads_publish")).length, 1, "never sent twice");
});

test("publishTo: a carousel draft goes out as a carousel or not at all (never its cover alone); the dry run lists every request, no token", async () => {
  const account = { user_id: "1", access_token: "EAAsecret123" };
  const slides = [1, 2, 3].map((i) => ({ image_url: `https://cta.cryptophys.work/media/${hex(i)}.jpg` }));
  const dry = await publishTo("threads", { account, draft: { kind: "carousel", text: "Education · cards", image_url: slides[0].image_url, slides }, dryRun: true });
  assert.equal(dry.requests.length, 5);
  assert.deepEqual(dry.requests.slice(0, 3).map((x) => x.params.is_carousel_item), ["true", "true", "true"]);
  assert.equal(dry.requests[3].params.media_type, "CAROUSEL");
  assert.equal(dry.requests[4].url, `${THREADS_BASE}/1/threads_publish`);
  assert.ok(!JSON.stringify(dry).includes("EAAsecret123"), "no token in the dry run");
  // Its slides lost (or never rendered): refused, even with a cover.
  await assert.rejects(publishTo("threads", { account, draft: { kind: "carousel", text: "t", image_url: slides[0].image_url, slides: null }, dryRun: true }), /not 0/);
  await assert.rejects(publishTo("threads", { account, draft: { kind: "carousel", text: "t", image_url: slides[0].image_url, slides: [{ title: "no card yet" }, ...slides.slice(1)] }, dryRun: true }), /public https card URLs/);
  // Any other kind: the single post, as before.
  const single = await publishTo("threads", { account, draft: { kind: "key_levels", text: "t", image_url: slides[0].image_url }, dryRun: true });
  assert.equal(single.requests[0].params.media_type, "IMAGE");
});

test("E3: Instagram's carousel publisher: 2 to 10 of this site's cards, one item a card, the CAROUSEL with the caption, then publish; any failing step stops it, named; publishTo sends a carousel as a carousel", async () => {
  const { publishInstagramCarousel, INSTAGRAM_CAROUSEL_LIMITS } = await import("../src/publishers.mjs");
  assert.deepEqual(INSTAGRAM_CAROUSEL_LIMITS, { min: 2, max: 10 });
  const account = { access_token: "IGAAtoken", user_id: "9" };
  const card = (i) => `https://cta.cryptophys.work/media/${hex(i)}.jpg`;
  await assert.rejects(publishInstagramCarousel({ account, caption: "c", imageUrls: [card(1)] }), /2 to 10/);
  await assert.rejects(publishInstagramCarousel({ account, caption: "c", imageUrls: Array.from({ length: 11 }, (_, i) => card(i)) }), /2 to 10/);
  await assert.rejects(publishInstagramCarousel({ account, caption: "c", imageUrls: [card(1), "https://evil.example/x.jpg"] }), /this site's public https card URLs/);
  const log = [];
  let n = 100;
  const ok = async (url, init) => {
    const u = String(url), m = init?.method ?? "GET";
    const body = init?.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : null;
    log.push({ m, u, body });
    if (u.includes("/me?")) return Response.json({ user_id: "9" });
    if (m === "POST" && u.endsWith("/9/media")) return Response.json({ id: String(n++) });
    if (u.endsWith("/media_publish")) return Response.json({ id: "post-1" });
    return Response.json({ status_code: "FINISHED" });
  };
  const r = await publishInstagramCarousel({ account, caption: "The caption", imageUrls: [card(1), card(2), card(3)], fetcher: ok, sleep: async () => {} });
  assert.deepEqual([r.remote_id, r.items], ["post-1", ["100", "101", "102"]]);
  const posts = log.filter((x) => x.m === "POST");
  assert.deepEqual(posts.slice(0, 3).map((x) => [x.body.is_carousel_item, x.body.image_url]), [["true", card(1)], ["true", card(2)], ["true", card(3)]]);
  assert.deepEqual([posts[3].body.media_type, posts[3].body.children, posts[3].body.caption], ["CAROUSEL", "100,101,102", "The caption"]);
  assert.equal(posts[4].body.creation_id, "103");
  // A failing item stops everything: nothing is published.
  const fails = [];
  const bad = async (url, init) => {
    const u = String(url), m = init?.method ?? "GET";
    fails.push(u);
    if (u.includes("/me?")) return Response.json({ user_id: "9" });
    if (m === "POST" && u.endsWith("/9/media")) return fails.filter((x) => x.endsWith("/9/media")).length === 2 ? Response.json({ error: { message: "bad image", code: 9004 } }, { status: 400 }) : Response.json({ id: "1" });
    return Response.json({ status_code: "FINISHED" });
  };
  await assert.rejects(publishInstagramCarousel({ account, caption: "c", imageUrls: [card(1), card(2)], fetcher: bad, sleep: async () => {} }), /instagram carousel item 2/);
  assert.ok(!fails.some((u) => u.endsWith("/media_publish")));
  // publishTo: an Instagram carousel goes out as a carousel (dry run shows the requests).
  const dry = await publishTo("instagram", { account, draft: { kind: "carousel", text: "cap", slides: [{ image_url: card(1) }, { image_url: card(2) }] }, dryRun: true });
  assert.equal(dry.requests.at(-2).params.media_type, "CAROUSEL");
});
