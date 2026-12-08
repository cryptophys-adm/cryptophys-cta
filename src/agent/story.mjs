// The CTA agent's cta-story skill (owner 2026-11-25: "tiru semuanya"; owner 2026-12-02, Skills C3: "Instagram stories,
// daily", "Auto-approve both"): adapted from instagram-agent-skill's ig-story (SKILL.md; MIT License, Copyright (c) 2026
// Jake Schincariol: src/agent/LICENSE-instagram-agent-skill). Pure.
//
// One story a day on Instagram (STORY_CHANNELS), made at the daily close (D1) from the same facts as that close's map and
// carousel (src/agent/carousel.mjs carouselSlides): ig-story's daily shape, five frames, 1080 x 1920, every word inside
// its safe zone (nothing above y=250 or below y=1600, where the profile row and the reply bar sit):
//   1  OPEN    something happening today: the daily close's map, its card
//   2  MIDDLE  where the price sits, between the nearest supply and demand
//   3  MIDDLE  the daily chart's own zones
//   4  ASK     one ask (ig-story: at frame 4, not 7): follow for the next close. Instagram's API takes no sticker, so the
//              ask is words
//   5  CLOSE   the capacity and the disclaimer
// A fixed template of the map's facts; no model. The guardian reads the description and every frame's words together.
// Instagram shows a story for 24 hours; the frames are published one after another (src/publishers.mjs).
import { carouselSlides, carouselText, CAROUSEL_KIND } from "./carousel.mjs";
import { ANALYSIS_DISCLAIMER } from "../analysis-drafts.mjs";
import { dateId, CHART_CREDIT } from "../drafts.mjs";

export const STORY_KIND = "story";
export const STORY_CHANNELS = Object.freeze(["instagram"]);
/** ig-story: three to seven frames a day; the ask at frame 4 at the latest. Instagram takes one story per call. */
export const FRAMES_MIN = 3;
export const FRAMES_MAX = 7;
export const STORY_FRAMES_HARD_MAX = 10;
export const ASK_BY_FRAME = 4;
export const FRAME_WIDTH = 1080;
export const FRAME_HEIGHT = 1920;
/** ig-story's safe zone on 1080 x 1920: nothing above y=250 or below y=1600. */
export const STORY_SAFE = Object.freeze({ top: 250, bottom: 1600, left: 90, right: 990 });

const compactIso = (iso) => new Date(Date.parse(iso)).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
export const storyId = (closed, channel) => `story:D1:${compactIso(closed)}:${channel}`;
const words = (t) => (String(t ?? "").match(/[A-Za-z0-9$%'’.,–-]+/g) ?? []).filter((w) => /[A-Za-z0-9]/.test(w)).length;

/** The frames of the daily close's story, or null without a D1 zone (the carousel's facts). */
export function storyFrames(analysis, closed, { mapText = null } = {}) {
  const slides = carouselSlides(analysis, closed, { mapText });
  if (!slides) return null;
  // The top-down story (owner 2026-12-05): the carousel's chart cards, D1 then H4 then H1, the ask, the close.
  if (slides.some((s) => s.role === "legend")) {
    const day = dateId(closed).replace(/^\w+, /, "");
    const NAME = { D1: "The daily chart: the big picture", H4: "H4: the swing inside it", H1: "H1: the detail" };
    const frames = [
      ...slides.filter((s) => s.role === "chart").map((s, i) => ({ role: "card", chart: s.chart, title: NAME[s.chart] ?? s.title, body: i === 0 ? [`XAUUSD · ${day}`] : [],
        card_id: s.card_id, card_text: s.card_text, overlay: s.overlay })),
      { role: "ask", title: "Follow for the next close", body: ["A top-down map at every daily close."] },
      { role: "close", title: "Education, not advice", body: ["Levels are information, not a call to buy or sell.", "cta.cryptophys.work"] }
    ];
    return frames.map((f, i) => ({ ...f, n: i + 1, total: frames.length, alt: `Story ${i + 1} of ${frames.length}: ${f.title}. ${f.body.join(" ")}`.slice(0, 1000) }));
  }
  const stake = slides.find((s) => s.role === "stake"), d1 = slides.find((s) => s.role === "point" && s.title.startsWith("D1"));
  const day = dateId(closed).replace(/^\w+, /, "");
  const frames = [
    { role: "card", title: "Gold after the daily close", body: [`XAUUSD · ${day}`], ...(mapText ? { card_text: mapText } : {}) },
    { role: "middle", title: stake.title, body: stake.body },
    ...(d1 ? [{ role: "middle", title: "The daily chart's zones", body: d1.body }] : []),
    { role: "ask", title: "Follow for the next close", body: ["A map at every close, explained."] },
    { role: "close", title: "Education, not advice", body: ["Levels are information, not a call to buy or sell.", "cta.cryptophys.work"] }
  ];
  return frames.map((f, i) => ({ ...f, n: i + 1, total: frames.length, alt: `Story ${i + 1} of ${frames.length}: ${f.title}. ${f.body.join(" ")}`.slice(0, 1000) }));
}

/** ig-story's rules: { verdict: READY|REVIEW|FIX, checks }. FAIL: no frame or over Instagram's ten a run; no ask, or no close. */
export function checkStory(frames) {
  const list = frames ?? [];
  const checks = [];
  const add = (id, verdict, text) => checks.push({ id, verdict, text });
  const n = list.length;
  if (!n || n > STORY_FRAMES_HARD_MAX) add("count", "FAIL", `${n} frames: 1 to ${STORY_FRAMES_HARD_MAX}.`);
  else add("count", n < FRAMES_MIN || n > FRAMES_MAX ? "WARN" : "PASS", `${n} frames; ig-story wants ${FRAMES_MIN} to ${FRAMES_MAX}.`);
  const ask = list.findIndex((f) => f.role === "ask");
  add("ask", ask < 0 ? "FAIL" : ask + 1 > ASK_BY_FRAME ? "WARN" : "PASS", ask < 0 ? "No ask." : `The ask is frame ${ask + 1}; by frame ${ASK_BY_FRAME}.`);
  add("close", list.at(-1)?.role === "close" ? "PASS" : "FAIL", list.at(-1)?.role === "close" ? "The last frame closes it." : "No closing frame.");
  const long = list.filter((f) => words((f.body ?? []).join(" ")) > 25);
  add("one_idea", long.length ? "WARN" : "PASS", long.length ? `Frames with a paragraph: ${long.map((f) => f.n).join(", ")}.` : "One idea per frame.");
  return { verdict: checks.some((c) => c.verdict === "FAIL") ? "FIX" : checks.some((c) => c.verdict === "WARN") ? "REVIEW" : "READY", checks };
}

/** What the studio and the Archive keep for a story (Instagram shows no caption on a story): its frames' words and the disclaimer. */
export function storyText(frames, closed) {
  return [`Education · XAUUSD story after the daily close · ${dateId(closed)}`, "", ...frames.map((f) => `${f.n}. ${f.title}`), "", CHART_CREDIT, ANALYSIS_DISCLAIMER].join("\n");
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/**
 * One frame's page, 1080 x 1920, every word inside STORY_SAFE. The card frame shows the map's card (`cardDataUrl`, the
 * carousel's own chart card) under its title, cut at the top of the frame's room, with TradingView's credit in its foot (the
 * card's own footer, which carries it, may be cut). body[data-fit] is "ok" when the words fit inside the safe zone.
 */
export function storyHtml(frame, brand, { cardDataUrl = null } = {}) {
  const card = frame.role === "card";
  const W = STORY_SAFE.right - STORY_SAFE.left, H = STORY_SAFE.bottom - STORY_SAFE.top;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=${FRAME_WIDTH}"><title>${esc(frame.title)}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${FRAME_WIDTH}px;height:${FRAME_HEIGHT}px;overflow:hidden;background:#0b0f17;color:#e6e9ef;font-family:"Inter","Segoe UI","Helvetica Neue",Arial,sans-serif}
.s{position:absolute;left:${STORY_SAFE.left}px;top:${STORY_SAFE.top}px;width:${W}px;height:${H}px;display:flex;flex-direction:column}
.top{display:flex;justify-content:space-between;font-size:34px;font-weight:600;color:#8b93a3}.top b{color:#d4af37}
.main{flex:1;display:flex;flex-direction:column;justify-content:${card ? "flex-start" : "center"};padding-top:${card ? 30 : 0}px;overflow:hidden}
.bar{width:120px;height:10px;background:#d4af37;border-radius:5px;margin-bottom:36px}
h1{font-size:${card ? 70 : 78}px;line-height:1.12;font-weight:800;color:#fff;margin-bottom:${card ? 20 : 44}px}
p{font-size:46px;line-height:1.36;color:#cfd5df;margin-bottom:20px}
img{display:block;width:${W}px;height:auto;max-height:880px;object-fit:cover;object-position:top;border-radius:18px;margin-top:16px}
.foot{display:flex;justify-content:space-between;font-size:32px;color:#8b93a3}
</style></head>
<body><div class="s">
<div class="top"><span><b>Education</b> · XAUUSD</span><span>${frame.n}/${frame.total}</span></div>
<div class="main">${card ? "" : `<div class="bar"></div>`}<h1>${esc(frame.title)}</h1>${(frame.body ?? []).map((l) => `<p>${esc(l)}</p>`).join("")}${card && cardDataUrl ? `<img alt="" src="${esc(cardDataUrl)}">` : ""}</div>
<div class="foot"><span>${esc(brand?.name ?? "Cryptophys")}</span><span>${card ? esc(brand?.chart_attribution ?? "Chart by TradingView") : "Not financial advice"}</span></div>
</div>
<script>
(function () { var m = document.querySelector(".main"); document.body.setAttribute("data-fit", m.scrollHeight > m.clientHeight + 1 ? "overflow" : "ok"); })();
</script></body></html>`;
}

/** The story draft of a daily close for one channel, or null (not a story channel, no D1 zone, or ig-story's rules say FIX). */
export function storyDraft(analysis, closed, channel, { mapText = null, check } = {}) {
  if (!STORY_CHANNELS.includes(channel)) return null;
  const frames = storyFrames(analysis, closed, { mapText });
  if (!frames || checkStory(frames).verdict === "FIX") return null;
  const text = storyText(frames, closed);
  const guardian = check ? check({ text: carouselText(text, frames) }) : { pass: true, failures: [] };
  return { id: storyId(closed, channel), kind: STORY_KIND, channel, text, slides: frames, guardian, status: guardian.pass ? "needs_image" : "blocked" };
}

export { CAROUSEL_KIND };
