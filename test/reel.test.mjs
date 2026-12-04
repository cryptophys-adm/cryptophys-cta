// cta-reel (src/agent/reel.mjs): beats.py ported (the beat sheet and its flags) and the video's plan (src/video.mjs):
// each line held for its reading time, whole seconds within the range, every word inside ig-reel's safe zone.
import test from "node:test";
import assert from "node:assert/strict";
import { beatSheet, splitBeats, reelPlan, insideSafeZone, SAFE_ZONE, READ_WPM, MIN_LINE_SECONDS, END_SECONDS, MAX_VIDEO_SECONDS, MIN_VIDEO_SECONDS, CARD_MAX_WORDS } from "../src/agent/reel.mjs";
import { videoLayout, VIDEO_LAYOUT, videoScript } from "../src/video.mjs";
import { BRANDS } from "../src/brands.mjs";
import { ANALYSIS_DISCLAIMER } from "../src/analysis-drafts.mjs";

const ids = (sheet) => sheet.notes.map((n) => n.id);

test("beats.py: one line one beat, timed at 165 wpm and stacked; HOOK, MID and CTA labels", () => {
  const s = beatSheet("Gold held 4,092.10 twice.\nThe line under it is the weekly low.\nBuyers stepped in at 4,092.10 both times.\nWatch 4,092.10 again.");
  assert.equal(s.wpm, READ_WPM);
  assert.deepEqual(s.beats.map((b) => b.words), [4, 8, 7, 3], "\"4,092.10\" is one word");
  const wps = READ_WPM / 60;
  assert.equal(s.beats[1].start, Math.round((4 / wps) * 100) / 100);
  assert.equal(s.total_words, 22);
  assert.equal(s.beats[0].label, "HOOK");
  assert.equal(s.beats.at(-1).label, "CTA");
  assert.ok(s.beats.some((b) => b.label === "MID"));
  assert.ok(ids(s).includes("loop"), "the last beat repeats 4,092.10 from the hook");
  assert.match(s.notes.find((n) => n.id === "loop").text, /4,092\.10/);
  assert.equal(beatSheet(""), null);
  assert.equal(beatSheet("\n \n"), null);
});

test("beats.py's flags: a hook past 3s, a beat past 4s, three abstract beats, no loop, the target", () => {
  const long = "This opening line simply keeps on going and going well past the three second mark for sure";
  const s = beatSheet(`${long}\nit is quiet\nnothing here moves\nwe wait and see\nthe end comes`, { target: 30 });
  assert.ok(ids(s).includes("hook_long"));
  assert.ok(s.beats[0].flags.some((f) => /past the 3s mark/.test(f)));
  assert.ok(ids(s).includes("hook_abstract"));
  assert.ok(ids(s).includes("beat_long"));
  assert.ok(ids(s).includes("abstract_run"));
  assert.ok(ids(s).includes("no_loop"));
  assert.ok(ids(s).includes("length_under"));
  assert.ok(ids(beatSheet(Array(60).fill("Gold 4,100 held").join("\n"), { target: 30 })).includes("length_over"));
  const on = beatSheet(Array(28).fill("Gold 4,100 held again").join("\n"), { target: 40 });
  assert.ok(ids(on).includes("length_ok"), JSON.stringify(on.total_seconds));
});

test("beats.py's split: a line too long for one beat is cut at its sentence ends", () => {
  const para = "Support held at 4,092.10 on Monday after a sharp drop. Resistance at 4,151.80 rejected price twice this week. The demand zone below is still unfilled and has not been tested.";
  const beats = splitBeats(para, READ_WPM / 60);
  assert.ok(beats.length >= 2, JSON.stringify(beats));
  assert.equal(beats.join(" "), para);
  assert.deepEqual(splitBeats("Short line.", READ_WPM / 60), ["Short line."]);
});

test("the video's plan: the hook card first, each line held for its own reading time (never under the minimum), whole seconds", () => {
  const script = { title: "Key-level map · XAUUSD H4", lines: ["Up.", "Support 4,092.10 held twice on H4 this week, both times on a close.", "Resistance 4,151.80."] };
  const p = reelPlan(script);
  assert.ok(Number.isInteger(p.seconds) && p.seconds >= MIN_VIDEO_SECONDS && p.seconds <= MAX_VIDEO_SECONDS);
  assert.deepEqual(p.lines.map((x) => x.text), script.lines);
  assert.ok(p.lines.every((x) => x.dur >= MIN_LINE_SECONDS));
  assert.ok(p.lines[1].dur > p.lines[0].dur, "a longer line is held longer");
  for (let i = 1; i < p.lines.length; i++) assert.ok(Math.abs(p.lines[i].start - (p.lines[i - 1].start + p.lines[i - 1].dur)) < 0.02, "back to back");
  assert.equal(p.lines[0].start, p.cover);
  assert.equal(p.end.dur, END_SECONDS);
  assert.equal(p.end.start, p.seconds - END_SECONDS);
  assert.ok(p.lines.at(-1).start + p.lines.at(-1).dur <= p.end.start + 0.02, "the lines end before the end card");
  assert.equal(p.checks.find((c) => c.id === "hook_card").verdict, "PASS");
  assert.equal(p.checks.find((c) => c.id === "safe_zone"), undefined, "no layout, no safe-zone check");
});

test("the video's plan: past 45 seconds lines are left out and said; a hook card over six words is a WARN", () => {
  const lines = Array.from({ length: 12 }, (_, i) => `Level ${4000 + i} held on the H4 chart this week after two clean tests from below.`);
  const p = reelPlan({ title: "One two three four five six seven", lines });
  assert.ok(p.seconds <= MAX_VIDEO_SECONDS);
  assert.ok(p.lines.length < lines.length);
  const len = p.checks.find((c) => c.id === "length");
  assert.equal(len.verdict, "WARN");
  assert.match(len.text, new RegExp(`${lines.length - p.lines.length} line\\(s\\) left out`));
  assert.equal(p.checks.find((c) => c.id === "hook_card").verdict, "WARN");
  assert.equal(CARD_MAX_WORDS, 6);
});

test("every word of the video is drawn inside ig-reel's safe zone, for every chart height; a box outside is a WARN", () => {
  assert.deepEqual([SAFE_ZONE.top, SAFE_ZONE.bottom, SAFE_ZONE.width - SAFE_ZONE.right], [230, 1440, 230]);
  for (const h of [700, 600, 520]) for (const [name, box] of Object.entries(videoLayout(h))) assert.ok(insideSafeZone(box), `${h}: ${name} ${JSON.stringify(box)}`);
  const ok = reelPlan({ title: "Key-level map", lines: ["Support 4,092.10."] }, { layout: VIDEO_LAYOUT });
  assert.equal(ok.checks.find((c) => c.id === "safe_zone").verdict, "PASS");
  // Before cta-reel the title and the lines were drawn from y=1655, under the platforms' caption.
  const old = reelPlan({ title: "Key-level map", lines: ["Support 4,092.10."] }, { layout: { title: { x: 60, y: 1655, w: 960, h: 60 } } });
  assert.equal(old.checks.find((c) => c.id === "safe_zone").verdict, "WARN");
  assert.match(old.checks.find((c) => c.id === "safe_zone").text, /title/);
});

test("videoScript carries the card's chart and the plan; the plan's lines are the script's own", () => {
  const brand = BRANDS["xauusd-ai-cta"];
  const draft = { kind: "key_levels", text: `Education · Key-level map · XAUUSD H4\nGold trades at 4,118.40.\n\nSupport 4,092.10 held twice on H4.\n\nChart by TradingView.\n${ANALYSIS_DISCLAIMER}\n#XAUUSD #gold` };
  const s = videoScript(draft, brand, { disclaimers: [ANALYSIS_DISCLAIMER] });
  // a key-level map's card is chart-only (owner 2026-12-04): its chart under the header and the title bar
  assert.deepEqual(s.chart, { top: 186, height: 1068 });
  assert.deepEqual(s.plan.lines.map((x) => x.text), s.lines);
  assert.equal(s.plan.checks.find((c) => c.id === "safe_zone").verdict, "PASS");
});
