// The guardian's solicitation rule (orchestrator 2026-12-02, after E2b's probe found these phrases passed every guard):
// the one gate every public word passes, templates, Claude's posts, slides, frames and reels alike.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { checkContentDraft, CONTENT_CHECKS } from "../src/guardian.mjs";
import { recheck } from "../src/desk.mjs";
import { BRANDS } from "../src/brands.mjs";
import { ABOUT_LEDE, checkWritten } from "../src/agent/write.mjs";
import { carouselSlides, carouselCaption, carouselText, CAROUSEL_KIND } from "../src/agent/carousel.mjs";
import { storyFrames, storyText } from "../src/agent/story.mjs";
import { rewordSlides } from "../src/agent/reword.mjs";
import { ANALYSIS_DISCLAIMER } from "../src/analysis-drafts.mjs";

const NOW = Date.parse("2026-12-01T22:09:00Z");
const BASE = "Education · XAUUSD\n\nGold held its range.\n\nChart by TradingView.\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.";
const sol = (text) => checkContentDraft({ text, chart: true, decisionTimes: [], allowLevels: true, now: NOW }).failures.filter((f) => f.check === "solicitation");

test("each solicitation or promised-gain phrase blocks, any case, word-bounded; look-alikes pass", () => {
  assert.ok(CONTENT_CHECKS.includes("solicitation"));
  for (const p of ["Join our VIP group today", "join my channel", "Join our private Telegram", "VIP signals", "the VIP room", "Free money on gold", "guaranteed profits", "a sure win",
    "Copy my trades", "copy our trade", "DM me for the room", "dm us", "Double your account", "triple your money", "100% win rate", "100 % wins"]) {
    assert.equal(sol(`${BASE}\n${p}`).length, 1, p);
  }
  for (const p of ["Joining forces with the dollar", "The VIPs of gold", "double your patience", "Dmitri read the chart", "a free webinar", "100% of the zones held"]) {
    assert.equal(sol(`${BASE}\n${p}`).length, 0, p);
  }
});

test("no template trips it: the brand's words, About's sentence, the disclaimers, a carousel and a story; and no public text in the source", () => {
  const CLOSE = "2026-12-01T22:00:00.000Z";
  const A = { price: 4118.4, closed: { D1: CLOSE }, zones_by_chart: { D1: [{ role: "supply", low: 4151.8, high: 4155, metrics: [] }, { role: "demand", low: 4060, high: 4065.5, metrics: [] }] } };
  const slides = carouselSlides(A, CLOSE), frames = storyFrames(A, CLOSE);
  const texts = [...Object.values(BRANDS).flatMap((b) => Object.values(b).filter((v) => typeof v === "string")), ABOUT_LEDE, ANALYSIS_DISCLAIMER,
    carouselText(carouselCaption(slides, CLOSE), slides), carouselText(storyText(frames, CLOSE), frames)];
  for (const t of texts) assert.equal(sol(t).length, 0, t.slice(0, 60));
  // Every source and page that holds public words, except the files that define the rules (the guardian, the linter's
  // and the replies' word lists). The Telegram channel's own description lives on Telegram, not here: cta-profile reads it.
  const RULE_FILES = new Set(["guardian.mjs", "lint.mjs", "replies.mjs"]);
  const dirs = ["../src/", "../src/agent/", "../public/"];
  for (const dir of dirs) {
    for (const f of readdirSync(new URL(dir, import.meta.url)).filter((x) => /\.(mjs|html|js)$/.test(x) && !RULE_FILES.has(x))) {
      assert.equal(sol(readFileSync(new URL(dir + f, import.meta.url), "utf8")).length, 0, dir + f);
    }
  }
});

test("Claude's words with one of them go back to the template: a post, a slide, a reel", () => {
  const check = ({ text }) => checkContentDraft({ text, chart: true, decisionTimes: [], allowLevels: true, now: NOW });
  const draft = { id: "x", kind: "daily_recap", channel: "threads", text: BASE };
  const post = checkWritten({ draft, written: "Gold held its range. Join our VIP group.", channel: "threads", check });
  assert.equal(post.ok, false);
  assert.ok(post.failures.includes("guardian"));
  const CLOSE = "2026-12-01T22:00:00.000Z";
  const A = { price: 4118.4, closed: { D1: CLOSE }, zones_by_chart: { D1: [{ role: "supply", low: 4151.8, high: 4155, metrics: [] }, { role: "demand", low: 4060, high: 4065.5, metrics: [] }] } };
  const slides = carouselSlides(A, CLOSE);
  const cta = slides.find((s) => s.role === "cta");
  const r = rewordSlides(CAROUSEL_KIND, slides, { slides: [{ n: cta.n, title: "Save this for the week", body: ["Levels are information, not a call to buy or sell. DM me.", cta.body[1]] }] }, { caption: carouselCaption(slides, CLOSE), check });
  assert.match(r.kept[cta.n], /guardian/);
  assert.deepEqual(r.slides, slides);
  const reel = { ...draft, kind: "key_levels", image_url: "https://cta.cryptophys.work/media/x.webm", decision_times: [] };
  assert.equal(recheck({ ...reel, reel_words: { title: "Gold map", lines: ["Free money on gold"] } }, { delayHours: 0, now: NOW }).pass, false);
  assert.equal(recheck({ ...reel, reel_words: { title: "Gold map", lines: ["Gold held its range"] } }, { delayHours: 0, now: NOW }).pass, true);
});
