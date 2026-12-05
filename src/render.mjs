// The card's screenshot (Browser Run; owner 2026-11-14: the chart image is a TradingView screenshot). The browser
// is given the card page (src/card.mjs) and waits for TradingView's own widget to draw its chart, then for the
// panel to fit; a card whose chart did not load, or whose text does not fit, is never stored. `launch` returns a
// Puppeteer-style browser (the Worker passes `@cloudflare/puppeteer` over the BROWSER binding; the tests a fake).
import { mp4Layout } from "./mp4.mjs";
import { muxVoice } from "./mux.mjs";
import { videoHtml, videoScript, VIDEO_WIDTH, VIDEO_HEIGHT, VIDEO_SECONDS } from "./video.mjs";
import { setWebmDuration, webmDuration } from "./webm.mjs";
import { cardHtml, cardSize, cardChartBox, cardZones, structureZoneTag, chartOf, chartOnly, CARD_WIDTH, CARD_BARS, STRUCTURE_BARS, overlayPrices, overlayExtraPrices, overlayTimes, measureInChart, geometryProblem, harmonicGeometryProblem, overlaySvg } from "./card.mjs";
import { slideHtml, SLIDE_WIDTH, SLIDE_HEIGHT } from "./agent/carousel.mjs";
import { storyHtml, FRAME_WIDTH, FRAME_HEIGHT } from "./agent/story.mjs";

/** Instagram takes a JPEG up to 8 MB; a card under 20 KB is a blank page, not a chart. */
export const MIN_CARD_BYTES = 20_000;
export const MAX_CARD_BYTES = 8_000_000;

/** Renders one draft's card to JPEG bytes. Throws with a short reason when the card is not right. */
/**
 * `onGeometry` (the top-down reel): called with { zones: [{ label, role, top, bottom }] }, each zone's band in the card's
 * pixels, once the overlay is placed.
 */
export async function renderCard(draft, brand, { launch, disclaimers = [], timeoutMs = 30_000, settleMs = 2_500, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), onGeometry = null } = {}) {
  if (typeof launch !== "function") throw new Error("no browser");
  const html = cardHtml(draft, brand, { disclaimers, footerDisclaimer: brand.card_disclaimer });
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: CARD_WIDTH, height: cardSize(draft).height, deviceScaleFactor: 1 });
    // "load", not "networkidle0": TradingView's widget keeps its data connections open, so the network is often never
    // idle for half a second and the card failed with "Navigation timeout of 30000 ms exceeded" (2026-11-16 to 11-19,
    // Threads, Instagram and YouTube drafts). What the card needs is waited for below: the chart's frame, then its canvas.
    // One deadline for the page and the chart's frame (orchestrator review): a bad render fails within timeoutMs, as before.
    const started = Date.now();
    await page.setContent(html, { waitUntil: "load", timeout: timeoutMs });
    const frame = await chartFrame(page, { timeoutMs: Math.max(1_000, timeoutMs - (Date.now() - started)), sleep });
    if (!frame) throw new Error("the TradingView chart did not load");
    await frame.waitForSelector("canvas", { timeout: timeoutMs });
    await sleep(settleMs);
    // The overlay: the chart's own price mapping (read in TradingView's frame), then our SVG layer over it.
    const prices = overlayPrices(draft?.overlay);
    if (prices.length) {
      const confirmed = draft.overlay.pattern?.status === "confirmed" && draft.overlay.pattern.projection != null;
      // A harmonic card: room on the right for the PRZ box and T1/T2.
      const future = draft.overlay.harmonic ? 0.3 : confirmed ? 0.3 : draft.overlay.pattern ? 0.22 : 0.08;
      const geo = await frame.evaluate(measureInChart, { prices, futureShare: future, bars: (draft.overlay.structure ? STRUCTURE_BARS : CARD_BARS)[chartOf(draft)] ?? 70, times: overlayTimes(draft.overlay), extra: overlayExtraPrices(draft.overlay), fit: draft.overlay.structure === true || (chartOnly(draft) && Boolean(draft.overlay.pattern || draft.overlay.harmonic)) });
      const problem = geometryProblem(geo, prices) ?? harmonicGeometryProblem(geo, draft.overlay);
      if (problem) throw new Error(`the overlay cannot be placed (${problem})`);
      const offset = await page.evaluate(() => {
        const f = document.querySelector("#chart iframe")?.getBoundingClientRect(), c = document.getElementById("chart").getBoundingClientRect();
        return f ? { x: f.x - c.x, y: f.y - c.y } : null;
      });
      if (!offset) throw new Error("the overlay cannot be placed (no chart frame)");
      await page.evaluate((svg) => { document.getElementById("overlay").innerHTML = svg; }, overlaySvg(draft.overlay, geo, { frame: offset }));
      if (typeof onGeometry === "function") {
        const y = new Map(prices.map((p, i) => [p, geo.ys[i]])), base = cardChartBox(draft, { disclaimers }).top + offset.y + geo.pane.y;
        onGeometry({ zones: cardZones(draft.overlay).filter((z) => y.has(z.high) && y.has(z.low))
          .map((z) => ({ label: draft.overlay.structure ? structureZoneTag(z) : z.label ?? z.role, role: z.role, top: Math.round(base + y.get(z.high)), bottom: Math.round(base + y.get(z.low)) })) });
      }
      await sleep(Math.min(settleMs, 800)); // TradingView repaints the widened view
    }
    const fit = await page.evaluate(() => document.body.getAttribute("data-fit"));
    if (fit !== "ok") throw new Error(`the panel does not fit (${fit ?? "no fit result"})`);
    const shot = await page.screenshot({ type: "jpeg", quality: 85 });
    const bytes = shot instanceof Uint8Array ? shot : new Uint8Array(shot);
    if (bytes.length < MIN_CARD_BYTES) throw new Error(`the card is too small (${bytes.length} bytes)`);
    if (bytes.length > MAX_CARD_BYTES) throw new Error(`the card is too large (${bytes.length} bytes)`);
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error("the card is not a JPEG");
    return bytes;
  } finally {
    await browser.close().catch(() => {});
  }
}

// ---- A carousel (cta-carousel, src/agent/carousel.mjs): the map's card for its chart slide, a page per text slide ------
/** A text slide is flat colour and words: smaller than a chart card, never under this. */
export const MIN_SLIDE_BYTES = 8_000;

/**
 * Renders a carousel draft's cards in its slides' order: each chart slide is its chart's own card (renderCard: the slide's
 * card_text and overlay, else the draft's; the carousel's 4:5 page), every other slide its page (slideHtml; the top-down
 * cover over its chart's card); a story's frames each their 9:16 page (storyHtml), a card frame with its chart's card
 * inside it, each checked like a card (a JPEG of a sane size, the words fitting). Returns [{ bytes, alt }]. Throws with a
 * short reason, naming the slide, when one is not right.
 */
export async function renderCarousel(draft, brand, { launch, disclaimers = [], timeoutMs = 30_000, card = renderCard, sleep } = {}) {
  if (typeof launch !== "function") throw new Error("no browser");
  // A story (cta-story, src/agent/story.mjs): its frames are 9:16, and its card frames show their chart's card in the page.
  const story = draft?.kind === "story";
  const slides = Array.isArray(draft?.slides) ? draft.slides : [];
  if (slides.length < (story ? 1 : 2)) throw new Error(story ? "a story needs a frame" : "a carousel needs 2 slides or more");
  const out = new Array(slides.length);
  const urls = new Map(), byChart = new Map();
  for (let i = 0; i < slides.length; i++) {
    const s = slides[i];
    if (s.role !== (story ? "card" : "chart")) continue;
    const bytes = await card({ id: s.card_id ?? draft.id, kind: "key_levels", text: s.card_text ?? draft.text, overlay: s.overlay ?? draft.overlay, ...(story ? {} : { page: "portrait" }) },
      brand, { launch, disclaimers, timeoutMs, ...(sleep ? { sleep } : {}) });
    if (story) urls.set(i, `data:image/jpeg;base64,${toBase64(bytes)}`);
    else out[i] = { bytes, alt: s.alt };
    if (s.chart) byChart.set(s.chart, bytes);
  }
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: story ? FRAME_WIDTH : SLIDE_WIDTH, height: story ? FRAME_HEIGHT : SLIDE_HEIGHT, deviceScaleFactor: 1 });
    for (let i = 0; i < slides.length; i++) {
      if (out[i]) continue;
      const s = slides[i], under = !story && s.cover_chart && byChart.get(s.cover_chart);
      await page.setContent(story ? storyHtml(s, brand, { cardDataUrl: urls.get(i) ?? null }) : slideHtml(s, brand, under ? { cardDataUrl: `data:image/jpeg;base64,${toBase64(under)}` } : {}), { waitUntil: "load", timeout: timeoutMs });
      const fit = await page.evaluate(() => document.body.getAttribute("data-fit"));
      if (fit !== "ok") throw new Error(`slide ${i + 1}: the words do not fit (${fit ?? "no fit result"})`);
      const shot = await page.screenshot({ type: "jpeg", quality: 85 });
      const bytes = shot instanceof Uint8Array ? shot : new Uint8Array(shot);
      if (bytes.length < MIN_SLIDE_BYTES || bytes.length > MAX_CARD_BYTES) throw new Error(`slide ${i + 1}: ${bytes.length} bytes`);
      if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error(`slide ${i + 1}: not a JPEG`);
      out[i] = { bytes, alt: s.alt };
    }
  } finally {
    await browser.close().catch(() => {});
  }
  return out;
}

/** The TradingView widget's frame, which its embed script adds after the page loads; polled every 250 ms up to the timeout. */
export async function chartFrame(page, { timeoutMs = 30_000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), everyMs = 250 } = {}) {
  for (let i = 0, n = Math.max(1, Math.ceil(timeoutMs / everyMs)); i <= n; i++) {
    const frame = page.frames().find((f) => /tradingview/i.test(f.url()));
    if (frame) return frame;
    if (i < n) await sleep(everyMs);
  }
  return null;
}

/** Base64 of bytes (the desk keeps the card as text: one form for the Durable Object and node:sqlite). */
export function toBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromBase64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) out[i] = s.charCodeAt(i);
  return out;
}

// ---- The video (YouTube Shorts, TikTok): the card, then a 9:16 recording built from it (src/video.mjs) ----------
/** A video under 200 KB is an empty recording; the publishers take one chunk up to 64 MB. */
export const MIN_VIDEO_BYTES = 200_000;
export const MAX_VIDEO_BYTES = 60_000_000;

/**
 * Renders one draft's video: its card first (the same checks as an Instagram card), then the recording, with the
 * WebM's duration written. Returns { bytes, mime, card }. Throws with a short reason when either is not right.
 */
export async function renderVideo(draft, brand, { launch, disclaimers = [], timeoutMs = 30_000, seconds: asked = null, sleep, card = null, words = null, format: wanted = "webm", voice = null } = {}) {
  if (typeof launch !== "function") throw new Error("no browser");
  // The top-down reel (owner 2026-12-05): one card per chart (D1, H4, H1), each with its zones' bands for the highlights.
  const frames = Array.isArray(draft?.overlay?.frames) ? draft.overlay.frames : [];
  const shots = [];
  for (const f of frames) {
    let zones = [];
    const bytes = await renderCard({ id: f.card_id ?? draft.id, kind: "key_levels", text: f.card_text, overlay: f.overlay }, brand,
      { launch, disclaimers, timeoutMs, ...(sleep ? { sleep } : {}), onGeometry: (g) => { zones = g.zones; } });
    shots.push({ bytes, zones });
  }
  const cardBytes = shots[0]?.bytes ?? card ?? await renderCard(draft, brand, { launch, disclaimers, timeoutMs, ...(sleep ? { sleep } : {}) });
  // The video's length is its plan's (cta-reel, src/agent/reel.mjs reelPlan: each line held for its reading time).
  // The voiced reel (owner 2026-12-04: "dengan suara (english)"): its timeline is the voice's, and it is an MP4 (AAC).
  const format = voice ? "mp4" : wanted;
  const script = videoScript(draft, brand, { disclaimers, words, ...(voice ? { voice } : {}) });
  const seconds = asked ?? script.plan?.seconds ?? VIDEO_SECONDS;
  const html = shots.length
    ? videoHtml(shots.map((x) => `data:image/jpeg;base64,${toBase64(x.bytes)}`), script, { seconds, format, zones: shots.map((x) => x.zones) })
    : videoHtml(`data:image/jpeg;base64,${toBase64(cardBytes)}`, script, { seconds, format });
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: VIDEO_WIDTH, height: VIDEO_HEIGHT, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: "load", timeout: timeoutMs });
    await page.waitForFunction(() => document.body.getAttribute("data-video"), { timeout: (seconds + 30) * 1000, polling: 500 });
    const out = await page.evaluate(() => ({ state: document.body.getAttribute("data-video"), data: window.__video || null }));
    if (!String(out?.state).startsWith("ok:") || !out.data) throw new Error(`the video was not recorded (${String(out?.state ?? "no state").slice(0, 60)})`);
    const raw = fromBase64(out.data);
    if (raw.length < MIN_VIDEO_BYTES) throw new Error(`the video is too small (${raw.length} bytes)`);
    if (raw.length > MAX_VIDEO_BYTES) throw new Error(`the video is too large (${raw.length} bytes)`);
    // E4: an MP4 (Instagram's reels) is taken as the browser wrote it, once it is a well-formed MP4 with its moov.
    if (String(out.state).startsWith("ok:video/mp4")) {
      const layout = mp4Layout(raw);
      if (!layout.ok) throw new Error(`the mp4 is not well formed (${JSON.stringify(layout.boxes)})`);
      if (!voice) return { bytes: raw, mime: "video/mp4", card: cardBytes, layout };
      // The voice joined to the recorded video, nothing re-encoded (src/mux.mjs): one plain MP4, its moov first.
      const m = muxVoice(raw, voice.adts);
      const joined = mp4Layout(m.bytes);
      if (!joined.ok || !joined.moov_first) throw new Error(`the voiced mp4 is not well formed (${JSON.stringify(joined.boxes)})`);
      if (m.bytes.length > MAX_VIDEO_BYTES) throw new Error(`the voiced video is too large (${m.bytes.length} bytes)`);
      return { bytes: m.bytes, mime: "video/mp4", card: cardBytes, layout: joined, voiced: true, seconds: m.seconds };
    }
    if (format === "mp4") throw new Error(`the browser recorded ${String(out.state).slice(3, 40)}, not mp4`);
    const bytes = setWebmDuration(raw, seconds * 1000);
    if (Math.round(webmDuration(bytes)) !== seconds * 1000) throw new Error("the video's duration could not be written");
    return { bytes, mime: "video/webm", card: cardBytes };
  } finally {
    await browser.close().catch(() => {});
  }
}
