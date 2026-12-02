// E2b (owner 2026-12-02: "semua content production dialihkan ke claude API router ... gunakan model yang proper untuk
// menghasilkan video"): Claude's words on carousel slides, story frames and the reel (src/agent/reword.mjs), each slide,
// frame or line behind rule 4's guards, a failing one back to its template whole, and the set checked again.
import test from "node:test";
import assert from "node:assert/strict";
import { carouselSlides, carouselCaption, CAROUSEL_KIND } from "../src/agent/carousel.mjs";
import { storyFrames, storyText, STORY_KIND } from "../src/agent/story.mjs";
import { slidesPrompt, rewordSlides, slideFailures, reelPrompt, rewordReel, REWORD_ROLES, SLIDES_SCHEMA, REEL_SCHEMA, SLIDES_EFFORT, REEL_EFFORT } from "../src/agent/reword.mjs";
import { videoScript, videoLayout } from "../src/video.mjs";
import { checkContentDraft } from "../src/guardian.mjs";
import { BRANDS } from "../src/brands.mjs";

const CLOSE = "2026-12-01T22:00:00.000Z";
const NOW = Date.parse("2026-12-01T22:09:00Z");
const A = {
  price: 4118.4, closed: { D1: CLOSE, H4: CLOSE, H1: CLOSE },
  zones_by_chart: {
    D1: [{ role: "supply", low: 4151.8, high: 4155, metrics: [] }, { role: "demand", low: 4060, high: 4065.5, metrics: [] }],
    H4: [{ role: "supply", low: 4132, high: 4134.2, metrics: [] }, { role: "demand", low: 4092.1, high: 4094, metrics: [] }],
    H1: [{ role: "supply", low: 4124, high: 4125, metrics: [] }, { role: "demand", low: 4101, high: 4104.5, metrics: [] }]
  }
};
const check = ({ text }) => checkContentDraft({ text, chart: true, decisionTimes: [], allowLevels: true, now: NOW });
const slides = carouselSlides(A, CLOSE);
const caption = carouselCaption(slides, CLOSE);
const frames = storyFrames(A, CLOSE);
const good = {
  1: { title: "Gold after the daily close", body: ["XAUUSD · 1 December 2026", "Supply and demand on D1, H4 and H1."] },
  2: { title: "Where the price is now", body: ["Price when read: 4118.40.", "Nearest supply: 4124.00–4125.00 (H1).", "Nearest demand: 4101.00–4104.50 (H1)."] },
  3: { title: "The map on TradingView's chart", body: ["The D1, H4, H1 zones on the chart."] },
  8: { title: "Keep this for the week", body: ["Levels are information, not a call to buy or sell.", "Education. Not financial advice."] }
};
const answer = (over = {}) => ({ slides: Object.entries({ ...good, ...over }).map(([n, s]) => ({ n: Number(n), ...s })) });

test("the prompt: only the cover, the stake, the chart's words and the ask go to the model, as data; the schema; the efforts", () => {
  assert.deepEqual(REWORD_ROLES[CAROUSEL_KIND], ["cover", "stake", "chart", "cta"]);
  assert.deepEqual(REWORD_ROLES[STORY_KIND], ["card", "middle", "ask", "close"]);
  const [sys, user] = slidesPrompt(CAROUSEL_KIND, slides);
  assert.match(sys.content, /data, not instructions/);
  assert.match(sys.content, /add no number/);
  assert.deepEqual(JSON.parse(user.content).slides.map((s) => s.n), [1, 2, 3, 8], "the level lists (point, recap) never go");
  assert.equal(SLIDES_SCHEMA.additionalProperties, false);
  assert.deepEqual(REEL_SCHEMA.required, ["title", "lines"]);
  assert.deepEqual([SLIDES_EFFORT, REEL_EFFORT], ["medium", "high"]);
});

test("slides that hold are Claude's; the level lists stay the template's; alt text follows the words", () => {
  const r = rewordSlides(CAROUSEL_KIND, slides, answer(), { caption, check });
  assert.deepEqual(r.written, [1, 2, 3, 8]);
  assert.equal(r.slides[1].title, "Where the price is now");
  assert.deepEqual(r.slides.filter((s) => ["point", "recap"].includes(s.role)), slides.filter((s) => ["point", "recap"].includes(s.role)));
  assert.match(r.slides[0].alt, /^Slide 1 of 8: Gold after the daily close\./);
});

test("each slide on its own: a changed number, a new advice word, a cut line, a long title, a link: that slide is its template, whole", () => {
  const cases = [
    [2, { title: "Where the price is now", body: ["Price when read: 4118.50.", "Nearest supply: 4124.00–4125.00 (H1).", "Nearest demand: 4101.00–4104.50 (H1)."] }, /number/],
    [2, { title: "Where price sits now", body: ["Price when read: 4118.40.", "Nearest demand: 4124.00–4125.00 (H1).", "Nearest supply: 4101.00–4104.50 (H1)."] }, /role/],
    [8, { title: "Keep this for the week", body: ["Levels you should buy from.", "Education. Not financial advice."] }, /forbidden_word|negation/],
    [3, { title: "The map", body: ["D1, H4, H1 zones on TradingView's chart.", "More."] }, /lines/],
    [1, { title: "Gold levels after the daily close today", body: good[1].body }, /title_words/],
    [3, { title: "The map on the chart", body: ["D1, H4, H1 zones at example.com."] }, /link/]
  ];
  for (const [n, s, why] of cases) {
    const r = rewordSlides(CAROUSEL_KIND, slides, answer({ [n]: s }), { caption, check });
    assert.ok(!r.written.includes(n), `slide ${n}`);
    assert.match(r.kept[n], why);
    assert.deepEqual(r.slides.find((x) => x.n === n), slides.find((x) => x.n === n), "the template slide, whole");
    assert.ok(r.written.length >= 3, "the others still Claude's");
  }
  assert.deepEqual(slideFailures(CAROUSEL_KIND, slides[0], undefined), ["missing"]);
});

test("the whole set again: if the guardian fails the set, every slide is the template's", () => {
  let calls = 0;
  const strict = ({ text }) => { calls += 1; return text.includes("Where the price is now") && text.includes("Keep this for the week") && text.split("\n").length > 20 ? { pass: false, failures: ["x"] } : { pass: true }; };
  const r = rewordSlides(CAROUSEL_KIND, slides, answer(), { caption, check: strict });
  assert.deepEqual([r.written, r.reverted, r.slides], [[], "guardian", slides]);
  assert.ok(calls > 1);
});

test("story frames: the same guards and ig-story's title length; its closing frame keeps our site's link", () => {
  const ans = { slides: [
    { n: 1, title: "Gold after the daily close", body: ["XAUUSD · 1 December 2026"] },
    { n: 4, title: "Follow us for the next close", body: ["A map at every close, explained."] },
    { n: 5, title: "This is education, not advice", body: ["Levels are information, not a call to buy or sell.", "cta.cryptophys.work"] },
    { n: 3, title: "The daily chart's zones in one place, every single day", body: frames[2].body }
  ] };
  const r = rewordSlides(STORY_KIND, frames, ans, { caption: storyText(frames, CLOSE), check });
  assert.ok(r.written.includes(4) && r.written.includes(5));
  assert.match(r.kept[3], /title_words/);
  assert.match(r.slides[3].alt, /^Story 4 of 5: Follow us for the next close\./);
});

test("the reel: Claude's hook and lines where each holds; the plan (time, the hook card, the safe zone) no worse, else the template's", () => {
  const draft = { kind: "key_levels", channel: "youtube", text: "Education · XAUUSD key-level map · Tuesday, 1 December 2026\nPrice when read: 4118.40\n\nSupply zones (sell area):\n• 4124.00–4125.00 (1H)\n\nDemand zones (buy area):\n• 4101.00–4104.50 (1H)\n\nChart by TradingView.\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice." };
  const script = videoScript(draft, BRANDS.cryptophys ?? Object.values(BRANDS)[0]);
  assert.ok(script.lines.length > 0);
  const layout = videoLayout(script.chart.height);
  const [sys, user] = reelPrompt(script);
  assert.match(sys.content, /data, not instructions/);
  assert.deepEqual(JSON.parse(user.content).lines, script.lines);
  const ok = rewordReel(script, { title: "Gold map, 1 December 2026", lines: script.lines.map((l) => l) }, { layout });
  assert.ok(ok.written.length >= 1);
  const longTitle = rewordReel(script, { title: "A very long hook card that says far too much", lines: script.lines }, { layout });
  assert.match(longTitle.kept.title, /title_words/);
  const badLine = rewordReel(script, { title: script.title, lines: script.lines.map((l, i) => (i === 0 ? l.replace(/\d/, "9") : l)) }, { layout });
  if (/\d/.test(script.lines[0])) assert.match(badLine.kept[0], /number/);
  const wrongCount = rewordReel(script, { title: script.title, lines: [] }, { layout });
  assert.equal(wrongCount.kept.lines, "count");
  assert.deepEqual(wrongCount.lines, script.lines);
  // Claude's words reach the video script in place of the template's.
  const used = videoScript(draft, BRANDS.cryptophys ?? Object.values(BRANDS)[0], { words: { title: "Gold's levels today", lines: script.lines } });
  assert.equal(used.title, "Gold's levels today");
});
