// The short video for YouTube Shorts and TikTok (owner 2026-11-15: Threads, Instagram, X, Telegram channel,
// YouTube & TikTok; "lanjutkan semua"). A 1080 x 1920 (9:16) video, made in the browser (Browser Run) from the draft's
// card (src/card.mjs: TradingView's chart with our overlay), so the video carries exactly what the guardian checked and
// nothing more:
//   - the cover, from the first frame: the brand, what the post is, the chart and the title, the hook card (2026-11-18:
//     the platforms take the first frame as the thumbnail, and a fade-in from black gave YouTube and TikTok a dark one);
//   - the chart (the card's chart, its overlay drawn, cut from the card) slowly closing in, with "Chart by TradingView"
//     under it, and the draft's lines one by one, each held for its own reading time (cta-reel, src/agent/reel.mjs
//     reelPlan: the beat sheet; before, an even split of 14 seconds);
//   - the end: "Chart by TradingView", the disclaimer and cta.cryptophys.work.
// Every word is drawn inside ig-reel's safe zone (cta-reel, owner 2026-11-25: "tiru semuanya"): nothing above y=230 or
// below y=1440, the right 230 pixels clear, where the platforms' buttons and caption sit (before, the title and the
// lines were drawn from y=1655, under TikTok's and Shorts' caption). VIDEO_LAYOUT holds those boxes; reelPlan checks them.
// The page draws on a canvas and records it with the browser's MediaRecorder (WebM, VP9 or VP8, 30 fps); the
// recorder writes no duration, so src/webm.mjs adds it. Pure: the page is built from the card, the draft and the brand.
import { panelLines, cardChartBox, CARD_WIDTH } from "./card.mjs";
import { reelPlan, SAFE_ZONE } from "./agent/reel.mjs";

export const VIDEO_WIDTH = 1080;
export const VIDEO_HEIGHT = 1920;
/** The length before cta-reel; a video's own length is its plan's (reelPlan: 10 to 45 seconds). */
export const VIDEO_SECONDS = 14;
export const VIDEO_FPS = 30;
export const VIDEO_VERSION = "cryptophys.cta-video.v2";
const KIND_LABEL = { pattern: "Chart pattern", key_levels: "Key-level map", reel: "Key-level map", daily_recap: "Daily recap", warroom: "War Room reading" };
/** Where the card's chart sits on the card (src/card.mjs: under its 110-pixel header). */
export const CARD_CHART_TOP = 110;

const X = SAFE_ZONE.left, W = SAFE_ZONE.right - SAFE_ZONE.left;
/**
 * The boxes the video draws words in, for the card's tallest chart (700 pixels; a shorter chart moves the boxes under it
 * up): brand, kind, the chart, its credit, the title (two rows at most), the lines (shrunk to fit), and the end card.
 * Every box is inside SAFE_ZONE.
 */
// A chart-only card's taller chart (src/card.mjs cardChartBox) is drawn at most VIDEO_CHART_MAX_H high, narrower and
// centred, so the captions under it keep their room.
export const VIDEO_CHART_MAX_H = 600;
export function videoLayout(chartHeight = 700) {
  const full = Math.round(W * chartHeight / CARD_WIDTH);
  const chartH = Math.min(full, VIDEO_CHART_MAX_H), chartW = chartH === full ? W : Math.round(chartH * CARD_WIDTH / chartHeight);
  const chart = { x: X + Math.round((W - chartW) / 2), y: 370, w: chartW, h: chartH };
  const credit = { x: X, y: chart.y + chartH + 12, w: W, h: 32 };
  const title = { x: X, y: credit.y + credit.h + 36, w: W, h: 110 };
  const lines = { x: X, y: title.y + title.h + 20, w: W, h: SAFE_ZONE.bottom - 10 - (title.y + title.h + 20) };
  return {
    brand: { x: X, y: 245, w: W, h: 58 }, kind: { x: X, y: 310, w: W, h: 40 }, chart, credit, title, lines,
    end: { x: X, y: 640, w: W, h: 560 }
  };
}
export const VIDEO_LAYOUT = Object.freeze(videoLayout());

/**
 * The words of a video: the title, the lines shown one by one (at most six), the end card; where the card's chart sits
 * on the card (`chart`: its top and height); and its plan (cta-reel's timeline, its length and its checks).
 */
export function videoScript(draft, brand, { disclaimers = [], words = null, voice = null } = {}) {
  const [title = "", ...body] = panelLines(draft?.text, { disclaimers });
  const lines = body.filter((l) => l.trim() && !/^((supply|demand) zones? \(|liquidity to watch\b)/i.test(l.trim())).slice(0, 6);
  const script = {
    brand: brand.name,
    kind: `Education · ${KIND_LABEL[draft?.kind] ?? "Analysis"}`,
    // E2b: Claude's words (src/agent/reword.mjs rewordReel), already checked, in place of the template's.
    title: typeof words?.title === "string" ? words.title : title.replace(/^Education\s*[·-]\s*/i, ""),
    lines: Array.isArray(words?.lines) ? words.lines : lines,
    end: [brand.chart_attribution, brand.card_disclaimer, "cta.cryptophys.work"],
    chart: cardChartBox(draft, { disclaimers })
  };
  if (voice) return voicedScript(script, voice);
  return { ...script, plan: reelPlan(script, { layout: videoLayout(script.chart.height) }) };
}

/** The silence after the voice's last word, before the video ends. */
export const VOICE_TAIL_SECONDS = 0.8;
/**
 * The voiced reel's script (owner 2026-12-04: "dengan suara (english)"): the narration's title on the hook card, each
 * beat's words as captions for exactly as long as the voice speaks them (src/agent/voice.mjs speakBeats: start and
 * seconds from the AAC frames), the end card while the disclaimer is spoken. `voice`: { title, beats, seconds }.
 */
export function voicedScript(script, voice) {
  const beats = voice.beats ?? [];
  const outro = beats.find((b) => b.role === "outro") ?? beats[beats.length - 1];
  const seconds = Math.ceil((voice.seconds + VOICE_TAIL_SECONDS) * 10) / 10;
  const spoken = beats.filter((b) => b !== outro).map((b) => ({ role: b.role, text: b.text, start: b.start, dur: b.seconds }));
  const lines = beats.filter((b) => b.role === "line").map((b) => b.text);
  return { ...script, title: voice.title || script.title, lines,
    plan: { voiced: true, seconds, cover: spoken[0]?.dur ?? 0, lines: spoken, end: { start: outro.start, dur: Math.round((seconds - outro.start) * 1000) / 1000 }, checks: [] } };
}

/**
 * Pure: the page that records the video. `cardDataUrl` is the card JPEG as a data: URL (no network needed). The length
 * is the script's plan's (`seconds` overrides it). When done it sets body[data-video] to "ok:<mime>" (window.__video
 * holds the base64) or "error:<reason>". `still` (seconds): draws that one frame and records nothing (body[data-video]
 * "still"), for a screenshot of the layout.
 */
/**
 * The recorder's formats (E4, owner 2026-12-02: "Siapkan jalur konversi MP4"): WebM (VP9, VP8) for YouTube and TikTok as
 * before; MP4 (H.264) for Instagram's reels, which take no WebM. The page records the first type its browser supports,
 * and fails rather than fall back to another format.
 */
export const VIDEO_MIMES = Object.freeze({
  webm: Object.freeze(["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]),
  mp4: Object.freeze(["video/mp4;codecs=avc1.42E01E", "video/mp4;codecs=avc1", "video/mp4"])
});
/** Pure: the first of `format`'s types that `supported(type)` accepts, or null. */
export const pickMime = (format, supported) => (VIDEO_MIMES[format] ?? VIDEO_MIMES.webm).find((m) => { try { return Boolean(supported(m)); } catch { return false; } }) ?? null;

export function videoHtml(cardDataUrl, script, { seconds = script?.plan?.seconds ?? VIDEO_SECONDS, fps = VIDEO_FPS, still = null, format = "webm" } = {}) {
  const chart = script?.chart ?? { top: CARD_CHART_TOP, height: 700 };
  const plan = script?.plan ?? { cover: 2.2, lines: (script?.lines ?? []).map((text, i, a) => ({ text, start: 2.2 + i * (seconds - 5.2) / Math.max(1, a.length), dur: (seconds - 5.2) / Math.max(1, a.length) })), end: { start: seconds - 3, dur: 3 } };
  const layout = videoLayout(chart.height);
  const data = JSON.stringify({ voiced: plan.voiced === true, mimes: VIDEO_MIMES[format] ?? VIDEO_MIMES.webm, card: cardDataUrl, script: { brand: script?.brand, kind: script?.kind, title: script?.title, end: script?.end }, chart, plan, layout, seconds, fps, still: Number.isFinite(still) ? still : null, w: VIDEO_WIDTH, h: VIDEO_HEIGHT, cardW: CARD_WIDTH }).replace(/</g, "\\u003c");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>video</title>
<style>html,body{margin:0;background:#0b0f17}canvas{display:block}</style></head>
<body><canvas id="c" width="${VIDEO_WIDTH}" height="${VIDEO_HEIGHT}"></canvas>
<script>
(function () {
  var D = ${data};
  var c = document.getElementById("c"), g = c.getContext("2d"), img = new Image();
  var GOLD = "#d4af37", INK = "#e6e9ef", MUTED = "#8b93a3", BG = "#0b0f17", F = "Inter, Segoe UI, Arial, sans-serif";
  function fail(r) { document.body.setAttribute("data-video", "error:" + r); }
  // The rows a text takes at the current font, inside width max.
  function rows(text, max) {
    var words = String(text).split(" "), line = "", out = [];
    for (var i = 0; i < words.length; i++) {
      var t = line ? line + " " + words[i] : words[i];
      if (g.measureText(t).width > max && line) { out.push(line); line = words[i]; } else line = t;
    }
    if (line) out.push(line);
    return out;
  }
  // Draws a text in a box (top-aligned), at the largest size from sizes whose rows fit the box's height; the last size
  // is cut to the box's rows, so a word never leaves its box (the safe zone).
  function fit(text, box, weight, sizes, lh) {
    for (var k = 0; k < sizes.length; k++) {
      g.font = weight + " " + sizes[k] + "px " + F;
      var r = rows(text, box.w), h = Math.round(sizes[k] * lh);
      if (r.length * h <= box.h || k === sizes.length - 1) {
        var n = Math.min(r.length, Math.max(1, Math.floor(box.h / h)));
        for (var i = 0; i < n; i++) g.fillText(r[i], box.x, box.y + sizes[k] + i * h);
        return;
      }
    }
  }
  // Karaoke captions (the voiced reel): every word of the beat in its box, the words already spoken in white, the one
  // being spoken in gold, the rest dimmed; the word spoken now is found by each word's share of the beat's letters.
  function karaoke(text, box, p) {
    var words = String(text).split(" "), sizes = [56, 50, 44, 40, 36], lh = 1.28, k, size;
    for (k = 0; k < sizes.length; k++) {
      size = sizes[k]; g.font = "700 " + size + "px " + F;
      if (rows(text, box.w).length * Math.round(size * lh) <= box.h) break;
    }
    var letters = 0, i; for (i = 0; i < words.length; i++) letters += words[i].length + 1;
    var now = p * letters, acc = 0, x = box.x, y = box.y + size, h = Math.round(size * lh), space = g.measureText(" ").width;
    for (i = 0; i < words.length; i++) {
      var w = g.measureText(words[i]).width;
      if (x > box.x && x + w > box.x + box.w) { x = box.x; y += h; }
      if (y > box.y + box.h) break;
      var a = acc; acc += words[i].length + 1;
      g.fillStyle = now >= acc ? "#ffffff" : now >= a ? GOLD : "rgba(230,233,239,0.45)";
      g.fillText(words[i], x, y); x += w + space;
    }
  }
  var ease = function (t) { return t < 0 ? 0 : t > 1 ? 1 : 1 - Math.pow(1 - t, 3); };
  function frame(t) {
    var S = D.script, L = D.layout, P = D.plan, W = D.w, H = D.h, end = P.end.start;
    g.fillStyle = BG; g.fillRect(0, 0, W, H);
    g.textBaseline = "alphabetic";
    // The header, always.
    g.fillStyle = INK; fit(S.brand, L.brand, "700", [52, 44], 1.1);
    g.fillStyle = GOLD; fit(S.kind, L.kind, "600", [34, 28], 1.1);
    // The voiced reel's progress: a thin line between the header and the chart.
    if (D.voiced) { var pb = L.chart; g.fillStyle = "rgba(139,147,163,0.35)"; g.fillRect(pb.x, pb.y - 12, pb.w, 5); g.fillStyle = GOLD; g.fillRect(pb.x, pb.y - 12, pb.w * Math.min(1, t / D.seconds), 5); }
    if (t < end) {
      // The card's chart (there from the first frame, the cover), slowly closer, cut to its box.
      var z = 1 + 0.035 * Math.min(1, Math.max(0, t - 1) / Math.max(1, end - 1)), b = L.chart;
      var sw = D.cardW / z, sh = D.chart.height / z, sx = (D.cardW - sw) / 2, sy = D.chart.top + (D.chart.height - sh) / 2;
      g.drawImage(img, sx, sy, sw, sh, b.x, b.y, b.w, b.h);
      g.fillStyle = MUTED; fit(S.end[0], L.credit, "600", [26], 1.1);
      // The title (the hook card, on the cover too), then each line for its own time.
      g.fillStyle = "#ffffff"; fit(S.title, L.title, "700", [46, 40, 34], 1.18);
      for (var i = 0; i < P.lines.length; i++) {
        var x = P.lines[i];
        if (t >= x.start && t < x.start + x.dur) {
          if (D.voiced) { karaoke(x.text, L.lines, (t - x.start) / Math.max(0.1, x.dur)); continue; }
          g.globalAlpha = ease((t - x.start) / 0.4); g.fillStyle = INK; fit(x.text, L.lines, "500", [42, 38, 34, 30], 1.25); g.globalAlpha = 1;
        }
      }
    } else {
      // The end card.
      var e = ease((t - end) / 0.6), E = L.end; g.globalAlpha = e;
      g.fillStyle = GOLD; fit(S.end[0], { x: E.x, y: E.y, w: E.w, h: 70 }, "700", [52, 44], 1.2);
      g.fillStyle = INK; fit(S.end[1], { x: E.x, y: E.y + 110, w: E.w, h: 340 }, "500", [42, 38, 34], 1.32);
      g.fillStyle = MUTED; fit(S.end[2], { x: E.x, y: E.y + E.h - 60, w: E.w, h: 60 }, "600", [44, 38], 1.2);
      g.globalAlpha = 1;
    }
  }
  img.onload = function () {
    if (!window.MediaRecorder || !c.captureStream) return fail("no recorder");
    var mime = D.mimes.filter(function (m) { return MediaRecorder.isTypeSupported(m); })[0];
    if (!mime) return fail("no codec for " + D.mimes[D.mimes.length - 1]);
    var rec = new MediaRecorder(c.captureStream(D.fps), { mimeType: mime, videoBitsPerSecond: 3000000 }), parts = [];
    rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) parts.push(ev.data); };
    rec.onerror = function () { fail("recorder error"); };
    rec.onstop = function () {
      new Blob(parts, { type: mime.split(";")[0] }).arrayBuffer().then(function (buf) {
        var b = new Uint8Array(buf), s = "";
        for (var i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768));
        window.__video = btoa(s); document.body.setAttribute("data-video", "ok:" + mime);
      }, function () { fail("no bytes"); });
    };
    if (D.still !== null) { frame(D.still); document.body.setAttribute("data-video", "still"); return; }
    frame(0); rec.start(500);
    var t0 = performance.now();
    (function tick() {
      var t = (performance.now() - t0) / 1000;
      if (t >= D.seconds) { frame(D.seconds); rec.stop(); return; }
      frame(t); setTimeout(tick, 1000 / D.fps);
    })();
  };
  img.onerror = function () { fail("card did not load"); };
  img.src = D.card;
})();
</script></body></html>`;
}
