// The CTA agent's cta-carousel skill (owner 2026-11-25: "lengkapi semua tidak boleh ada sebagian, tiru semuanya"; owner
// 2026-12-02, Skills C2: "Daily, from the D1 close", "Auto-approve"): adapted from instagram-agent-skill's ig-carousel
// (SKILL.md; MIT License, Copyright (c) 2026 Jake Schincariol: src/agent/LICENSE-instagram-agent-skill). Pure.
//
// One carousel a day on Threads (CAROUSEL_CHANNELS), made at the daily close (D1) from the same facts as that close's
// key-level map: each chart's nearest supply and demand zones (mapZones, one a side) and the price when read. Never a
// number the map does not hold. ig-carousel's structure, 6 to 10 slides:
//   1  COVER   the hook, six words or fewer, and one line of promise
//   2  STAKE   where the price sits now, between the nearest supply and demand: a second cover, not setup
//   3  CHART   the map's own card (TradingView's chart with our overlay)
//   4+ ONE IDEA PER SLIDE: one chart's supply and demand, a 3-to-7-word headline, at most 25 words under it
//   N  RECAP   every level as one list, the slide people keep
//   N+1 CTA    one action (save it), and that the levels are information, not a signal
// Numbered (3/8), the brand and site on every slide, alt text on each. The words are a fixed template of the map's facts;
// no model writes them. The caption is ig-caption's Job B (line one is the hook, one ask). The guardian checks the caption
// and every slide's words together (`carouselText`), at drafting and again when the cards are attached.
import { mapZones, zoneRange, zoneBasis, smcIct, MAP_CHARTS, ANALYSIS_DISCLAIMER, finish } from "../analysis-drafts.mjs";
import { CHART_CREDIT, dateId } from "../drafts.mjs";

export const CAROUSEL_KIND = "carousel";
/** Threads, and Instagram (E3, owner 2026-12-02: "Channel IG dan Youtube akan dibuka"; manual approval there). */
export const CAROUSEL_CHANNELS = Object.freeze(["threads", "instagram"]);
/** Threads takes 2 to 20 items in a carousel; ig-carousel wants 6 to 10. */
export const THREADS_CAROUSEL_MIN = 2;
export const THREADS_CAROUSEL_MAX = 20;
export const SLIDES_MIN = 6;
export const SLIDES_MAX = 10;
export const COVER_MAX_WORDS = 6;
export const HEADLINE_WORDS = Object.freeze([3, 7]);
export const BODY_MAX_WORDS = 25;
export const SLIDE_WIDTH = 1080;
export const SLIDE_HEIGHT = 1350;
/** ig-carousel: keep the words clear of the outer 120 pixels, where the grid crops. */
export const SLIDE_MARGIN = 120;

const compactIso = (iso) => new Date(Date.parse(iso)).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
/** The carousel of one daily close: "carousel:D1:20261202T000000Z:threads". */
export const carouselId = (closed, channel) => `carousel:D1:${compactIso(closed)}:${channel}`;
const f2 = (x) => Number(x).toFixed(2);
const words = (t) => (String(t ?? "").match(/[A-Za-z0-9$%'’.,–-]+/g) ?? []).filter((w) => /[A-Za-z0-9]/.test(w)).length;

/**
 * The slides of the daily close's carousel, or null when the close has no zone on D1 (the carousel is the daily close's).
 * `closed`: the D1 close (ISO). Each slide { role, title, body: [lines], alt }; the chart slide also { card_text }, the
 * map text its card is drawn from.
 */
export function carouselSlides(analysis, closed, { mapText = null } = {}) {
  const price = Number(analysis?.price);
  const charts = MAP_CHARTS.map((chart) => ({ chart, ...mapZones(analysis?.zones_by_chart?.[chart], analysis?.price, 1) })).filter((c) => c.supply.length || c.demand.length);
  if (!charts.some((c) => c.chart === "D1")) return null;
  const all = charts.flatMap((c) => [...c.supply.map((z) => ({ ...z, chart: c.chart })), ...c.demand.map((z) => ({ ...z, chart: c.chart }))]);
  const nearest = (role) => {
    const list = all.filter((z) => z.role === role);
    if (!Number.isFinite(price)) return list[0] ?? null;
    return list.sort((a, b) => (role === "supply" ? a.low - b.low : b.high - a.high))[0] ?? null;
  };
  const up = nearest("supply"), down = nearest("demand");
  // KEY_LEVEL_SET smc_ict (xauusd #864): each zone also says what it is, "(H4 order block)"; today's zones as before.
  const basis = (z) => { const b = smcIct(analysis) ? zoneBasis(z) : null; return b ? ` (${b})` : ""; };
  const day = dateId(closed).replace(/^\w+, /, "");
  const slides = [
    { role: "cover", title: "Gold levels after the daily close", body: [`XAUUSD · ${day}`, "Supply and demand on D1, H4 and H1."] },
    { role: "stake", title: "Where price sits now", body: [
      ...(Number.isFinite(price) ? [`Price when read: ${f2(price)}.`] : []),
      ...(up ? [`Nearest supply: ${zoneRange(up.low, up.high)} (${up.chart}).`] : []),
      ...(down ? [`Nearest demand: ${zoneRange(down.low, down.high)} (${down.chart}).`] : [])] },
    { role: "chart", title: "The map on the chart", body: [`${charts.map((c) => c.chart).join(", ")} zones on TradingView's chart.`], ...(mapText ? { card_text: mapText } : {}) },
    ...charts.map((c) => ({ role: "point", title: `${c.chart}: supply and demand`, body: [
      ...c.supply.map((z) => `Supply (sell area) ${zoneRange(z.low, z.high)}${basis(z)}`),
      ...c.demand.map((z) => `Demand (buy area) ${zoneRange(z.low, z.high)}${basis(z)}`)] })),
    { role: "recap", title: "Every level in one list", body: charts.flatMap((c) => [...c.supply.map((z) => `${c.chart} supply ${zoneRange(z.low, z.high)}`), ...c.demand.map((z) => `${c.chart} demand ${zoneRange(z.low, z.high)}`)]) },
    { role: "cta", title: "Save this for the week", body: ["Levels are information, not a call to buy or sell.", "Education. Not financial advice."] }
  ];
  return slides.map((s, i) => ({ ...s, n: i + 1, total: slides.length, alt: `Slide ${i + 1} of ${slides.length}: ${s.title}. ${s.body.join(" ")}`.slice(0, 1000) }));
}

/** The caption (ig-caption's Job B: line one is the hook, one ask), with the chart credit and the disclaimer. */
export function carouselCaption(slides, closed, { channel = "threads" } = {}) {
  const charts = slides.filter((s) => s.role === "point").map((s) => s.title.split(":")[0]);
  const lines = [
    `Education · XAUUSD levels after the daily close, in ${slides.length} cards · ${dateId(closed)}`,
    "",
    `The nearest supply and demand on ${charts.join(", ")}, one chart a card, then every level in one list.`,
    "Save it for the week.",
    // finish() adds TradingView's credit itself on Instagram, YouTube and TikTok: once only.
    ...(["instagram", "youtube", "tiktok"].includes(channel) ? [] : ["", CHART_CREDIT])
  ];
  return finish(lines, channel);
}

/** Every word the carousel shows: its caption and each slide's title and lines (the guardian reads them together). */
export const carouselText = (caption, slides) => [String(caption ?? ""), ...(slides ?? []).flatMap((s) => [s.title, ...(s.body ?? [])])].join("\n");

/**
 * ig-carousel's rules on the slides: { verdict: "READY"|"REVIEW"|"FIX", checks: [{ id, verdict: PASS|WARN|FAIL, text }] }.
 * FAIL (FIX): outside Threads' 2 to 20 items, or no closing ask. WARN (REVIEW): outside 6 to 10, a cover over six words, a
 * headline outside 3 to 7 words, a slide with more than 25 words under its headline (the recap, the list, excepted).
 */
export function checkCarousel(slides) {
  const list = slides ?? [];
  const checks = [];
  const add = (id, verdict, text) => checks.push({ id, verdict, text });
  const n = list.length;
  if (n < THREADS_CAROUSEL_MIN || n > THREADS_CAROUSEL_MAX) add("count", "FAIL", `${n} slides: Threads takes ${THREADS_CAROUSEL_MIN} to ${THREADS_CAROUSEL_MAX}.`);
  else if (n < SLIDES_MIN || n > SLIDES_MAX) add("count", "WARN", `${n} slides: ig-carousel wants ${SLIDES_MIN} to ${SLIDES_MAX}.`);
  else add("count", "PASS", `${n} slides.`);
  const cover = list[0];
  add("cover", cover && cover.role === "cover" && words(cover.title) <= COVER_MAX_WORDS ? "PASS" : "WARN", `The cover's hook has ${cover ? words(cover.title) : 0} word(s); six or fewer.`);
  const heads = list.filter((s) => s.role !== "cover").filter((s) => words(s.title) < HEADLINE_WORDS[0] || words(s.title) > HEADLINE_WORDS[1]);
  add("headlines", heads.length ? "WARN" : "PASS", heads.length ? `Headlines outside ${HEADLINE_WORDS.join(" to ")} words: ${heads.map((s) => s.n).join(", ")}.` : `Every headline is ${HEADLINE_WORDS.join(" to ")} words.`);
  const long = list.filter((s) => s.role !== "recap" && words((s.body ?? []).join(" ")) > BODY_MAX_WORDS);
  add("one_idea", long.length ? "WARN" : "PASS", long.length ? `Over ${BODY_MAX_WORDS} words under the headline: slide(s) ${long.map((s) => s.n).join(", ")}; split them.` : `No slide has more than ${BODY_MAX_WORDS} words under its headline.`);
  const last = list.at(-1);
  add("one_ask", last?.role === "cta" ? "PASS" : "FAIL", last?.role === "cta" ? "The last slide is the one ask." : "No closing slide with the one ask.");
  add("recap", list.some((s) => s.role === "recap") ? "PASS" : "WARN", list.some((s) => s.role === "recap") ? "A recap slide lists every level." : "No recap slide.");
  const verdict = checks.some((c) => c.verdict === "FAIL") ? "FIX" : checks.some((c) => c.verdict === "WARN") ? "REVIEW" : "READY";
  return { verdict, checks };
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/**
 * One text slide's page, 1080 x 1350: one accent colour, type no smaller than 32 pixels, every word inside SLIDE_MARGIN,
 * the number (3/8) and the brand on every slide. The chart slide is the map's card itself (src/card.mjs), not this page.
 * body[data-fit] is "ok" when the words fit, else "overflow" (the render refuses it).
 */
export function slideHtml(slide, brand) {
  const cover = slide.role === "cover";
  const title = cover ? 92 : 68, body = cover ? 44 : 40;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=${SLIDE_WIDTH}"><title>${esc(slide.title)}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${SLIDE_WIDTH}px;height:${SLIDE_HEIGHT}px;overflow:hidden;background:#0b0f17;color:#e6e9ef;font-family:"Inter","Segoe UI","Helvetica Neue",Arial,sans-serif}
.s{position:absolute;left:${SLIDE_MARGIN}px;top:${SLIDE_MARGIN}px;width:${SLIDE_WIDTH - 2 * SLIDE_MARGIN}px;height:${SLIDE_HEIGHT - 2 * SLIDE_MARGIN}px;display:flex;flex-direction:column}
.top{display:flex;justify-content:space-between;align-items:center;font-size:32px;font-weight:600;color:#8b93a3}
.top b{color:#d4af37}
.main{flex:1;display:flex;flex-direction:column;justify-content:${cover ? "center" : "flex-start"};padding-top:${cover ? 0 : 70}px;overflow:hidden}
.bar{width:120px;height:10px;background:#d4af37;border-radius:5px;margin-bottom:40px}
h1{font-size:${title}px;line-height:1.12;font-weight:800;color:#fff;margin-bottom:44px}
p{font-size:${body}px;line-height:1.38;color:#cfd5df;margin-bottom:18px}
.recap p{font-size:36px;margin-bottom:10px}
.foot{display:flex;justify-content:space-between;font-size:32px;color:#8b93a3}
</style></head>
<body><div class="s">
<div class="top"><span><b>Education</b> · XAUUSD</span><span>${slide.n}/${slide.total}</span></div>
<div class="main${slide.role === "recap" ? " recap" : ""}"><div class="bar"></div><h1>${esc(slide.title)}</h1>${(slide.body ?? []).map((l) => `<p>${esc(l)}</p>`).join("")}</div>
<div class="foot"><span>${esc(brand?.name ?? "Cryptophys")}</span><span>cta.cryptophys.work</span></div>
</div>
<script>
(function () { var m = document.querySelector(".main"); document.body.setAttribute("data-fit", m.scrollHeight > m.clientHeight + 1 ? "overflow" : "ok"); })();
</script></body></html>`;
}

/**
 * The carousel draft of a daily close for one channel, or null: no D1 zone, or ig-carousel's rules say FIX. `check` is the
 * guardian as the drafter runs it (({ text }) → { pass, failures }), here on the caption and every slide together.
 */
export function carouselDraft(analysis, closed, channel, { mapText = null, check } = {}) {
  if (!CAROUSEL_CHANNELS.includes(channel)) return null;
  const slides = carouselSlides(analysis, closed, { mapText });
  if (!slides || checkCarousel(slides).verdict === "FIX") return null;
  const text = carouselCaption(slides, closed, { channel });
  if (!text) return null;
  const guardian = check ? check({ text: carouselText(text, slides) }) : { pass: true, failures: [] };
  return { id: carouselId(closed, channel), kind: CAROUSEL_KIND, channel, text, slides, guardian, status: guardian.pass ? "needs_image" : "blocked" };
}

export { ANALYSIS_DISCLAIMER };
