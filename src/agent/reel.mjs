// The CTA agent's cta-reel skill (owner 2026-11-25: "lengkapi semua tidak boleh ada sebagian, tiru semuanya"): adapted
// from instagram-agent-skill's ig-reel (beats.py and SKILL.md's on-screen rules; MIT License, Copyright (c) 2026 Jake
// Schincariol: src/agent/LICENSE-instagram-agent-skill). Pure, no network, no model.
//
// `beatSheet(script, { wpm, target })` is beats.py: one line is one beat (a line too long to be one is split at its
// sentence ends), timed from its word count at a reading rate (165 words a minute by default, beats.py's), stacked into
// timecodes, with beats.py's flags: a hook past the 3-second mark, a beat over 4 seconds, three beats in a row with
// nothing concrete (no number, no name), no loop (the last beat shares no word with the first), and the length against
// a target. Advisory: it informs a person, it blocks nothing.
//
// Our short video (src/video.mjs, YouTube Shorts and TikTok) has no voice: its words are the draft's own lines shown
// one by one (burned-in captions, which ig-reel asks for: "most people watch muted first"). `reelPlan(script)` turns the
// video's script into its timeline from the beat sheet: the hook card (the title) from frame 1, each line held for its
// own reading time (never under MIN_LINE_SECONDS) instead of an even split, then the end card. And ig-reel's on-screen
// rules: the hook card six words or fewer (a WARN past that: our titles name the kind and the chart), and every word
// inside the safe zone of a 1080 x 1920 frame (nothing above y=230 or below y=1440, the right 230 pixels clear: the
// platforms' own buttons and caption sit on top of everything outside it). src/video.mjs draws inside SAFE_ZONE.
export const READ_WPM = 165;
export const HOOK_WINDOW = 3.0;
export const MAX_BEAT = 4.0;
export const ABSTRACT_RUN = 3;
/** ig-reel: "Six words or fewer per card." */
export const CARD_MAX_WORDS = 6;
/** ig-reel's safe zone on a 1080 x 1920 frame: nothing above y=230 or below y=1440; keep the right 230 pixels clear. */
export const SAFE_ZONE = Object.freeze({ width: 1080, height: 1920, top: 230, bottom: 1440, left: 60, right: 1080 - 230 });
/** The video's own pacing: the cover (hook card) at least this long; a line never shorter than this; the end card. */
export const COVER_SECONDS = 2.2;
export const MIN_LINE_SECONDS = 1.6;
export const END_SECONDS = 3;
/** ig-reel's working range is 15 to 45 seconds; a short card video may be shorter, never longer than this. */
export const MIN_VIDEO_SECONDS = 10;
export const MAX_VIDEO_SECONDS = 45;

// A number as written ("$18,000", "4,092.10", "12%") is one word (beats.py strips the thousands separator to the same
// end); any other run of letters, digits, $, %, apostrophes and hyphens is one word.
const WORD_RE = /\$?\d[\d,]*(?:\.\d+)?%?|[A-Za-z0-9$%'’-]+/g;
// beats.py's CONCRETE_RE: a price, a number, or a capitalised name not at the start of the line. Decimals count as one.
const CONCRETE_RE = /\$\s?\d|\b\d[\d,.]*\b|(?<!^)\b[A-Z][a-z]{2,}\b/gm;
const STOPWORDS = new Set(["the", "a", "an", "and", "or", "but", "if", "of", "to", "in", "on", "for", "with", "that", "this", "it", "is", "are", "was", "were", "be", "been",
  "you", "your", "i", "my", "me", "we", "our", "they", "them", "he", "she", "so", "just", "not", "no", "do", "did", "does", "have", "has", "had",
  "will", "can", "at", "as", "by", "from", "out", "up", "off", "one", "all"]);

/** The words of a line as they are read, as written: "$18,000" is one word (beats.py), and so is "4,092.10". */
export const wordsOf = (text) => String(text ?? "").match(WORD_RE) ?? [];
const round2 = (x) => Math.round(x * 100) / 100;

/** beats.py's split_beats: one line is one beat, unless a line is too long to be one (then its sentence ends). */
export function splitBeats(raw, wps) {
  const beats = [];
  for (const line of String(raw ?? "").split("\n").map((l) => l.trim())) {
    if (!line) continue;
    if (wordsOf(line).length / wps <= MAX_BEAT * 1.5) { beats.push(line); continue; }
    // At a sentence's end only: a full stop, question or exclamation mark followed by a space, never inside a price
    // ("4,092.10"; beats.py's split cut there).
    const parts = line.split(/(?<=[.!?])\s+/).map((p) => p.trim()).filter(Boolean);
    let buf = "";
    for (const part of parts) {
      const candidate = `${buf} ${part}`.trim();
      if (buf && wordsOf(candidate).length / wps > MAX_BEAT) { beats.push(buf); buf = part; } else buf = candidate;
    }
    if (buf) beats.push(buf);
  }
  return beats;
}

/**
 * beats.py's analyse: { wpm, target, total_seconds, total_words, beats: [{ n, start, dur, words, text, concrete, label,
 * flags }], notes: [{ id, text }] }, or null for an empty script. Note ids: hook_long, hook_abstract, beat_long,
 * abstract_run, loop, no_loop, length_ok, length_over, length_under.
 */
export function beatSheet(raw, { wpm = READ_WPM, target = null } = {}) {
  const wps = wpm / 60;
  const texts = splitBeats(raw, wps);
  if (!texts.length) return null;
  const rows = [];
  let clock = 0;
  texts.forEach((text, i) => {
    const n = wordsOf(text).length, dur = n / wps;
    rows.push({ n: i + 1, start: round2(clock), dur: round2(dur), words: n, text, concrete: (text.match(CONCRETE_RE) ?? []).length, label: "", flags: [] });
    clock += dur;
  });
  const total = clock;
  for (const r of rows) if (r.n === 1 || r.start + r.dur <= HOOK_WINDOW) r.label = "HOOK";
  rows.at(-1).label = rows.at(-1).label !== "HOOK" ? "CTA" : "HOOK/CTA";
  const half = total / 2;
  for (const r of rows) if (!r.label && r.start <= half && half < r.start + r.dur) r.label = "MID";

  const notes = [];
  const note = (id, text) => notes.push({ id, text });
  const first = rows[0];
  if (first.dur > HOOK_WINDOW) {
    first.flags.push(`hook runs ${first.dur.toFixed(1)}s, past the ${HOOK_WINDOW}s mark`);
    note("hook_long", `Beat 1 takes ${first.dur.toFixed(1)}s to read. Cut it to ${Math.floor(HOOK_WINDOW * wps)} words or fewer, or the hook lands after the decision has been made.`);
  }
  if (first.concrete === 0) note("hook_abstract", "Beat 1 has no number and no name in it. Hooks without something checkable are the ones that get scrolled.");
  for (const r of rows) if (r.dur > MAX_BEAT) r.flags.push(`${r.dur.toFixed(1)}s on one beat`);
  const long = rows.filter((r) => r.dur > MAX_BEAT).map((r) => r.n);
  if (long.length) note("beat_long", `Beat(s) ${long.join(", ")} run past ${MAX_BEAT}s. Either split the line or change what is on screen inside it. A static frame is where people leave.`);
  let run = 0, start = null;
  for (const r of rows) {
    if (r.concrete === 0) {
      run += 1; start ??= r.n;
      if (run === ABSTRACT_RUN) note("abstract_run", `Beats ${start}-${r.n} have nothing concrete in them. Put a number, a name or a price in one of them.`);
    } else { run = 0; start = null; }
  }
  // A word's key: lower case, a number without its thousands separator; shown as the hook wrote it.
  const content = (t) => new Map(wordsOf(t).map((w) => [w.toLowerCase().replace(/(?<=\d),(?=\d)/g, ""), w]).filter(([k]) => !STOPWORDS.has(k)));
  const head = content(first.text), tail = content(rows.at(-1).text);
  const loop = [...head].filter(([k]) => tail.has(k)).map(([, w]) => w).sort();
  if (loop.length) note("loop", `Loops: the last beat repeats "${loop.slice(0, 3).join(", ")}" from the hook. Second watches are free reach.`);
  else note("no_loop", "No loop. The last beat shares no word with the hook, so the video ends flat. Echoing one word from beat 1 is the cheapest replay you get.");
  if (target) {
    const delta = total - target;
    if (Math.abs(delta) <= target * 0.1) note("length_ok", `Length is on target (${total.toFixed(1)}s against ${target}s).`);
    else if (delta > 0) note("length_over", `${delta.toFixed(1)}s over target. Cut about ${Math.floor(delta * wps)} words.`);
    else note("length_under", `${(-delta).toFixed(1)}s under target. Either add ${Math.floor(-delta * wps)} words or shoot it short. Short is usually right.`);
  }
  return { wpm, target, total_seconds: round2(total), total_words: rows.reduce((s, r) => s + r.words, 0), beats: rows, notes };
}

/** A box { x, y, w, h } on the frame is inside ig-reel's safe zone. */
export const insideSafeZone = ({ x, y, w, h }) => x >= SAFE_ZONE.left && y >= SAFE_ZONE.top && x + w <= SAFE_ZONE.right && y + h <= SAFE_ZONE.bottom;

/**
 * The video's plan from its script (src/video.mjs videoScript: { title, lines, end }): the beat sheet of the title (the
 * hook card) and the lines, and the timeline the video follows: { seconds, cover, lines: [{ text, start, dur }], end:
 * { start, dur }, sheet, checks: [{ id, verdict: "PASS"|"WARN", text }] }. Each line is held for its reading time, at
 * least MIN_LINE_SECONDS; a line too long for one beat is shown in its sentence-sized parts. Whole seconds (the WebM's
 * duration is written in whole seconds), between MIN_VIDEO_SECONDS and MAX_VIDEO_SECONDS: lines that would run past the
 * cap are left out, and the check says so. `layout` (src/video.mjs videoLayout): the boxes every word is drawn in, each
 * checked against SAFE_ZONE; without it there is no safe-zone check.
 */
export function reelPlan(script, { wpm = READ_WPM, layout = null, endSeconds = END_SECONDS } = {}) {
  const END_SECONDS = endSeconds;
  const wps = wpm / 60;
  const title = String(script?.title ?? "").trim();
  const lines = (script?.lines ?? []).flatMap((l) => splitBeats(l, wps));
  const sheet = beatSheet([title, ...lines].filter(Boolean).join("\n"), { wpm });
  const cover = Math.max(COVER_SECONDS, Math.min(HOOK_WINDOW, wordsOf(title).length / wps));
  const timeline = [];
  let t = cover, dropped = 0;
  for (const text of lines) {
    const dur = round2(Math.max(MIN_LINE_SECONDS, wordsOf(text).length / wps));
    if (t + dur + END_SECONDS > MAX_VIDEO_SECONDS) { dropped += 1; continue; }
    timeline.push({ text, start: round2(t), dur });
    t += dur;
  }
  const seconds = Math.min(MAX_VIDEO_SECONDS, Math.max(MIN_VIDEO_SECONDS, Math.ceil(t + END_SECONDS)));
  const end = { start: round2(seconds - END_SECONDS), dur: END_SECONDS };
  // Spare time (a short script under the minimum) goes to the lines, evenly, so the end card keeps its 3 seconds.
  const spare = end.start - t;
  if (spare > 0 && timeline.length) {
    const add = spare / timeline.length;
    let at = cover;
    for (const x of timeline) { x.dur = round2(x.dur + add); x.start = round2(at); at += x.dur; }
  }
  const hookWords = wordsOf(title).length;
  const checks = [
    { id: "hook_card", verdict: hookWords && hookWords <= CARD_MAX_WORDS ? "PASS" : "WARN", text: `The hook card (the title) has ${hookWords} word(s); ig-reel wants ${CARD_MAX_WORDS} or fewer, up from frame 1.` },
    { id: "beats", verdict: sheet?.beats.some((b) => b.dur > MAX_BEAT) ? "WARN" : "PASS", text: sheet?.beats.some((b) => b.dur > MAX_BEAT) ? `A line takes over ${MAX_BEAT}s to read; it is held for its own time.` : `No line takes over ${MAX_BEAT}s to read.` },
    { id: "length", verdict: dropped ? "WARN" : "PASS", text: dropped ? `${dropped} line(s) left out: the video would run past ${MAX_VIDEO_SECONDS}s.` : `${seconds}s: the cover ${round2(cover)}s, ${timeline.length} line(s), the end card ${END_SECONDS}s.` },
  ];
  if (layout) {
    const out = Object.entries(layout).filter(([, box]) => !insideSafeZone(box)).map(([name]) => name);
    checks.push({ id: "safe_zone", verdict: out.length ? "WARN" : "PASS", text: out.length ? `Outside the safe zone: ${out.join(", ")}.` : `Every word is drawn inside the safe zone (y ${SAFE_ZONE.top} to ${SAFE_ZONE.bottom}, the right ${SAFE_ZONE.width - SAFE_ZONE.right} pixels clear).` });
  }
  return { seconds, cover: round2(cover), lines: timeline, end, sheet, checks };
}
