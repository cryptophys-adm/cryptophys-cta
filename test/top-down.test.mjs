// The top-down carousel, story and reel (owner 2026-12-05, through the orchestrator: "setuju"): from xauusd's
// structure_map, the cover over the H1 card, the D1, H4 and H1 chart-only cards, a legend, the closing slide; every
// detail in the caption. The story follows the carousel's cards; the reel goes D1 → H4 → H1, outlining each zone it names.
import test from "node:test";
import assert from "node:assert/strict";
import { chartMapText, ZONE_SET_CONFLUENCE } from "../src/analysis-drafts.mjs";
import { carouselSlides, carouselDraft, carouselCaption, checkCarousel, carouselText, slideHtml, topDownCharts, LEGEND } from "../src/agent/carousel.mjs";
import { storyFrames, storyDraft, checkStory } from "../src/agent/story.mjs";
import { renderCarousel } from "../src/render.mjs";
import { videoScript, videoHtml, topDownLines, topDownLayout, REEL_LEGEND, TOP_DOWN_END_SECONDS } from "../src/video.mjs";
import { checkContentDraft } from "../src/guardian.mjs";
import { cardSize } from "../src/card.mjs";
import { BRANDS } from "../src/brands.mjs";
import { CHART_CREDIT } from "../src/drafts.mjs";

const brand = Object.values(BRANDS)[0];
const D1c = "2026-12-04T00:00:00.000Z", H4c = "2026-12-04T20:00:00.000Z", H1c = "2026-12-04T21:00:00.000Z";
const NOW = Date.parse("2026-12-04T22:09:00Z");
const z = (chart, o) => ({ chart, type: "Order Block", strength: "medium", freshness: "fresh", validators: [], ...o });
const P = 4000;
const zonesAt = (chart, s) => [
  z(chart, { name: `${chart} Supply Order Block`, side: "supply", low: P + 6 * s, high: P + 8.5 * s, strength: "strong", pd: "premium", where: "above" }),
  z(chart, { name: `${chart} Demand Breaker`, type: "Breaker", side: "demand", low: P - 7.5 * s, high: P - 5 * s, pd: "discount", where: "below" }),
  z(chart, { name: `${chart} Supply Fair Value Gap`, type: "Fair Value Gap", side: "supply", low: P + 11 * s, high: P + 12 * s, strength: "weak", pd: "premium", where: "above" })];
const A = {
  at: "2026-12-04T22:01:00.000Z", price: P, zone_set: ZONE_SET_CONFLUENCE, closed: { D1: D1c, H4: H4c, H1: H1c },
  zones: [], zones_by_chart: { H1: [], H4: [], D1: [] },
  structure: { D1: { trend: "up", label: "HH/HL", event: { kind: "BOS", dir: "up", tier: "swing", bars_ago: 5, level: P - 40 } },
    H4: { trend: "down", label: "LH/LL", event: { kind: "CHoCH", dir: "down", tier: "swing", bars_ago: 6, level: P + 10 } } },
  structure_map: { version: "cryptophys.structure-map.v2", zones_by_chart: { D1: zonesAt("D1", 20), H4: zonesAt("H4", 10), H1: zonesAt("H1", 4) },
    range: { D1: { high: P + 300, low: P - 200, high_kind: "weak", low_kind: "strong" }, H4: { high: P + 140, low: P - 100 }, H1: { high: P + 56, low: P - 40 } }, levels_to_watch: [] },
  liquidity_targets: []
};
const check = ({ text }) => checkContentDraft({ text, chart: true, decisionTimes: [], allowLevels: true, now: NOW });
const mapText = (channel) => chartMapText(A, { charts: ["D1", "H4", "H1"], closed: D1c }, { channel });
const ADVICE = /\b(buy|sell|entry|entries|stop|sl|tp|target|lot|rating)\b/i;

test("TD1 the top-down carousel: cover over the H1 card, D1 → H4 → H1 chart cards, the legend, the closing slide; READY", () => {
  const slides = carouselSlides(A, D1c, { mapText: mapText("threads") });
  assert.deepEqual(slides.map((s) => s.role), ["cover", "chart", "chart", "chart", "legend", "cta"]);
  assert.deepEqual(slides.filter((s) => s.role === "chart").map((s) => s.chart), ["D1", "H4", "H1"]);
  assert.equal(slides[0].title, "XAUUSD · top-down key-level map");
  assert.equal(slides[0].cover_chart, "H1");
  for (const s of slides.filter((x) => x.role === "chart")) {
    assert.equal(s.overlay.chart, s.chart);
    assert.equal(s.overlay.structure, true);
    assert.ok(s.overlay.zones.length >= 1 && s.overlay.zones.every((x) => x.chart === s.chart));
    assert.match(s.card_id, new RegExp(`^levels:${s.chart}:`));
    assert.match(s.card_text, new RegExp(`key-level map · ${s.chart} close`));
  }
  assert.ok(slides[1].overlay.range && slides[1].overlay.range.high_kind === "weak");
  assert.deepEqual(slides[4].body, [...LEGEND]);
  for (const s of slides) assert.doesNotMatch([s.title, ...s.body].join(" "), ADVICE, s.role);
  const c = checkCarousel(slides);
  assert.equal(c.verdict, "READY", JSON.stringify(c.checks));
  assert.ok(!c.checks.some((x) => x.id === "recap"));
  // a chart without a zone is skipped; D1 without a zone: no top-down carousel
  const noH4 = { ...A, structure_map: { ...A.structure_map, zones_by_chart: { ...A.structure_map.zones_by_chart, H4: [] } } };
  assert.deepEqual(topDownCharts(noH4, D1c).map((x) => x.chart), ["D1", "H1"]);
  assert.equal(checkCarousel(carouselSlides(noH4, D1c)).verdict, "REVIEW");
  const noD1 = { ...A, structure_map: { ...A.structure_map, zones_by_chart: { ...A.structure_map.zones_by_chart, D1: [] } } };
  assert.equal(carouselSlides(noD1, D1c), null);
});

test("TD2 the caption is the close's map (every detail), its first line the carousel's, TradingView's credit on every channel; the guardian passes", () => {
  for (const channel of ["threads", "instagram"]) {
    const d = carouselDraft(A, D1c, channel, { mapText: mapText(channel), check });
    assert.ok(d, channel);
    const lines = d.text.split("\n");
    assert.match(lines[0], /^Education · XAUUSD top-down key-level map · D1 → H4 → H1 · /);
    assert.deepEqual(lines.slice(1, 4), mapText(channel).split("\n").slice(1, 4));
    assert.equal(d.text.split(CHART_CREDIT).length, 2, `${channel}: the credit once`);
    assert.ok(d.text.length <= 500 || channel !== "threads");
    assert.equal(d.guardian.pass, true, JSON.stringify(d.guardian.failures));
    assert.equal(check({ text: carouselText(d.text, d.slides) }).pass, true);
  }
  assert.equal(carouselCaption(carouselSlides(A, D1c), D1c, { channel: "threads" }), null, "no map text, no caption");
});

test("TD3 the slides' pages: the cover's title over its card, the legend's names in gold; every word fits", () => {
  const slides = carouselSlides(A, D1c);
  const cover = slideHtml(slides[0], brand, { cardDataUrl: "data:image/jpeg;base64,AAAA" });
  assert.match(cover, /<img class="bg" alt="" src="data:image\/jpeg;base64,AAAA">/);
  assert.match(cover, /Chart by TradingView/);
  assert.doesNotMatch(slideHtml(slides[0], brand), /class="bg"/);
  const legend = slideHtml(slides[4], brand);
  assert.match(legend, /<p><b>Order Block<\/b> the last opposite candle/);
  assert.match(legend, /<p><b>BOS, CHoCH<\/b>/);
  // the carousel's chart cards keep its 4:5 page
  assert.equal(cardSize({ kind: "key_levels", id: slides[1].card_id, page: "portrait" }).height, 1350);
  assert.equal(cardSize({ kind: "key_levels", id: slides[1].card_id }).height, 982);
});

const fakeBrowser = (pages) => async () => ({
  newPage: async () => ({ setViewport: async () => {}, setContent: async (html) => { pages.push(html); }, evaluate: async () => "ok",
    screenshot: async () => { const b = new Uint8Array(9_000); b[0] = 0xff; b[1] = 0xd8; return b; } }),
  close: async () => {}
});
const jpegOf = (n) => { const b = new Uint8Array(30_000 + n); b[0] = 0xff; b[1] = 0xd8; return b; };

test("TD4 renderCarousel: one card per chart slide (its own overlay, the 4:5 page), the cover over the H1 card", async () => {
  const d = carouselDraft(A, D1c, "threads", { mapText: mapText("threads"), check });
  const cards = [], pages = [];
  const out = await renderCarousel(d, brand, { launch: fakeBrowser(pages), card: async (x) => { cards.push(x); return jpegOf(cards.length); } });
  assert.equal(out.length, 6);
  assert.deepEqual(cards.map((x) => [x.overlay.chart, x.page, x.kind]), [["D1", "portrait", "key_levels"], ["H4", "portrait", "key_levels"], ["H1", "portrait", "key_levels"]]);
  assert.deepEqual(cards.map((x) => x.id), d.slides.filter((s) => s.role === "chart").map((s) => s.card_id));
  assert.equal(out[1].bytes.length, 30_001);
  assert.equal(pages.length, 3, "cover, legend, closing slide");
  const h1 = Buffer.from(jpegOf(3)).toString("base64");
  assert.ok(pages[0].includes(`data:image/jpeg;base64,${h1}`), "the cover is over the H1 card");
});

test("TD5 the story follows the carousel's cards: D1, H4, H1, then the ask (frame 4) and the close; each card frame its card", async () => {
  const frames = storyFrames(A, D1c);
  assert.deepEqual(frames.map((f) => [f.role, f.chart ?? null]), [["card", "D1"], ["card", "H4"], ["card", "H1"], ["ask", null], ["close", null]]);
  assert.equal(checkStory(frames).verdict, "READY");
  const d = storyDraft(A, D1c, "instagram", { mapText: mapText("instagram"), check });
  assert.equal(d.guardian.pass, true, JSON.stringify(d.guardian.failures));
  const cards = [], pages = [];
  await renderCarousel(d, brand, { launch: fakeBrowser(pages), card: async (x) => { cards.push(x); return jpegOf(cards.length); } });
  assert.deepEqual(cards.map((x) => [x.overlay.chart, x.page ?? null]), [["D1", null], ["H4", null], ["H1", null]]);
  assert.equal(pages.length, 5);
  for (let i = 0; i < 3; i++) assert.ok(pages[i].includes(Buffer.from(jpegOf(i + 1)).toString("base64")), `frame ${i + 1} shows its card`);
});

const reelDraft = () => {
  const frames = topDownCharts(A, D1c).map(({ chart, closed, card_id, card_text, overlay }) => ({ chart, closed, card_id, card_text, overlay }));
  return { id: "reel:D1:20261204T000000Z:instagram", kind: "reel", channel: "instagram", text: mapText("instagram"), overlay: { ...frames[0].overlay, frames } };
};

test("TD6 the reel's lines: per chart, its structure and its zones (unpassed first, two at most), each over its chart's card", () => {
  const d = reelDraft();
  const { lines, meta } = topDownLines(d.overlay.frames);
  assert.equal(lines[0], "D1 structure: up, last BOS up");
  assert.equal(lines[1], "D1 supply 4120.00–4170.00: Order Block");
  for (const c of ["D1", "H4", "H1"]) assert.ok(lines.some((l) => l.startsWith(`${c} demand `)), `${c}: one a side`);
  assert.deepEqual(meta.map((m) => m.card), lines.map((l) => ["D1", "H4", "H1"].indexOf(l.slice(0, 2))));
  assert.ok(meta.filter((m) => m.zone != null).every((m) => Number.isInteger(m.zone)));
  for (const l of lines) assert.doesNotMatch(l, ADVICE);
  const s = videoScript(d, brand);
  assert.equal(s.title, "Gold top-down: D1, H4, H1");
  assert.deepEqual(s.charts, ["D1", "H4", "H1"]);
  assert.deepEqual(s.legend, [...REEL_LEGEND]);
  assert.ok(s.plan.seconds >= 15 && s.plan.seconds <= 30, `${s.plan.seconds}s`);
  assert.equal(s.plan.end.dur, TOP_DOWN_END_SECONDS);
  assert.deepEqual(s.plan.lines.map((x) => x.at), lines.map((_, i) => i));
  assert.ok(s.plan.checks.every((c) => c.verdict === "PASS"), JSON.stringify(s.plan.checks.map((c) => [c.id, c.verdict, c.text])));
  // Claude's words only with the same count of lines (each stays over its chart)
  assert.equal(videoScript(d, brand, { words: { title: "x", lines: ["one"] } }).title, "Gold top-down: D1, H4, H1");
  // the voiced reel: each line beat over its own chart's card
  const beats = [{ role: "hook", text: "h", start: 0, seconds: 2 }, ...lines.map((text, i) => ({ role: "line", line: i, text, start: 2 + i * 2, seconds: 2 })),
    { role: "outro", text: "o", start: 2 + lines.length * 2, seconds: 3 }];
  const v = videoScript(d, brand, { voice: { title: "Gold top-down", beats, seconds: 5 + lines.length * 2 } });
  assert.deepEqual(v.plan.lines.map((x) => x.at), [0, ...lines.map((_, i) => i)]);
});

test("TD7 the reel's page: every card, each card's zone bands, the legend on the end card", () => {
  const s = videoScript(reelDraft(), brand);
  const zones = [[{ label: "D1 Supply Order Block · strong", role: "supply", top: 300, bottom: 340 }], [], []];
  const html = videoHtml(["data:image/jpeg;base64,AA", "data:image/jpeg;base64,BB", "data:image/jpeg;base64,CC"], s, { zones });
  const data = JSON.parse(/var D = (\{.*\});\n/.exec(html)[1]);
  assert.deepEqual(data.cards.length, 3);
  assert.equal(data.topDown, true);
  assert.deepEqual(data.zones, zones);
  assert.deepEqual(data.script.legend, [...REEL_LEGEND]);
  assert.deepEqual(data.charts, ["D1", "H4", "H1"]);
  // the single-card video as before
  const one = JSON.parse(/var D = (\{.*\});\n/.exec(videoHtml("data:image/jpeg;base64,AA", videoScript({ kind: "key_levels", text: "Education · x\nline" }, brand)))[1]);
  assert.equal(one.topDown, false);
  assert.equal(one.cards.length, 1);
  const L = topDownLayout(700);
  assert.ok(L.chart.h >= 780 && L.lines.y + L.lines.h <= 1440 && L.lines.h >= 100, JSON.stringify(L));
});

test("TD8 without a structure map the carousel and story are as before (text slides, the recap)", () => {
  const old = { ...A, structure_map: undefined, zone_set: undefined, zones_by_chart: { D1: [{ role: "supply", low: 4100, high: 4110 }, { role: "demand", low: 3900, high: 3910 }], H4: [], H1: [] } };
  const slides = carouselSlides(old, D1c);
  assert.ok(slides.some((s) => s.role === "recap") && !slides.some((s) => s.role === "legend"));
  assert.ok(storyFrames(old, D1c).some((f) => f.role === "middle"));
});

test("TD9 a trimmed caption never ends on a heading whose lines were all cut", async () => {
  const { finish } = await import("../src/analysis-drafts.mjs");
  const { TEXT_LIMITS } = await import("../src/channels.mjs");
  const zone = (i) => `- zone line ${i} ${"x".repeat(90)}`;
  const lines = ["Education · title", "", "D1:", zone(1), zone(2), zone(3), "", "H4:", "Area to watch, ahead (above price):", zone(4), zone(5), zone(6)];
  const text = finish(lines, "threads", { chart: true });
  assert.ok(text && text.length <= TEXT_LIMITS.threads);
  const body = text.split("\n");
  assert.ok(!body.includes("H4:"), "no empty H4 heading");
  assert.ok(!body.some((l) => l.startsWith("Area to watch")), "no empty sub-heading");
  assert.ok(body.includes("D1:") && body.includes(zone(1)));
  // A caption that fits is not touched, even if a line ends with a colon.
  const short = ["Education · title", "", "Note:"];
  assert.ok(finish(short, "threads").startsWith(short.join("\n") + "\n"));
});
