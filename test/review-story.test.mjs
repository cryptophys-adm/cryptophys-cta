// Skills C3 (owner 2026-12-02: "Weekly review series", "Instagram stories, daily", "Auto-approve both"): cta-repurpose's
// weekly review (src/agent/repurpose.mjs), cta-story's frames (src/agent/story.mjs), the Instagram story publisher and its
// guards (publishInstagramStories, publishTo), and the settings that approve them.
import test from "node:test";
import assert from "node:assert/strict";
import { reviewWeek, reviewPartDue, reviewFacts, reviewLines, reviewDraft, reviewId, recapDay, keepRecapDays, REVIEW_CHANNELS, REVIEW_KEEP_DAYS, REVIEW_MIN_DAYS } from "../src/agent/repurpose.mjs";
import { storyFrames, storyDraft, checkStory, storyHtml, storyText, storyId, STORY_CHANNELS, STORY_SAFE } from "../src/agent/story.mjs";
import { carouselText } from "../src/agent/carousel.mjs";
import { checkContentDraft } from "../src/guardian.mjs";
import { publishInstagramStories, publishTo, INSTAGRAM_STORY_LIMITS } from "../src/publishers.mjs";
import { effectiveSettings, AUTO_KINDS, AUTO_ADDED, defaultSettings, applySettings } from "../src/settings.mjs";
import { kindFamily } from "../src/analysis-drafts.mjs";
import { MULTI_CARD, LEVEL_KINDS, addDrafts, getDraft, framesPublished } from "../src/desk.mjs";
import { DatabaseSync } from "node:sqlite";
import { BRANDS } from "../src/brands.mjs";

const TUE = Date.parse("2026-12-08T05:09:00Z"); // Tuesday 12:09 WIB
const week = reviewWeek(TUE);
const noLevels = (now) => ({ text }) => checkContentDraft({ text, chart: false, decisionTimes: [], allowLevels: false, now });
const hex = (n) => n.toString(16).padStart(32, "0");
const frameUrl = (i) => `https://cta.cryptophys.work/media/${hex(i)}.jpg`;
const at = (day, h = 3) => `2026-12-0${day}T0${h}:00:00Z`;
const posts = [
  { id: "pattern:H1:wedge_rising:confirmed:1:2:threads", kind: "pattern", published_at: at(1) },
  { id: "pattern:H1:wedge_rising:confirmed:1:2:telegram", kind: "pattern", published_at: at(1) },
  { id: "pattern:H4:wedge_rising:confirmed:5:6:threads", kind: "pattern", published_at: at(2) },
  { id: "pattern:M15:diamond_bottom:confirmed:5:6:threads", kind: "pattern", published_at: at(3) },
  { id: "pattern_invalidated:H1:x:threads", kind: "pattern_invalidated", published_at: at(3, 5) },
  { id: "levels:D1+H4+H1:20261201T220000Z:threads", kind: "key_levels", published_at: "2026-12-01T22:10:00Z" },
  { id: "levels:H4+H1:20261202T040000Z:threads", kind: "key_levels", published_at: at(2, 4) },
  { id: "levels:H1:20261202T050000Z:threads", kind: "key_levels", published_at: at(2, 5) },
  { id: "carousel:D1:20261201T220000Z:threads", kind: "carousel", published_at: "2026-12-01T22:20:00Z" },
  { id: "pattern:H1:flag:confirmed:9:9:threads", kind: "pattern", published_at: "2026-11-28T03:00:00Z" } // the week before
];
const days = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"].map((day) => ({ day, bars: 92, buy: 25, sell: 20, wait: 47, main_bias: "NEUTRAL", directional_hits: 24, directional_misses: 21 }));

test("the weekly review's week and days: the last complete WIB week; Tuesday 1, Wednesday 2, Friday 3 at 12:00 WIB, nothing else", () => {
  assert.deepEqual(week, { from: "2026-11-29T17:00:00.000Z", to: "2026-12-06T17:00:00.000Z" }, "Monday 30 Nov to Monday 7 Dec, WIB");
  assert.equal(reviewPartDue(TUE), 1);
  assert.equal(reviewPartDue(TUE + 86_400_000), 2);
  assert.equal(reviewPartDue(TUE + 3 * 86_400_000), 3);
  for (const t of [TUE + 3_600_000, TUE + 2 * 86_400_000, TUE - 86_400_000, TUE + 4 * 86_400_000]) assert.equal(reviewPartDue(t), null);
  assert.equal(reviewId(week, 2, "threads"), "review:2026-11-29:2:threads");
  assert.deepEqual(REVIEW_CHANNELS, ["threads"]);
});

test("the week's facts from our own record: one post per post across channels, inside the week only", () => {
  const f = reviewFacts({ posts, days, week });
  assert.deepEqual(f.patterns, { total: 3, by_chart: { H1: 1, H4: 1, M15: 1 }, top: { name: "Wedge Rising", n: 2 }, invalidated: 1 });
  assert.deepEqual(f.maps, { D1: 1, H4: 1, H1: 1, carousels: 1, trading_days: 5 });
  assert.deepEqual(f.reads, { days: 5, bars: 460, buy: 125, sell: 100, wait: 235, hits: 120, misses: 105, main_bias: "NEUTRAL" });
});

test("the three parts: each stands alone with one ask and the disclaimer, no price (shares and per-day figures), the guardian passes", () => {
  const f = reviewFacts({ posts, days, week });
  const texts = [1, 2, 3].map((p) => reviewDraft(p, f, "threads", { check: noLevels(TUE) }));
  for (const d of texts) {
    assert.deepEqual([d.kind, d.status, d.guardian.pass], ["weekly_review", "pending", true], d.text);
    assert.ok(d.text.length <= 500);
    assert.match(d.text, /^Education · /);
    assert.match(d.text, /not financial advice\.$/);
    assert.doesNotMatch(d.text, /\b\d{3,5}(?:\.\d+)?\b/, "no 3-to-5-digit number (a price to the guardian)");
  }
  assert.match(texts[0].text, /3 chart patterns confirmed on gold last week: 1 on M15, 1 on H1 and 1 on H4\./);
  assert.match(texts[0].text, /Follow to see the next one as it forms\./);
  assert.match(texts[1].text, /27% leaning up, 22% leaning down, 51% waiting\./);
  assert.match(texts[1].text, /53% matched the move\./);
  assert.match(texts[1].text, /Follow for the daily recap\./);
  assert.match(texts[2].text, /1 at daily closes, 1 at 4-hour closes and 1 at hourly closes, plus 1 carousel\./);
  assert.match(texts[2].text, /Save this for the next map\./);
  // The first lines differ (ig-repurpose: vary the hooks).
  assert.equal(new Set(texts.map((d) => d.text.split("\n")[0].split(" · ")[1])).size, 3);
  for (const c of ["telegram", "instagram", "x"]) assert.equal(reviewDraft(1, f, c, { check: noLevels(TUE) }), null, c);
});

test("a part with nothing to say is not posted: no pattern, fewer than 3 recap days, no map; a big week reads as per-day figures", () => {
  const empty = reviewFacts({ posts: [], days: days.slice(0, REVIEW_MIN_DAYS - 1), week });
  assert.deepEqual([1, 2, 3].map((p) => reviewLines(p, empty)), [null, null, null]);
  const many = Array.from({ length: 115 }, (_, i) => ({ id: `levels:H1:202612${String(1 + Math.floor(i / 23)).padStart(2, "0")}T${String(i % 23).padStart(2, "0")}0000Z:threads`, kind: "key_levels", published_at: `2026-12-0${1 + Math.floor(i / 23)}T${String(i % 23).padStart(2, "0")}:10:00Z` }));
  const d = reviewDraft(3, reviewFacts({ posts: many, days, week }), "threads", { check: noLevels(TUE) });
  assert.equal(d.guardian.pass, true, d.text);
  assert.match(d.text, /from last week's maps$/m, "over 99 maps: no count in the hook");
  assert.match(d.text, /about 23 a day at hourly closes/);
});

test("the daily recaps' summaries kept for the review: numbers only, one per day, the newest 21", () => {
  const e = recapDay("2026-12-05T10:00:00Z", { bars: 92, buy: 1, sell: 2, wait: 89, main_bias: "BEARISH", directional_hits: 1, directional_misses: 2, decision_times: ["x"], confirmed_patterns: ["a"] });
  assert.deepEqual(e, { day: "2026-12-05", bars: 92, buy: 1, sell: 2, wait: 89, main_bias: "BEARISH", directional_hits: 1, directional_misses: 2 });
  let list = [];
  for (let i = 0; i < 30; i++) list = keepRecapDays(list, { ...e, day: new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10) });
  assert.equal(list.length, REVIEW_KEEP_DAYS);
  assert.equal(list[0].day, "2026-11-30");
  assert.equal(keepRecapDays(list, { ...e, day: "2026-11-30", bars: 1 }).filter((x) => x.day === "2026-11-30").length, 1, "a day is kept once (the newest)");
});

const A = { price: 4118.4, zones_by_chart: { D1: [{ role: "supply", low: 4151.8, high: 4155 }, { role: "demand", low: 4060, high: 4065.5 }], H4: [{ role: "supply", low: 4132, high: 4134.2 }], H1: [{ role: "demand", low: 4101, high: 4104.5 }] } };
const CLOSE = "2026-12-01T22:00:00.000Z";
const withLevels = ({ text }) => checkContentDraft({ text, chart: true, decisionTimes: [], allowLevels: true, now: Date.parse("2026-12-01T22:10:00Z") });

test("the story: ig-story's shape (open with the map's card, two middles, the ask at frame 4, the close), Instagram only, the guardian on every frame", () => {
  const frames = storyFrames(A, CLOSE, { mapText: "map" });
  assert.deepEqual(frames.map((f) => f.role), ["card", "middle", "middle", "ask", "close"]);
  assert.equal(frames[0].card_text, "map");
  assert.equal(checkStory(frames).verdict, "READY");
  const d = storyDraft(A, CLOSE, "instagram", { mapText: "map", check: withLevels });
  assert.deepEqual([d.id, d.kind, d.status, d.guardian.pass], [storyId(CLOSE, "instagram"), "story", "needs_image", true]);
  assert.equal(d.id, "story:D1:20261201T220000Z:instagram");
  assert.match(d.text, /Chart by TradingView\./, "the card frame shows TradingView's chart");
  assert.match(d.text, /not financial advice\.$/);
  for (const c of ["threads", "telegram", "x", "youtube"]) assert.equal(storyDraft(A, CLOSE, c, { check: withLevels }), null, c);
  assert.deepEqual(STORY_CHANNELS, ["instagram"]);
  assert.equal(storyFrames({ ...A, zones_by_chart: { H4: A.zones_by_chart.H4 } }, CLOSE), null, "no D1 zone: no story");
  const bad = carouselText(d.text, d.slides.map((f) => (f.role === "ask" ? { ...f, body: ["Buy now: entry 4101, stop loss 4090."] } : f)));
  assert.equal(withLevels({ text: bad }).pass, false, "a signal on any frame fails the story");
  assert.equal(checkStory(frames.filter((f) => f.role !== "ask")).verdict, "FIX", "no ask");
  assert.equal(checkStory(frames.slice(0, -1)).verdict, "FIX", "no close");
  assert.equal(checkStory([]).verdict, "FIX");
  assert.equal(storyText(frames, CLOSE).split("\n").filter((l) => /^\d\. /.test(l)).length, 5);
});

test("the story frame page: 1080 x 1920, every word inside y 250 to 1600, the card frame shows the card and TradingView's credit", () => {
  const brand = BRANDS["xauusd-ai-cta"];
  const frames = storyFrames(A, CLOSE);
  assert.deepEqual(STORY_SAFE, { top: 250, bottom: 1600, left: 90, right: 990 });
  const html = storyHtml(frames[0], brand, { cardDataUrl: "data:image/jpeg;base64,AAAA" });
  assert.match(html, /\.s\{position:absolute;left:90px;top:250px;width:900px;height:1350px/);
  assert.match(html, /<img alt="" src="data:image\/jpeg;base64,AAAA">/);
  assert.match(html, /Chart by TradingView/);
  assert.match(html, /<span>1\/5<\/span>/);
  assert.doesNotMatch(storyHtml({ ...frames[1], title: "<script>x()</script>" }, brand), /<script>x\(\)/);
});

test("publishInstagramStories' guards, each refused before any call: 1 to 10 frames, https only, this site's /media/<id>.jpg, an account", async () => {
  let calls = 0;
  const fetcher = async () => { calls += 1; return Response.json({}); };
  const account = { user_id: "9", access_token: "IGAAsecret" };
  assert.deepEqual(INSTAGRAM_STORY_LIMITS, { min: 1, max: 10 });
  await assert.rejects(publishInstagramStories({ account, imageUrls: [], fetcher }), /1 to 10 frames, not 0/);
  await assert.rejects(publishInstagramStories({ account, imageUrls: Array.from({ length: 11 }, (_, i) => frameUrl(i + 1)), fetcher }), /not 11/);
  await assert.rejects(publishInstagramStories({ account, imageUrls: [frameUrl(1).replace("https", "http")], fetcher }), /public https frame URLs/);
  await assert.rejects(publishInstagramStories({ account, imageUrls: ["https://evil.example/a.jpg"], fetcher }), /public https frame URLs/);
  await assert.rejects(publishInstagramStories({ account, imageUrls: [frameUrl(1).replace(".jpg", ".webm")], fetcher }), /public https frame URLs/);
  await assert.rejects(publishInstagramStories({ account: { user_id: "", access_token: "" }, imageUrls: [frameUrl(1)], fetcher }), /not configured/);
  assert.equal(calls, 0);
});

test("publishInstagramStories: each frame a STORIES container, FINISHED, then published, in order; a failed frame stops the run and says how many went out", async () => {
  const make = (failAt = null) => {
    const log = []; let n = 700;
    const fetcher = async (url, init) => {
      const u = new URL(url), m = init?.method ?? "GET", body = init?.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : null;
      log.push({ m, path: u.pathname, body });
      if (u.pathname.endsWith("/me")) return Response.json({ user_id: "9", id: "9" });
      if (m === "POST" && u.pathname.endsWith("/9/media")) return Response.json({ id: String(n++) });
      if (u.pathname.endsWith("/media_publish")) return failAt && body.creation_id === String(700 + failAt - 1) ? Response.json({ error: { message: "rate", code: 4 } }, { status: 400 }) : Response.json({ id: `s${body.creation_id}` });
      return Response.json({ status_code: "FINISHED" });
    };
    return { log, fetcher };
  };
  const account = { user_id: "9", access_token: "IGAAsecret" };
  const urls = [1, 2, 3].map(frameUrl);
  const ok = make();
  const r = await publishInstagramStories({ account, imageUrls: urls, fetcher: ok.fetcher, sleep: async () => {} });
  assert.deepEqual(r, { remote_id: "s700", story_ids: ["s700", "s701", "s702"] });
  const creates = ok.log.filter((x) => x.m === "POST" && x.path.endsWith("/9/media"));
  assert.deepEqual(creates.map((x) => [x.body.media_type, x.body.image_url]), urls.map((u) => ["STORIES", u]));
  assert.ok(!creates.some((x) => "caption" in x.body), "a story has no caption");
  const order = ok.log.filter((x) => x.m === "POST").map((x) => (x.path.endsWith("/media_publish") ? `pub ${x.body.creation_id}` : "create"));
  assert.deepEqual(order, ["create", "pub 700", "create", "pub 701", "create", "pub 702"], "one frame after another");
  const bad = make(2);
  await assert.rejects(publishInstagramStories({ account, imageUrls: urls, fetcher: bad.fetcher, sleep: async () => {} }), (e) => /instagram story 2 of 3 publish \(1 published before\)/.test(e.message) && e.published.length === 1);
  assert.equal(bad.log.filter((x) => x.m === "POST" && x.path.endsWith("/9/media")).length, 2, "nothing after the failed frame");
});

test("publishTo: a story goes out as its frames or not at all (never as a feed post); the dry run lists every request, no token", async () => {
  const account = { user_id: "9", access_token: "IGAAsecret" };
  const slides = [1, 2].map((i) => ({ image_url: frameUrl(i) }));
  const dry = await publishTo("instagram", { account, draft: { kind: "story", text: "t", image_url: slides[0].image_url, slides }, dryRun: true });
  assert.deepEqual(dry.requests.map((x) => x.params.media_type ?? "publish"), ["STORIES", "publish", "STORIES", "publish"]);
  assert.ok(!JSON.stringify(dry).includes("IGAAsecret"));
  await assert.rejects(publishTo("instagram", { account, draft: { kind: "story", text: "t", image_url: slides[0].image_url, slides: null }, dryRun: true }), /not 0/);
  const feed = await publishTo("instagram", { account, draft: { kind: "key_levels", text: "t", image_url: slides[0].image_url }, dryRun: true });
  assert.equal(feed.requests[0].params.caption, "t", "any other kind: the feed post, as before");
});

test("the settings: the review follows the Daily recap, the story is its own kind; the story auto-approves on Instagram by default, and on a row saved before it existed, never over a person's later choice", () => {
  assert.equal(kindFamily("weekly_review"), "daily_recap");
  assert.equal(kindFamily("story"), "story", "its own kind since 2026-12-04 (owner: \"Pisahkan saklarnya\")");
  assert.ok(AUTO_KINDS.includes("story"));
  assert.deepEqual(defaultSettings("instagram").auto_approve, ["story"]);
  assert.deepEqual(defaultSettings("threads").auto_approve, ["key_levels", "pattern", "daily_recap", "warroom", "carousel"]);
  const row = { instagram: { auto_approve: [] } };
  assert.deepEqual(effectiveSettings(row, { instagram: { updated_at: "2026-11-20T00:00:00.000Z" } }).instagram.auto_approve, ["story"], "saved before the story existed: its default");
  assert.deepEqual(effectiveSettings(row, { instagram: { updated_at: "2026-12-03T00:00:00.000Z" } }).instagram.auto_approve, [], "a person's choice after it: kept");
  // orchestrator review of #127: the cutoff is before this change shipped, so a person who turns the story off right
  // after the deploy (here 03:40 UTC on 2 December) keeps it off.
  assert.deepEqual(effectiveSettings(row, { instagram: { updated_at: "2026-12-02T03:40:00.000Z" } }).instagram.auto_approve, [], "saved after the cutoff with the story unticked: stays off");
  assert.ok(Date.parse(AUTO_ADDED.story.since) <= Date.parse("2026-12-02T03:34:00.000Z"), "the cutoff is not in the future of the change");
  assert.deepEqual(effectiveSettings({ threads: { auto_approve: [] } }, { threads: { updated_at: "2026-11-20T00:00:00.000Z" } }).threads.auto_approve, [], "never on another channel");
  assert.equal(AUTO_ADDED.story.since, "2026-12-02T03:34:00.000Z");
  // Instagram's Story kind off: no story; on, with the Key-level map off: the story.
  const story = { id: "story:x", kind: "story", channel: "instagram", text: "t", status: "needs_image" };
  assert.deepEqual(applySettings([story], effectiveSettings({ instagram: { kinds: ["pattern", "daily_recap"] } }, {})), []);
  assert.deepEqual(applySettings([story], effectiveSettings({ instagram: { kinds: ["story"] } }, {})).map((x) => x.id), ["story:x"]);
  assert.deepEqual([MULTI_CARD.story, MULTI_CARD.carousel], [[1, 10], [2, 20]]);
  assert.ok(LEVEL_KINDS.includes("story"), "a story names levels and expires like the map");
  assert.ok(!LEVEL_KINDS.includes("weekly_review"), "the review names no price");
});

test("a story that failed part way resumes after the frames already live: they are kept on the draft, the retry sends only the rest, never the live ones again (orchestrator review of #127)", async () => {
  const db = new DatabaseSync(":memory:");
  const sql = { exec(q, ...b) { const st = db.prepare(q); const out = /^\s*SELECT|\bRETURNING\b/i.test(q) ? st.all(...b) : (st.run(...b), []); return { toArray: () => out.map((r) => ({ ...r })) }; } };
  const slides = [1, 2, 3, 4].map((i) => ({ title: `f${i}`, body: [], image_url: frameUrl(i) }));
  addDrafts(sql, [{ id: "story:x:instagram", kind: "story", channel: "instagram", text: "t", slides, status: "approved" }]);
  assert.deepEqual(framesPublished(sql, { id: "story:x:instagram", ids: ["s1", "s2"] }), { ok: true, live: 2 });
  assert.deepEqual(getDraft(sql, "story:x:instagram").slides.map((x) => x.published_id ?? null), ["s1", "s2", null, null]);
  assert.deepEqual(framesPublished(sql, { id: "story:x:instagram", ids: ["s3"] }), { ok: true, live: 3 }, "the next frames in order");
  assert.equal(framesPublished(sql, { id: "nope", ids: ["a"] }).ok, false);
  // the retry: only frame 4 is sent; the live ids lead the result
  const log = [];
  const fetcher = async (url, init) => {
    const u = new URL(url), m = init?.method ?? "GET", body = init?.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : null;
    log.push({ m, path: u.pathname, body });
    if (u.pathname.endsWith("/me")) return Response.json({ user_id: "9" });
    if (m === "POST" && u.pathname.endsWith("/9/media")) return Response.json({ id: "c4" });
    if (u.pathname.endsWith("/media_publish")) return Response.json({ id: "s4" });
    return Response.json({ status_code: "FINISHED" });
  };
  const account = { user_id: "9", access_token: "IGAAsecret" };
  const r = await publishTo("instagram", { account, draft: getDraft(sql, "story:x:instagram"), fetcher, sleep: async () => {} });
  assert.deepEqual(r, { remote_id: "s1", story_ids: ["s1", "s2", "s3", "s4"] });
  assert.deepEqual(log.filter((x) => x.m === "POST" && x.path.endsWith("/9/media")).map((x) => x.body.image_url), [frameUrl(4)], "only the frame not live yet");
  // every frame live already: nothing is called
  const calls = log.length;
  const all = await publishTo("instagram", { account, draft: { kind: "story", slides: slides.map((x, i) => ({ ...x, published_id: `s${i + 1}` })) }, fetcher });
  assert.deepEqual([all.remote_id, all.resumed, log.length], ["s1", true, calls]);
  // a failure on the resumed run names the frame by its place in the whole story and gives only this run's new ids
  const fail = async (url, init) => {
    const u = new URL(url), m = init?.method ?? "GET";
    if (u.pathname.endsWith("/me")) return Response.json({ user_id: "9" });
    if (m === "POST" && u.pathname.endsWith("/9/media")) return Response.json({ id: "c" });
    if (u.pathname.endsWith("/media_publish")) return Response.json({ error: { message: "rate", code: 4 } }, { status: 400 });
    return Response.json({ status_code: "FINISHED" });
  };
  await assert.rejects(publishInstagramStories({ account, imageUrls: [frameUrl(3), frameUrl(4)], already: ["s1", "s2"], fetcher: fail, sleep: async () => {} }),
    (e) => /instagram story 3 of 4 publish \(2 published before\)/.test(e.message) && e.published.length === 0);
});
