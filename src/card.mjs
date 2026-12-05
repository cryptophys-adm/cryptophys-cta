// The Instagram card (owner 2026-11-14: the chart image is a TradingView screenshot with attribution; "fokus pada
// hasil analytics dan key level"). One 1080 x 1350 (4:5) page:
//   - the brand and what the post is (pattern, key-level map, daily recap);
//   - TradingView's own Advanced Chart widget for the draft's timeframe: TradingView draws its chart from its own
//     data; this engine never sends it a bar, a price or a drawing (never Yahoo, the account's bars or MT5 bars);
//   - the Cryptophys panel: the draft's own text, which the content guardian already checked, without its
//     hashtags; the disclaimer and "Chart by TradingView" in the footer;
//   - the overlay (owner 2026-11-15: "Langsung gambar beserta pola dan key level serta proyeksi horizon di chart";
//     "Overlay on TradingView"; projection as an arrow into the future area): the draft's own numbers, drawn in an
//     SVG layer over TradingView's chart. TradingView's widget has no drawing API, so the browser reads the chart's
//     own price-to-pixel mapping (read only), widens the view to show every level and a future area
//     (measureInChart), and the layer is drawn from that mapping (overlaySvg). Nothing is drawn inside TradingView.
// All public content is in English (owner 2026-11-15: "Semua content in english").
// Pure: the HTML and the SVG are built from the draft, the brand and the measured geometry. src/render.mjs drives
// the browser.
export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;
/** The chart's height: shorter when the panel has more lines, so the panel's text keeps a readable size. */
export const chartHeightFor = (lines) => (lines <= 7 ? 700 : lines <= 11 ? 600 : 520);
export const CARD_VERSION = "cryptophys.cta-card.v2";

const KIND_LABEL = { harmonic: "Harmonic pattern", harmonic_invalidated: "Harmonic pattern", pattern: "Chart pattern", pattern_invalidated: "Chart pattern", key_levels: "Key-level map", reel: "Key-level map", daily_recap: "Daily recap", warroom: "War Room reading" };
/** TradingView widget intervals. */
const INTERVAL = { M1: "1", M5: "5", M15: "15", H1: "60", H4: "240", D1: "D" };

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The chart timeframe of a draft: a pattern's own chart; the key-level map on its largest chart, else H4; the daily recap on H1. */
export function chartOf(draft) {
  // A harmonic pattern (owner 2026-12-03): its own chart, 1m to daily.
  if ((draft?.kind === "harmonic" || draft?.kind === "harmonic_invalidated") && INTERVAL[draft?.overlay?.harmonic?.chart]) return draft.overlay.harmonic.chart;
  // An invalidated pattern's card (owner 2026-11-27: "dengan gambarnya"): the pattern's own chart.
  if (draft?.kind === "pattern_invalidated" && INTERVAL[draft?.overlay?.pattern?.chart]) return draft.overlay.pattern.chart;
  if (draft?.kind === "pattern") {
    const m = /^pattern:(M15|H1|H4|D1):/.exec(String(draft.id ?? ""));
    if (m) return m[1];
  }
  // A key-level map per chart (owner 2026-11-25): its largest chart (D1 for the daily close, H4 for "H4 + H1", H1
  // alone); the daily map of 06:09 on H4, as before.
  if (draft?.kind === "key_levels") return INTERVAL[draft?.overlay?.chart] ? draft.overlay.chart : "H4";
  // War Room (owner 2026-11-18): the source's own timeframe (news on H1).
  if (draft?.kind === "warroom" && INTERVAL[draft?.overlay?.chart]) return draft.overlay.chart;
  return "H1";
}

/**
 * The panel's lines: the draft text without its hashtag line, its disclaimer lines and an attribution line
 * (the footer carries those), and without trailing blank lines. The first line is the title.
 */
export function panelLines(text, { disclaimers = [] } = {}) {
  const drop = new Set(disclaimers.map((d) => d.trim()).filter(Boolean));
  const lines = String(text ?? "").split("\n").map((l) => l.trimEnd())
    .filter((l) => !/^#\S/.test(l.trim()) && !drop.has(l.trim()) && !/^chart\s+by\s+tradingview/i.test(l.trim()));
  while (lines.length && !lines.at(-1).trim()) lines.pop();
  while (lines.length && !lines[0].trim()) lines.shift();
  return lines;
}

/** The TradingView Advanced Chart widget's settings: read-only, no toolbar, no symbol change, no drawing. */
export function widgetConfig({ symbol, chart, height = 700 }) {
  // Locale "en": the chart's price scale reads 4,098.20 like the panel's 4098.20, not 4.098,200.
  return {
    width: CARD_WIDTH, height, symbol, interval: INTERVAL[chart] ?? "60", timezone: "Etc/UTC",
    theme: "dark", style: "1", locale: "en", hide_top_toolbar: true, hide_side_toolbar: true, hide_legend: false,
    allow_symbol_change: false, save_image: false, calendar: false, hide_volume: true, withdateranges: false,
    details: false, hotlist: false, support_host: "https://www.tradingview.com"
  };
}

// ---- Chart-only cards (owner 2026-12-04, through the orchestrator: "gambar baiknya tidak diisi detail penjelasan detail
// cukup gambar dan judulnya karena detailnya ada di caption. Yg penting di chart sudah jelas."): a key-level map's card
// (and its reel) is the chart and a short title; every detail is in the caption. The footer keeps TradingView's credit and
// "Education only · not financial advice" (rule 3).
export const CHART_ONLY_KINDS = Object.freeze(["key_levels", "reel", "pattern", "pattern_invalidated", "harmonic", "harmonic_invalidated", "daily_recap"]);
export const chartOnly = (draft) => CHART_ONLY_KINDS.includes(draft?.kind);
export const CHART_ONLY_FOOTER = "Education only · not financial advice";
const CARD_HEADER = 110, TITLE_BAR = 76, CHART_ONLY_FOOTER_H = 96;
/** A chart-only card's chart: the earlier card's chart box (owner 2026-12-04: "Gambar seperti sebelumnya aja"). */
export const CHART_ONLY_CHART_H = 700;
/** The carousel's chart slides (`page: "portrait"`, or a carousel id) keep the slides' 4:5 page (one carousel, one shape), its chart filling the room. */
const fullPage = (draft) => draft?.page === "portrait" || /^carousel:/.test(String(draft?.id ?? ""));
/** A card's page size: 1080 x 1350, or 1080 x 982 for a chart-only card (title, the 700-pixel chart, the footer). */
export function cardSize(draft) {
  return { width: CARD_WIDTH, height: chartOnly(draft) && !fullPage(draft) ? CARD_HEADER + TITLE_BAR + CHART_ONLY_CHART_H + CHART_ONLY_FOOTER_H : CARD_HEIGHT };
}
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/**
 * A chart-only card's title: "XAUUSD · H4 + H1 key-level map · 4 Dec 2026 17:00 UTC" from the map's id; "XAUUSD · H1 Falling
 * wedge · confirmed" for a pattern; "XAUUSD · H4 Gartley · harmonic pattern" for a harmonic; "XAUUSD · daily recap · 4 Dec
 * 2026"; else the text's first line.
 */
export function cardTitle(draft) {
  const m = /^levels:((?:D1|H4|H1)(?:\+(?:D1|H4|H1))*):(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/.exec(String(draft?.id ?? ""));
  if (m) return `XAUUSD · ${m[1].split("+").join(" + ")} key-level map · ${Number(m[4])} ${MONTH_SHORT[Number(m[3]) - 1]} ${m[2]} ${m[5]}:${m[6]} UTC`;
  const chart = chartOf(draft);
  const name = (x) => String(x ?? "").replace(/<[^>]*>/g, "").replace(/[^A-Za-z0-9 ()'+/-]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  const p = draft?.overlay?.pattern, h = draft?.overlay?.harmonic;
  if ((draft?.kind === "pattern" || draft?.kind === "pattern_invalidated") && name(p?.name))
    return `XAUUSD · ${chart} ${name(p.name)} · ${draft.kind === "pattern_invalidated" || p.status === "invalidated" ? "invalidated" : p.status === "confirmed" ? "confirmed" : "forming"}`;
  if ((draft?.kind === "harmonic" || draft?.kind === "harmonic_invalidated") && name(h?.name))
    return `XAUUSD · ${chart} ${name(h.name)} · ${draft.kind === "harmonic_invalidated" || h.status === "invalidated" ? "invalidated" : "harmonic pattern"}`;
  const d = /^daily:(\d{4})-(\d{2})-(\d{2}):/.exec(String(draft?.id ?? ""));
  if (draft?.kind === "daily_recap" && d) return `XAUUSD · daily recap · ${Number(d[3])} ${MONTH_SHORT[Number(d[2]) - 1]} ${d[1]}`;
  const [first = ""] = panelLines(draft?.text);
  return first.replace(/^Education\s*[·-]\s*/i, "") || `XAUUSD ${KIND_LABEL[draft?.kind] ?? "chart"}`.toLowerCase().replace(/^xauusd/, "XAUUSD");
}
/** Where a card's chart sits (the video cuts it from there): under the header, and under the title on a chart-only card. */
export function cardChartBox(draft, { disclaimers = [] } = {}) {
  if (chartOnly(draft)) return { top: CARD_HEADER + TITLE_BAR, height: cardSize(draft).height - CARD_HEADER - TITLE_BAR - CHART_ONLY_FOOTER_H };
  const [, ...body] = panelLines(draft?.text, { disclaimers });
  return { top: CARD_HEADER, height: chartHeightFor(body.length) };
}

/** Pure: the card page for one draft. `disclaimers` are the template disclaimers the footer replaces. */
export function cardHtml(draft, brand, { disclaimers = [], footerDisclaimer } = {}) {
  const chart = chartOf(draft);
  if (chartOnly(draft)) return chartOnlyHtml(draft, brand, chart);
  const lines = panelLines(draft?.text, { disclaimers });
  const [title = "", ...body] = lines;
  // The panel's type size follows its length, so a long recap still fits the 4:5 card.
  const chars = body.join(" ").length;
  const size = chars > 520 ? 25 : chars > 380 ? 28 : chars > 240 ? 31 : 34;
  const chartHeight = chartHeightFor(body.length);
  const cfg = JSON.stringify(widgetConfig({ symbol: brand.chart_symbol, chart, height: chartHeight }));
  // a structure map's "  Confirmation:" and "  Invalidation:" lines, indented under their zone; the panel hides them only
  // when its text cannot fit otherwise (the chart still draws each invalidation edge)
  const bodyHtml = body.map((l) => (!l.trim() ? `<p class="gap"></p>` : /^\s+(Confirmation|Invalidation): /.test(l) ? `<p class="sc">${esc(l.trim())}</p>` : `<p>${esc(l)}</p>`)).join("");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=${CARD_WIDTH}">
<title>${esc(title)}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${CARD_WIDTH}px;height:${CARD_HEIGHT}px;overflow:hidden;background:#0b0f17;color:#e6e9ef;font-family:"Inter","Segoe UI","Helvetica Neue",Arial,sans-serif}
.card{display:flex;flex-direction:column;width:${CARD_WIDTH}px;height:${CARD_HEIGHT}px}
header{display:flex;align-items:center;justify-content:space-between;height:110px;padding:0 48px;border-bottom:1px solid #1d2533}
.brand{font-size:34px;font-weight:700;letter-spacing:.3px}.brand span{color:#d4af37}
.kind{font-size:24px;font-weight:600;color:#0b0f17;background:#d4af37;border-radius:999px;padding:10px 22px}
.chart{position:relative;width:${CARD_WIDTH}px;height:${chartHeight}px;background:#131722}
#overlay{position:absolute;left:0;top:0;width:${CARD_WIDTH}px;height:${chartHeight}px;pointer-events:none;overflow:visible}
.panel{flex:1;padding:30px 48px 0;overflow:hidden}
.panel h1{font-size:${size + 6}px;line-height:1.25;font-weight:700;margin-bottom:14px;color:#fff}
.panel p{font-size:${size}px;line-height:1.38;color:#cfd5df}.panel p.gap{height:${Math.round(size * 0.55)}px}
.panel p.sc{padding-left:1.1em;color:#a9b1bf}
footer{height:110px;padding:14px 48px;border-top:1px solid #1d2533;font-size:20px;line-height:1.4;color:#8b93a3}
footer b{color:#d4af37;font-weight:600}
</style></head>
<body><div class="card">
<header><div class="brand">${esc(brand.name).replace("·", "<span>·</span>")}</div><div class="kind">Education · ${esc(KIND_LABEL[draft?.kind] ?? "Analysis")}</div></header>
<div class="chart" id="chart"><div class="tradingview-widget-container"><div class="tradingview-widget-container__widget"></div>
<script type="text/javascript" src="https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js" async>${cfg.replace(/</g, "\\u003c")}</script></div>
<svg id="overlay" xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${chartHeight}" viewBox="0 0 ${CARD_WIDTH} ${chartHeight}"></svg></div>
<section class="panel"><h1>${esc(title)}</h1>${bodyHtml}</section>
<footer><div><b>${esc(brand.chart_attribution)}</b> · ${esc(footerDisclaimer ?? brand.disclaimer)}</div><div>cta.cryptophys.work</div></footer>
</div>
<script>
// Fit: lower the panel's type size until its text fits above the footer (the screenshot waits for this).
(function () {
  var panel = document.querySelector(".panel"), size = ${size};
  function apply(s) { panel.style.setProperty("--s", s + "px"); panel.querySelectorAll("p").forEach(function (p) { p.style.fontSize = s + "px"; if (p.className === "gap") p.style.height = Math.round(s * 0.55) + "px"; }); panel.querySelector("h1").style.fontSize = (s + 6) + "px"; }
  while (size > 18 && panel.scrollHeight > panel.clientHeight) { size -= 1; apply(size); }
  if (panel.scrollHeight > panel.clientHeight && panel.querySelector("p.sc")) {
    panel.querySelectorAll("p.sc").forEach(function (p) { p.style.display = "none"; });
    size = ${size}; apply(size);
    while (size > 18 && panel.scrollHeight > panel.clientHeight) { size -= 1; apply(size); }
  }
  document.body.setAttribute("data-fit", panel.scrollHeight > panel.clientHeight ? "overflow" : "ok");
})();
</script></body></html>`;
}

function chartOnlyHtml(draft, brand, chart) {
  const box = cardChartBox(draft), page = cardSize(draft);
  const cfg = JSON.stringify(widgetConfig({ symbol: brand.chart_symbol, chart, height: box.height }));
  const title = cardTitle(draft);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=${CARD_WIDTH}">
<title>${esc(title)}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${CARD_WIDTH}px;height:${page.height}px;overflow:hidden;background:#0b0f17;color:#e6e9ef;font-family:"Inter","Segoe UI","Helvetica Neue",Arial,sans-serif}
.card{display:flex;flex-direction:column;width:${CARD_WIDTH}px;height:${page.height}px}
header{display:flex;align-items:center;justify-content:space-between;height:${CARD_HEADER}px;padding:0 48px;border-bottom:1px solid #1d2533}
.brand{font-size:34px;font-weight:700;letter-spacing:.3px}.brand span{color:#d4af37}
.kind{font-size:24px;font-weight:600;color:#0b0f17;background:#d4af37;border-radius:999px;padding:10px 22px}
.title{height:${TITLE_BAR}px;display:flex;align-items:center;padding:0 48px;font-size:31px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden}
.chart{position:relative;width:${CARD_WIDTH}px;height:${box.height}px;background:#131722}
#overlay{position:absolute;left:0;top:0;width:${CARD_WIDTH}px;height:${box.height}px;pointer-events:none;overflow:visible}
footer{height:${CHART_ONLY_FOOTER_H}px;display:flex;align-items:center;justify-content:space-between;padding:0 48px;border-top:1px solid #1d2533;font-size:23px;color:#8b93a3}
footer b{color:#d4af37;font-weight:600}
</style></head>
<body data-fit="ok"><div class="card">
<header><div class="brand">${esc(brand.name).replace("·", "<span>·</span>")}</div><div class="kind">Education · ${esc(KIND_LABEL[draft?.kind] ?? "Analysis")}</div></header>
<div class="title">${esc(title)}</div>
<div class="chart" id="chart"><div class="tradingview-widget-container"><div class="tradingview-widget-container__widget"></div>
<script type="text/javascript" src="https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js" async>${cfg.replace(/</g, "\\u003c")}</script></div>
<svg id="overlay" xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${box.height}" viewBox="0 0 ${CARD_WIDTH} ${box.height}"></svg></div>
<footer><div><b>${esc(brand.chart_attribution)}</b> · ${esc(CHART_ONLY_FOOTER)}</div><div>cta.cryptophys.work</div></footer>
</div></body></html>`;
}

// ---- The overlay -------------------------------------------------------------------------------------------------

/** How many candles the card shows per timeframe (enough context, levels still readable). */
export const CARD_BARS = Object.freeze({ M1: 90, M5: 96, M15: 96, H1: 90, H4: 70, D1: 40 });
/** A harmonic card's points, anchored on their candles by each point's bar-close time (xauusd PR 848's `time_ms`). */
export const HARMONIC_POINTS = Object.freeze(["X", "A", "B", "C", "D"]);

/**
 * The zones a card draws: none on a pattern card, which shows the pattern and its own band only (owner 2026-12-04,
 * through the orchestrator: "zones and structure only, fitted range"; for a pattern, "the pattern plus its zone only").
 */
export const cardZones = (overlay) => (overlay?.pattern ? [] : overlay?.zones ?? []);
/** The prices an overlay draws (for the chart's price range and its pixel mapping). */
export function overlayPrices(overlay) {
  const out = [];
  for (const z of cardZones(overlay)) out.push(z.low, z.high);
  // a structure map's card draws no liquidity (owner 2026-12-04: "fokus hanya zone dan smc"; the caption lists it)
  if (!overlay?.structure) for (const l of overlay?.liquidity ?? []) out.push(l.low, l.high);
  const p = overlay?.pattern;
  if (p) out.push(p.upper, p.lower, p.projection, ...(p.lines ? [p.lines.upper?.[0], p.lines.lower?.[0]] : []));
  const h = overlay?.harmonic;
  if (h) out.push(...HARMONIC_POINTS.map((k) => h.points?.[k]?.price), h.prz?.low, h.prz?.high, h.invalidation, h.t1, h.t2);
  // a structure map: the dealing range (structure, so in view) and the event's level
  if (overlay?.structure) out.push(overlay.range?.high, overlay.range?.low, overlay.event?.level);
  if (overlay?.price != null) out.push(overlay.price);
  return out.filter((x) => Number.isFinite(x));
}
/** The prices an overlay places on the chart's scale without widening it (none today; kept for the measurement's `extra`). */
export function overlayExtraPrices() {
  return [];
}
/** A structure map's card: the last 60 bars (2.5 days on H1), its price scale fitted to its zones, price and event. */
export const STRUCTURE_BARS = Object.freeze({ H1: 60, H4: 60, D1: 60 });
/** The times an overlay anchors on (a pattern's lines: its start bar and its last bar, ISO close times). */
export function overlayTimes(overlay) {
  // A harmonic point's time is its candle's close, which measureInChart anchors on as it does a pattern line's.
  const h = overlay?.harmonic;
  if (h) return HARMONIC_POINTS.map((k) => (Number.isFinite(Date.parse(h.points?.[k]?.time ?? "")) ? h.points[k].time : null));
  // a structure map: the bar of its latest BOS or CHoCH
  if (overlay?.structure) return Number.isFinite(Date.parse(overlay.event?.time ?? "")) ? [overlay.event.time, Number.isFinite(Date.parse(overlay.event.pivot_time ?? "")) ? overlay.event.pivot_time : null] : [];
  const l = overlay?.pattern?.lines;
  return l && Number.isFinite(Date.parse(l.from)) && Number.isFinite(Date.parse(l.to)) ? [l.from, l.to] : [];
}

/**
 * Runs inside TradingView's chart frame (serialized by the browser driver; no outer scope). Reads the chart's
 * own price scale and time scale, widens the view so every price is visible with a future area on the right, and
 * returns the pixel mapping. Changes only the view (right offset, price range), never the data; draws nothing.
 */
export function measureInChart({ prices, futureShare, bars = 70, times = [], extra = [], fit = false }) {
  const w = window.chartWidget;
  if (!w || typeof w.model !== "function") return { error: "no chart model" };
  const m = w.model(), s = m.mainSeries(), ps = s.priceScale(), ts = m.timeScale();
  const last = s.bars().lastIndex();
  if (!Number.isFinite(last)) return { error: "no bars" };
  // A time anchor (a bar's close time) is the last TradingView candle that opened before it; none: null.
  const first = Math.max(0, last - 500);
  const indexOf = (iso) => {
    const close = Date.parse(iso);
    if (!Number.isFinite(close)) return null;
    for (let i = last; i >= first; i -= 1) { const v = s.bars().valueAt(i); if (v && v[0] * 1000 < close) return i === last && close - v[0] * 1000 > 7 * 86_400_000 ? null : i; }
    return null;
  };
  const idx = times.map(indexOf);
  const earliest = Math.min(...idx.filter((i) => i != null));
  if (Number.isFinite(earliest)) bars = Math.min(400, Math.max(bars, last - earliest + 6));
  // The view: the last `bars` candles and a future area on the right; the price range covers those candles and
  // every level. Only the view changes; the candles' values are read here and never leave the browser.
  const spacing = Math.min(20, Math.max(4, (ts.width() * (1 - futureShare)) / bars));
  ts.setBarSpacing(spacing);
  ts.setRightOffset(Math.max(3, Math.round((ts.width() * futureShare) / spacing)));
  let lo = Math.min(...prices), hi = Math.max(...prices);
  // `fit` (a structure map's card): the scale is the levels' own and the last 12 candles', so the zones are large and the
  // recent candles whole; older candles beyond it are cut
  for (let i = Math.max(0, last - (fit ? 12 : bars) + 1); i <= last; i += 1) {
    const v = s.bars().valueAt(i);
    if (v && Number.isFinite(v[2]) && Number.isFinite(v[3])) { hi = Math.max(hi, v[2]); lo = Math.min(lo, v[3]); }
  }
  const pad = fit ? Math.max((hi - lo) * 0.08, hi * 0.0008) : Math.max((hi - lo) * 0.06, hi * 0.001);
  lo -= pad; hi += pad;
  ps.setMode({ autoScale: false });
  ps.setPriceRangeInPrice({ from: lo, to: hi });
  const pane = w.paneWidgets()[0].canvasElement().getBoundingClientRect();
  const fv = s.firstValue();
  return {
    pane: { x: pane.x, y: pane.y, w: pane.width, h: pane.height },
    xLast: ts.indexToCoordinate(last),
    xs: idx.map((i) => (i == null ? null : ts.indexToCoordinate(i))),
    ys: prices.map((p) => ps.priceToCoordinate(p, fv)),
    yx: extra.map((p) => ps.priceToCoordinate(p, fv)),
    range: { from: lo, to: hi }
  };
}

/** Checks a measured geometry: every price inside the pane, a higher price higher on the chart. */
export function geometryProblem(geo, prices) {
  if (!geo || geo.error) return geo?.error ?? "no geometry";
  const { pane, ys, xLast } = geo;
  if (!pane || !(pane.w > 200 && pane.h > 200)) return "pane too small";
  if (!Number.isFinite(xLast) || xLast <= 0 || xLast >= pane.w) return "last bar off the pane";
  if (!Array.isArray(ys) || ys.length !== prices.length || ys.some((y) => !Number.isFinite(y) || y < 0 || y > pane.h)) return "a level is off the chart";
  if ((geo.xs ?? []).some((x) => x != null && (!Number.isFinite(x) || x < 0 || x > pane.w))) return "a pattern point is off the chart";
  for (let i = 0; i < prices.length; i += 1) for (let j = 0; j < prices.length; j += 1) {
    if (prices[i] > prices[j] + 0.01 && !(ys[i] < ys[j])) return "the price scale is not monotonic";
  }
  return null;
}

/**
 * A harmonic card's own checks (owner 2026-12-03): all five points anchored on the chart, in time order, D at or before
 * the last candle. The prices (the points, the PRZ, the invalidation, T1/T2) are checked by geometryProblem.
 */
export function harmonicGeometryProblem(geo, overlay) {
  if (!overlay?.harmonic) return null;
  const xs = geo?.xs ?? [];
  if (xs.length !== HARMONIC_POINTS.length || xs.some((x) => x == null || !Number.isFinite(x))) return "a harmonic point is not on the chart";
  for (let i = 1; i < xs.length; i += 1) if (!(xs[i] > xs[i - 1])) return "the harmonic points are not in time order";
  if (!(xs[4] <= geo.xLast + 0.5)) return "D is after the last candle";
  return null;
}

const f2 = (x) => Number(x).toFixed(2);
const ZONE_STYLE = {
  supply: { fill: "#f23645", label: "Supply zone · sell area" },
  demand: { fill: "#089981", label: "Demand zone · buy area" },
  at_price: { fill: "#d4af37", label: "Price is in this zone" }
};
const GOLD = "#d4af37";
/** KEY_LEVEL_SET smc_ict: a liquidity level to watch (xauusd's EQH, EQL, PDH, PDL, PWH, PWL), as the map's text names it. */
const LIQUIDITY = "#8ab4f8";
const LIQUIDITY_LABEL = Object.freeze({ EQH: "Equal highs", EQL: "Equal lows", PDH: "Previous day high", PDL: "Previous day low", PWH: "Previous week high", PWL: "Previous week low" });
const liquidityLabel = (l) => `${LIQUIDITY_LABEL[l.kind] ?? "Liquidity"} ${f2(l.low) === f2(l.high) ? f2(l.low) : `${f2(l.low)}–${f2(l.high)}`}`;
/** "Supply zone · sell area 3898.00–3902.40": on the chart the zone only (owner 2026-11-15: "di chart cukup zone tidak
 * perlu membawa metrics"); the metric names stay in the text. */
// One price for a zero-width zone, as in the post's text (src/analysis-drafts.mjs zoneRange; owner 2026-11-25: "1. Yes").
const zoneLabel = (z) => `${ZONE_STYLE[z.role]?.label ?? "Zone"} ${f2(z.low) === f2(z.high) ? f2(z.low) : `${f2(z.low)}–${f2(z.high)}`}`;
/** A text label with a dark backing (SVG has no text background); placed later by layoutLabels. */
function tag(x, y, text, { color = "#e6e9ef", anchor = "start", size = 19, weight = 600, alts = [], stack = false, top } = {}) {
  const w = Math.round(text.length * size * 0.56) + 16, h = size + 12;
  const left = anchor === "end" ? x - w : anchor === "middle" ? x - w / 2 : x;
  return { label: true, x: left, y: y - h / 2, w, h, text, color, size, weight, alts, ...(stack ? { stack: true } : {}), ...(Number.isFinite(top) ? { top } : {}) };
}
const overlaps = (a, b) => a.x < b.x + b.w + 4 && b.x < a.x + a.w + 4 && a.y < b.y + b.h + 3 && b.y < a.y + a.h + 3;
/**
 * Greedy: each label in turn takes the nearest free spot: first close to its own line (up to 48 px away) at its own
 * position or one of its alternative columns (`alts`, x offsets), then further away in its own column.
 */
export function layoutLabels(labels, { top, bottom }) {
  const placed = [];
  for (const l of labels) {
    // a label may sit higher than the others (`top`: clear of TradingView's legend only on the left)
    const t = Number.isFinite(l.top) ? l.top : top;
    const free = (c) => c.y >= t && c.y + c.h <= bottom && !placed.some((p) => overlaps(c, p));
    const base = Math.min(Math.max(l.y, t), bottom - l.h);
    // `stack`: on its own level, moved only up or down by the least needed (2 px steps), never sideways
    if (l.stack) {
      const steps = Array.from({ length: 200 }, (_, i) => i).flatMap((s) => (s ? [s, -s] : [0])).map((s) => ({ ...l, y: base + s * 2 }));
      placed.push(steps.find(free) ?? { ...l, y: base });
      continue;
    }
    const near = [0, ...(l.alts ?? [])].flatMap((dx) => [0, 1, 2, 3, 4, 5, 6].flatMap((s) => (s ? [s, -s] : [0])).map((s) => ({ ...l, x: l.x + dx, y: base + s * 8 })));
    const far = Array.from({ length: 40 }, (_, i) => i + 7).flatMap((s) => [s, -s]).map((s) => ({ ...l, y: base + s * 8 }));
    placed.push([...near, ...far].find(free) ?? { ...l, y: base });
  }
  return placed;
}
const drawLabel = (l) => `<rect x="${l.x.toFixed(1)}" y="${l.y.toFixed(1)}" width="${l.w}" height="${l.h}" rx="6" fill="#0b0f17" fill-opacity="0.85"/>` +
  `<text x="${(l.x + 8).toFixed(1)}" y="${(l.y + l.h / 2 + l.size * 0.36).toFixed(1)}" font-size="${l.size}" font-weight="${l.weight}" fill="${l.color}" font-family="Inter,Segoe UI,Arial,sans-serif">${esc(l.text)}</text>`;
/** The words the overlay writes on the chart (checked by the guardian in the tests). */
/**
 * The pattern's title tag: an invalidated pattern says so on the image (orchestrator review of #115: seen alone, as an
 * image, it must not pass for an active pattern); its card draws its lines only, no projection, arrow or confirm hint.
 */
const patternTitle = (p) => `${p.name} · ${p.chart}${p.status === "invalidated" ? " · invalidated" : ""}`;
const harmonicTitle = (h) => `${h.direction === "bullish" ? "Bullish" : "Bearish"} ${h.name} · ${h.chart}${h.status === "invalidated" ? " · invalidated" : ""}`;
const prz = (h) => `PRZ ${f2(h.prz.low) === f2(h.prz.high) ? f2(h.prz.low) : `${f2(h.prz.low)}–${f2(h.prz.high)}`}`;
const invalidLabel = (h) => `${h.status === "invalidated" ? "Closed" : "Invalid on a close"} ${h.direction === "bullish" ? "below" : "above"} ${f2(h.invalidation)}`;
/** The words a harmonic card writes on the chart. */
export function harmonicLabels(h) {
  return [harmonicTitle(h), ...HARMONIC_POINTS, prz(h), invalidLabel(h), ...(h.t1 != null && h.t2 != null && h.leg ? [`T1 ${f2(h.t1)} (0.382 ${h.leg})`, `T2 ${f2(h.t2)} (0.618 ${h.leg})`] : [])];
}
export function overlayLabels(overlay) {
  const out = [];
  if (overlay?.harmonic) return harmonicLabels(overlay.harmonic);
  if (overlay?.structure) return structureLabels(overlay);
  for (const z of cardZones(overlay)) out.push(zoneLabel(z));
  for (const l of overlay?.liquidity ?? []) out.push(liquidityLabel(l));
  const p = overlay?.pattern;
  if (p) {
    out.push(patternTitle(p), `Upper line ${f2(p.upper)}`, `Lower line ${f2(p.lower)}`);
    if (p.status === "confirmed" && p.projection != null) out.push(`Measured projection ${f2(p.projection)}`, "Projection area");
    if (p.status === "forming") out.push(`Close above ${f2(p.upper)} confirms up`, `Close below ${f2(p.lower)} confirms down`);
  }
  return out;
}

/**
 * Pure: the overlay's SVG, in the chart container's pixels. `geo` is measureInChart's answer for overlayPrices(overlay),
 * `frame` the TradingView frame's offset in the chart container.
 */
export function overlaySvg(overlay, geo, { frame = { x: 0, y: 0 } } = {}) {
  if (overlay?.harmonic) return harmonicSvg(overlay, geo, { frame });
  if (overlay?.structure) return structureSvg(overlay, geo, { frame });
  const prices = overlayPrices(overlay);
  const yOf = new Map(prices.map((p, i) => [p, geo.ys[i]]));
  const X = (x) => frame.x + geo.pane.x + x, Y = (p) => frame.y + geo.pane.y + yOf.get(p);
  const left = X(0), right = X(geo.pane.w), now = X(geo.xLast);
  const parts = [];
  const p = overlay?.pattern;
  if (p?.status === "confirmed" && p.projection != null) {
    parts.push(`<rect x="${(now + 6).toFixed(1)}" y="${(frame.y + geo.pane.y).toFixed(1)}" width="${(right - now - 6).toFixed(1)}" height="${geo.pane.h.toFixed(1)}" fill="${GOLD}" fill-opacity="0.06"/>`);
    parts.push(tag(right - 10, frame.y + geo.pane.y + 54, "Projection area", { color: GOLD, anchor: "end", size: 17 }));
  }
  for (const z of cardZones(overlay)) {
    const st = ZONE_STYLE[z.role] ?? ZONE_STYLE.at_price;
    const top = Y(z.high), bottom = Y(z.low), h = Math.max(4, bottom - top);
    parts.push(`<rect x="${left.toFixed(1)}" y="${top.toFixed(1)}" width="${(right - left).toFixed(1)}" height="${h.toFixed(1)}" fill="${st.fill}" fill-opacity="0.2" stroke="${st.fill}" stroke-opacity="0.65" stroke-width="1.5"/>`);
    parts.push(tag(left + 12, top + h / 2, zoneLabel(z), { color: st.fill === GOLD ? GOLD : "#ffffff", size: 18, alts: [430] }));
  }
  // smc_ict: each liquidity level as a dashed line (a thin band when xauusd gives a range), labelled at the right.
  for (const l of overlay?.liquidity ?? []) {
    const top = Y(l.high), bottom = Y(l.low);
    if (bottom - top > 2) parts.push(`<rect x="${left.toFixed(1)}" y="${top.toFixed(1)}" width="${(right - left).toFixed(1)}" height="${(bottom - top).toFixed(1)}" fill="${LIQUIDITY}" fill-opacity="0.08"/>`);
    const y = (top + bottom) / 2;
    parts.push(`<line x1="${left.toFixed(1)}" y1="${y.toFixed(1)}" x2="${right.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${LIQUIDITY}" stroke-width="2" stroke-dasharray="10 6" stroke-opacity="0.9"/>`);
    parts.push(tag(right - 10, y, liquidityLabel(l), { color: LIQUIDITY, anchor: "end", size: 17, alts: [-430] }));
  }
  if (p) {
    // The pattern's lines (owner 2026-11-15: "gambar juga garis pattern di chart"): from its start candle to its last,
    // as fitted (a triangle's lines converge, a channel's slope), carried on to the current candle. Without anchors
    // (an older analysis, or a start TradingView has not loaded) the levels are drawn flat over the recent candles.
    const [x0, x1] = (geo.xs ?? []).map((x) => (x == null ? null : X(x)));
    const anchored = p.lines && x0 != null && x1 != null && x1 > x0 + 4;
    let from = left + (now - left) * 0.42;
    for (const [side, price, label, dy] of [["upper", p.upper, `Upper line ${f2(p.upper)}`, -20], ["lower", p.lower, `Lower line ${f2(p.lower)}`, 20]]) {
      let path;
      if (anchored) {
        const ya = Y(p.lines[side][0]), yb = Y(price);
        const yNow = now > x1 ? yb + ((yb - ya) / (x1 - x0)) * (now - x1) : yb;
        path = [[x0, ya], [Math.max(x1, now), yNow]];
        from = x0;
      } else path = [[from, Y(price)], [now, Y(price)]];
      parts.push(`<line x1="${path[0][0].toFixed(1)}" y1="${path[0][1].toFixed(1)}" x2="${path[1][0].toFixed(1)}" y2="${path[1][1].toFixed(1)}" stroke="${GOLD}" stroke-width="3" stroke-linecap="round"/>`);
      if (anchored) parts.push(`<circle cx="${x0.toFixed(1)}" cy="${path[0][1].toFixed(1)}" r="4" fill="${GOLD}"/>`);
      parts.push(tag(now - 6, path[1][1] + dy, label, { color: GOLD, anchor: "end", size: 18 }));
    }
    parts.push(tag(from, frame.y + geo.pane.y + 54, patternTitle(p), { color: GOLD, size: 20, weight: 700 }));
    parts.push(`<defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${GOLD}"/></marker></defs>`);
    if (p.status === "confirmed" && p.projection != null) {
      const start = p.direction === "down" ? p.lower : p.upper;
      const end = right - 90;
      parts.push(`<line x1="${now.toFixed(1)}" y1="${Y(start).toFixed(1)}" x2="${end.toFixed(1)}" y2="${Y(p.projection).toFixed(1)}" stroke="${GOLD}" stroke-width="3.5" stroke-dasharray="12 8" marker-end="url(#arrow)"/>`);
      parts.push(`<line x1="${(end - 60).toFixed(1)}" y1="${Y(p.projection).toFixed(1)}" x2="${right.toFixed(1)}" y2="${Y(p.projection).toFixed(1)}" stroke="${GOLD}" stroke-width="1.5" stroke-dasharray="4 4"/>`);
      parts.push(tag(end, Y(p.projection) + (p.direction === "down" ? 26 : -26), `Measured projection ${f2(p.projection)}`, { color: GOLD, anchor: "end", size: 18 }));
    }
    if (p.status === "forming") {
      const tip = 70;
      parts.push(`<line x1="${(now + 18).toFixed(1)}" y1="${Y(p.upper).toFixed(1)}" x2="${(now + 18).toFixed(1)}" y2="${(Y(p.upper) - tip).toFixed(1)}" stroke="${GOLD}" stroke-width="3" stroke-dasharray="8 6" marker-end="url(#arrow)"/>`);
      parts.push(`<line x1="${(now + 18).toFixed(1)}" y1="${Y(p.lower).toFixed(1)}" x2="${(now + 18).toFixed(1)}" y2="${(Y(p.lower) + tip).toFixed(1)}" stroke="${GOLD}" stroke-width="3" stroke-dasharray="8 6" marker-end="url(#arrow)"/>`);
      parts.push(tag(right - 10, Y(p.upper) - tip - 18, `Close above ${f2(p.upper)} confirms up`, { color: GOLD, anchor: "end", size: 17 }));
      parts.push(tag(right - 10, Y(p.lower) + tip + 18, `Close below ${f2(p.lower)} confirms down`, { color: GOLD, anchor: "end", size: 17 }));
    }
  }
  const shapes = parts.filter((x) => typeof x === "string");
  const labels = layoutLabels(parts.filter((x) => x?.label), { top: frame.y + geo.pane.y + 34, bottom: frame.y + geo.pane.y + geo.pane.h - 4 });
  return shapes.join("") + labels.map(drawLabel).join("");
}

// ---- A structure map's card (owner 2026-12-04: "sesuaikan juga gambarnya"; orchestrator's card brief) -------------------
// Each zone the text lists as a band, "H4 Order Block (supply) · strong", supply red and demand green, shaded by
// strength; its invalidation edge (the band's far side) as a thin dashed line labelled "invalidation"; the dealing
// range's equilibrium as a dotted "EQ" line, the area above it lightly "Premium" and below it "Discount" (only when
// xauusd gives the range); untaken liquidity as short thin lines labelled with its code ("EQH", "PDH"); the latest BOS or
// CHoCH as a small marker at its bar (at its level when xauusd gives one, else a short tick at the top). No arrow, no
// BUY/SELL; every label placed clear of the others (layoutLabels).
const STRENGTH_SHADE = Object.freeze({ strong: 0.34, moderate: 0.24, medium: 0.24, weak: 0.14 });
export const structureZoneTag = (z) => `${z.label}${z.strength ? ` · ${z.strength}` : ""}${z.passed ? " · passed" : ""}`;
const eventTag = (e) => e.kind;
/** The dealing range's ends: "Strong high" / "Weak low" when xauusd says which one caused the last BOS, else "Swing …". */
const rangeEnd = (kind, end) => `${kind === "strong" ? "Strong" : kind === "weak" ? "Weak" : "Swing"} ${end} (range)`;
const levelTag = (l) => l.label ?? l.kind ?? "level";
/** The words a structure map's card writes on the chart: its zones, the dealing range's ends and halves, the BOS or CHoCH. */
export function structureLabels(overlay) {
  const out = (overlay?.zones ?? []).map(structureZoneTag);
  if (overlay?.range?.high != null && overlay?.range?.low != null) out.push(rangeEnd(overlay.range.high_kind, "high"), rangeEnd(overlay.range.low_kind, "low"), "Premium", "Discount", "Equilibrium");
  if (overlay?.event) out.push(eventTag(overlay.event));
  return out;
}
export function structureSvg(overlay, geo, { frame = { x: 0, y: 0 } } = {}) {
  const prices = overlayPrices(overlay), extra = overlayExtraPrices(overlay);
  const yOf = new Map(prices.map((p, i) => [p, geo.ys[i]]));
  const yExtra = new Map(extra.map((p, i) => [p, geo.yx?.[i]]));
  const X = (x) => frame.x + geo.pane.x + x, Y = (p) => frame.y + geo.pane.y + yOf.get(p);
  const left = X(0), right = X(geo.pane.w), now = X(geo.xLast), top = frame.y + geo.pane.y, bottom = top + geo.pane.h;
  const fx = (v) => v.toFixed(1);
  const parts = [`<defs><pattern id="passed" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="10" stroke="#c9ced8" stroke-width="2" stroke-opacity="0.35"/></pattern></defs>`];
  // the dealing range (owner 2026-12-04): premium the upper half and discount the lower half, shaded under the zones; the
  // equilibrium a thin band at 47.5–52.5%; the range's high and low thin solid lines
  const r = overlay.range;
  if (r?.high != null && r?.low != null && yOf.has(r.high) && yOf.has(r.low)) {
    const yh = Y(r.high), yl = Y(r.low), at = (f) => yl + (yh - yl) * f, ye = Number.isFinite(r.eq) ? at((r.eq - r.low) / (r.high - r.low)) : at(0.5);
    const band = (y1, y2, fill, op) => `<rect x="${fx(left)}" y="${fx(Math.min(y1, y2))}" width="${fx(right - left)}" height="${fx(Math.abs(y2 - y1))}" fill="${fill}" fill-opacity="${op}"/>`;
    parts.push(band(yh, ye, "#f23645", 0.07), band(ye, yl, "#089981", 0.07), band(at(0.475), at(0.525), "#9aa3b2", 0.16));
    for (const y of [yh, yl]) parts.push(`<line x1="${fx(left)}" y1="${fx(y)}" x2="${fx(right)}" y2="${fx(y)}" stroke="#c9ced8" stroke-width="1.4" stroke-opacity="0.85"/>`);
    parts.push(tag(right - 10, yh - 15, rangeEnd(r.high_kind, "high"), { color: "#c9ced8", anchor: "end", size: 16, stack: true }));
    parts.push(tag(right - 10, yl + 15, rangeEnd(r.low_kind, "low"), { color: "#c9ced8", anchor: "end", size: 16, stack: true }));
    parts.push(tag(left + 12, (yh + ye) / 2, "Premium", { color: "#e6a1a8", size: 18, alts: [240, 480] }));
    parts.push(tag(left + 12, (ye + yl) / 2, "Discount", { color: "#8fd4c4", size: 18, alts: [240, 480] }));
    parts.push(tag(X(geo.pane.w * 0.5), ye, "Equilibrium", { color: "#c9ced8", anchor: "middle", size: 15, stack: true }));
  }
  for (const z of overlay.zones ?? []) {
    const st = ZONE_STYLE[z.role] ?? ZONE_STYLE.at_price;
    const zt = Y(z.high), zb = Y(z.low), h = Math.max(4, zb - zt);
    parts.push(z.passed
      ? `<rect x="${fx(left)}" y="${fx(zt)}" width="${fx(right - left)}" height="${fx(h)}" fill="${st.fill}" fill-opacity="0.08"/><rect x="${fx(left)}" y="${fx(zt)}" width="${fx(right - left)}" height="${fx(h)}" fill="url(#passed)" stroke="${st.fill}" stroke-opacity="0.45" stroke-width="1" stroke-dasharray="3 3"/>`
      : `<rect x="${fx(left)}" y="${fx(zt)}" width="${fx(right - left)}" height="${fx(h)}" fill="${st.fill}" fill-opacity="${STRENGTH_SHADE[z.strength] ?? 0.2}" stroke="${st.fill}" stroke-opacity="0.55" stroke-width="1"/>`);
    parts.push(tag(left + 12, zt + h / 2, structureZoneTag(z), { color: "#ffffff", size: 20, alts: [380] }));
  }
  // BOS / CHoCH the standard way: a dashed line at the broken level from the pivot's bar to the breaking bar, its name on it
  const e = overlay.event, ex = geo.xs?.[0] == null ? null : X(geo.xs[0]), px = geo.xs?.[1] == null ? null : X(geo.xs[1]);
  if (e && ex != null) {
    const col = e.dir === "up" ? "#089981" : "#f23645";
    if (e.level != null && yOf.has(e.level)) {
      const y = Y(e.level), x1 = px != null && px < ex - 8 ? px : ex - 120;
      parts.push(`<line x1="${fx(x1)}" y1="${fx(y)}" x2="${fx(ex)}" y2="${fx(y)}" stroke="${col}" stroke-width="2" stroke-dasharray="6 4"/>`);
      parts.push(tag((x1 + ex) / 2, y + (e.dir === "up" ? -14 : 14), eventTag(e), { color: col, anchor: "middle", size: 16, stack: true }));
    } else {
      parts.push(`<line x1="${fx(ex)}" y1="${fx(top + 58)}" x2="${fx(ex)}" y2="${fx(top + 96)}" stroke="${col}" stroke-width="2" stroke-dasharray="3 3"/><circle cx="${fx(ex)}" cy="${fx(top + 96)}" r="4" fill="${col}"/>`);
      parts.push(tag(ex, top + 44, eventTag(e), { color: col, anchor: "middle", size: 16 }));
    }
  }
  const shapes = parts.filter((x) => typeof x === "string");
  const labels = layoutLabels(parts.filter((x) => x?.label), { top: top + 30, bottom: bottom - 4 });
  return shapes.join("") + labels.map(drawLabel).join("");
}

const BULL = "#089981", BEAR = "#f23645";
/**
 * Pure: a harmonic card's SVG (owner 2026-12-03): the XABCD legs from TradingView's own price and time mapping, the two
 * triangles shaded, each point lettered; the PRZ box from D into the future area; the invalidation line (solid and marked
 * on an invalidated pattern); T1/T2 as ticks to the right of D. Only the draft's own numbers.
 */
export function harmonicSvg(overlay, geo, { frame = { x: 0, y: 0 } } = {}) {
  const h = overlay.harmonic;
  const prices = overlayPrices(overlay);
  const yOf = new Map(prices.map((p, i) => [p, geo.ys[i]]));
  const X = (x) => frame.x + geo.pane.x + x, Y = (p) => frame.y + geo.pane.y + yOf.get(p);
  const right = X(geo.pane.w);
  const pts = HARMONIC_POINTS.map((k, i) => ({ k, x: X(geo.xs[i]), y: Y(h.points[k].price), price: h.points[k].price }));
  const [pX, pA, pB, pC, pD] = pts;
  const bull = h.direction === "bullish", tone = bull ? BULL : BEAR;
  const dead = h.status === "invalidated";
  const parts = [];
  const poly = (list) => list.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  // the two triangles (X-A-B, B-C-D), shaded in the pattern's tone
  parts.push(`<polygon points="${poly([pX, pA, pB])}" fill="${tone}" fill-opacity="${dead ? 0.08 : 0.16}" stroke="none"/>`);
  parts.push(`<polygon points="${poly([pB, pC, pD])}" fill="${tone}" fill-opacity="${dead ? 0.08 : 0.16}" stroke="none"/>`);
  // the PRZ box: from D into the future area
  const top = Y(h.prz.high), bottom = Y(h.prz.low);
  parts.push(`<rect x="${(pD.x - 8).toFixed(1)}" y="${top.toFixed(1)}" width="${(right - pD.x + 8).toFixed(1)}" height="${Math.max(4, bottom - top).toFixed(1)}" fill="${GOLD}" fill-opacity="${dead ? 0.1 : 0.2}" stroke="${GOLD}" stroke-opacity="0.7" stroke-width="1.5"/>`);
  parts.push(tag(right - 10, (top + bottom) / 2, prz(h), { color: GOLD, anchor: "end", size: 18 }));
  // the legs
  parts.push(`<polyline points="${poly(pts)}" fill="none" stroke="${GOLD}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"${dead ? ' stroke-opacity="0.6"' : ""}/>`);
  for (const p of pts) parts.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5" fill="${GOLD}"/>`);
  // each letter on the far side of its swing: a high above, a low below
  pts.forEach((p, i) => {
    const n = [pts[i - 1], pts[i + 1]].filter(Boolean);
    const high = n.every((q) => p.price >= q.price);
    parts.push(tag(p.x, p.y + (high ? -24 : 24), p.k, { color: "#ffffff", anchor: "middle", size: 20, weight: 700 }));
  });
  // the invalidation: dashed while the pattern stands, solid and marked once a candle closed past it
  const yi = Y(h.invalidation);
  parts.push(`<line x1="${(pD.x - 8).toFixed(1)}" y1="${yi.toFixed(1)}" x2="${right.toFixed(1)}" y2="${yi.toFixed(1)}" stroke="${BEAR}" stroke-width="${dead ? 3 : 2}"${dead ? "" : ' stroke-dasharray="10 6"'}/>`);
  if (dead) parts.push(`<path d="M${(right - 34).toFixed(1)},${(yi - 10).toFixed(1)} l20,20 m0,-20 l-20,20" stroke="${BEAR}" stroke-width="3"/>`);
  parts.push(tag(right - 10, yi + (bull ? 22 : -22), invalidLabel(h), { color: BEAR, anchor: "end", size: 18 }));
  // T1 and T2: short ticks right of D
  const tx = pD.x + Math.min(120, (right - pD.x) * 0.35);
  for (const [name, price, share] of h.t1 != null && h.t2 != null && h.leg ? [["T1", h.t1, "0.382"], ["T2", h.t2, "0.618"]] : []) {
    const y = Y(price);
    parts.push(`<line x1="${(pD.x + 10).toFixed(1)}" y1="${y.toFixed(1)}" x2="${tx.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${GOLD}" stroke-width="2" stroke-dasharray="4 4"${dead ? ' stroke-opacity="0.5"' : ""}/>`);
    parts.push(tag(tx + 6, y, `${name} ${f2(price)} (${share} ${h.leg})`, { color: GOLD, size: 17 }));
  }
  parts.push(tag(pX.x, frame.y + geo.pane.y + 54, harmonicTitle(h), { color: GOLD, size: 20, weight: 700 }));
  const shapes = parts.filter((x) => typeof x === "string");
  const labels = layoutLabels(parts.filter((x) => x?.label), { top: frame.y + geo.pane.y + 34, bottom: frame.y + geo.pane.y + geo.pane.h - 4 });
  return shapes.join("") + labels.map(drawLabel).join("");
}
