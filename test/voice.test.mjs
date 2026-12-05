// The voiced reel (owner 2026-12-04: "kita perlu high quality production standar digital content creator seperti
// influencer atau ambassador, faceless, dan dengan suara (english) bersifat education"; "setuju, langsung live saja kita
// batasi dulu 1 video per hari"; "tanpa musik"): the muxer (recorder's fragmented H.264 + ADTS voice -> one plain MP4),
// the narration's guards, the voice, the voiced timeline and the render's fallback to the silent reel.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFragmented, readAdts, joinAdts, muxVoice } from "../src/mux.mjs";
import { mp4Layout, mp4Boxes } from "../src/mp4.mjs";
import { checkNarration, freeFailures, narrationPrompt, narrationText, NARRATE_SCHEMA } from "../src/agent/narrate.mjs";
import { speakBeats, audioBytes, rawKind, VOICE_MODEL } from "../src/agent/voice.mjs";
import { videoScript, videoHtml, voicedScript, VOICE_TAIL_SECONDS } from "../src/video.mjs";
import { voiceReady } from "../src/app.mjs";
import { BRANDS } from "../src/brands.mjs";

const fx = (name) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
const CHROMIUM = fx("chromium.mp4"), FFMPEG = fx("frag.mp4"), VOICE = fx("voice.aac");
const brand = Object.values(BRANDS)[0];

// ---- The muxer -------------------------------------------------------------------------------------------------------
test("mux: the recorder's fragmented video read sample by sample (Chromium's and another writer's)", () => {
  const c = readFragmented(CHROMIUM);
  assert.deepEqual([c.width, c.height, c.timescale], [96, 160, 30000]);
  assert.ok(c.samples.length > 20 && c.samples[0].sync, "the first sample is a key frame");
  assert.ok(c.samples.every((s) => s.offset + s.size <= CHROMIUM.length && s.size > 0));
  const f = readFragmented(FFMPEG);
  assert.equal(f.samples.length, 30);
  assert.equal(f.samples.filter((s) => s.sync).length, 2);
  assert.equal(new TextDecoder().decode(c.stsd.subarray(4, 8)), "stsd");
  assert.throws(() => readFragmented(VOICE), /bad box|no moov/);
});

test("mux: ADTS frames, their config and length; a broken or mixed stream is refused", () => {
  const a = readAdts(VOICE);
  assert.deepEqual([a.sampleRate, a.channels, [...a.config]], [24000, 1, [0x13, 0x08]], "AAC LC, 24 kHz, mono");
  assert.equal(a.seconds, a.frames.length * 1024 / 24000);
  assert.throws(() => readAdts(VOICE.subarray(1)), /no ADTS sync/);
  assert.throws(() => readAdts(new Uint8Array(0)), /no ADTS frames/);
  const twice = joinAdts([VOICE, VOICE]);
  assert.equal(readAdts(twice).frames.length, 2 * a.frames.length);
  const stereo = VOICE.slice(); // flip the channel bits of every frame to 2: a different format
  for (let i = 0; i < stereo.length;) { const len = ((stereo[i + 3] & 3) << 11) | (stereo[i + 4] << 3) | (stereo[i + 5] >> 5); stereo[i + 2] &= 0xfe; stereo[i + 3] = (stereo[i + 3] & 0x3f) | 0x80; i += len; }
  assert.equal(readAdts(stereo).channels, 2);
  assert.throws(() => joinAdts([VOICE, stereo]), /differ in format/);
});

test("mux: one plain MP4, moov first, the video's samples and the voice's frames as they were", () => {
  for (const video of [CHROMIUM, FFMPEG]) {
    const r = muxVoice(video, VOICE);
    const layout = mp4Layout(r.bytes);
    assert.deepEqual([layout.ok, layout.moov_first, layout.fragmented, layout.boxes], [true, true, false, ["ftyp", "moov", "mdat"]]);
    const v = readFragmented(video), a = readAdts(VOICE);
    const mdat = mp4Boxes(r.bytes).find((b) => b.type === "mdat");
    // The first video sample and the first audio frame, byte for byte, where the moov's chunk offsets say.
    const first = v.samples[0];
    assert.deepEqual(r.bytes.subarray(mdat.offset + 8, mdat.offset + 8 + first.size), video.subarray(first.offset, first.offset + first.size));
    const vBytes = v.samples.reduce((n, s) => n + s.size, 0);
    assert.deepEqual(r.bytes.subarray(mdat.offset + 8 + vBytes, mdat.offset + 8 + vBytes + a.frames[0].length), a.frames[0]);
    assert.equal(mdat.size, 8 + vBytes + a.frames.reduce((n, f) => n + f.length, 0));
    const text = new TextDecoder("latin1").decode(r.bytes.subarray(0, mdat.offset));
    for (const name of ["mvhd", "avc1", "avcC", "mp4a", "esds", "stss", "stco", "smhd", "vmhd"]) assert.ok(text.includes(name), name);
    assert.equal(r.seconds, Math.max(Math.round(r.video_seconds * 1000), Math.round(r.audio_seconds * 1000)) / 1000);
  }
  assert.throws(() => muxVoice(CHROMIUM, CHROMIUM), /ADTS/);
});

// ---- The narration ---------------------------------------------------------------------------------------------------
const script = { title: "XAUUSD key levels", lines: ["Resistance 4,215.50 (D1)", "Support 4,120.00 (D1)"] };
const good = {
  title: "Gold's key levels today",
  hook: "Ever wonder why gold keeps stalling at the same prices?",
  lesson: "A key level is a price zone where buyers or sellers stepped in before, so traders watch how price behaves when it returns.",
  lines: ["Resistance sits at 4,215.50 (D1).", "Support sits at 4,120.00 (D1)."],
  takeaway: "Open your own chart and mark these zones to study how price reacts around them."
};
const OUTRO = brand.card_disclaimer;

test("narration: every beat holds, in order, the outro the brand's own disclaimer", () => {
  const n = checkNarration(script, good, { outro: OUTRO });
  assert.equal(n.ok, true, JSON.stringify(n.fails));
  assert.deepEqual(n.beats.map((b) => b.role), ["hook", "lesson", "line", "line", "takeaway", "outro"]);
  assert.equal(n.beats.at(-1).text, OUTRO);
  assert.match(narrationText(n), /^Gold's key levels today\nEver wonder/);
  assert.deepEqual(NARRATE_SCHEMA.required, ["title", "hook", "lesson", "lines", "takeaway"]);
  const [sys, user] = narrationPrompt(script);
  assert.match(sys.content, /faceless educational channel/);
  assert.match(sys.content, /no claim about what price did/);
  assert.deepEqual(JSON.parse(user.content), { title: script.title, lines: script.lines });
});

test("narration: one failing beat refuses it all (numbers, advice, claims, facts, count, length)", () => {
  const fails = (over) => checkNarration(script, { ...good, ...over }, { outro: OUTRO });
  assert.match(fails({ hook: "Gold sits near 4,200 today, here is why." }).fails.hook, /number_added/);
  assert.match(fails({ takeaway: "You should buy near support." }).fails.takeaway, /forbidden_word/);
  assert.match(fails({ lesson: "Gold broke resistance and held support." }).fails.lesson, /outcome_changed/);
  assert.match(fails({ lines: ["Support sits at 4,215.50 (D1).", good.lines[1]] }).fails[0], /role/);
  assert.match(fails({ lines: ["Resistance sits at 4,215.00 (D1).", good.lines[1]] }).fails[0], /number_added/);
  assert.equal(fails({ lines: [good.lines[0]] }).fails.lines, "count");
  assert.equal(fails({ title: "Gold's seven most important key levels today" }).fails.title, "words");
  assert.equal(fails({ hook: "" }).fails.hook, "empty");
  assert.match(fails({ hook: "Check https://x.co now" }).fails.hook, /link/);
  assert.equal(checkNarration(script, good, { outro: "" }).fails.outro, "empty");
  assert.equal(checkNarration({ title: "x", lines: [] }, good, { outro: OUTRO }).fails.lines, "none");
  // Role and chart words are free in a beat with no number; negations too.
  assert.deepEqual(freeFailures("Support and resistance on the daily chart are not guarantees of anything."), ["forbidden_word"]);
  assert.deepEqual(freeFailures("Support and resistance on the daily chart are zones, not lines."), []);
});

// ---- The voice -------------------------------------------------------------------------------------------------------
const fakeAi = (answers) => { const calls = []; return { calls, run: async (model, input) => { calls.push({ model, input }); const a = answers[calls.length - 1] ?? answers.at(-1); return typeof a === "function" ? a() : a; } }; };

test("voice: one call a beat, Aura-2 as AAC; each beat's start and length from its frames", async () => {
  const ai = fakeAi([VOICE, new Response(VOICE).body, VOICE.buffer.slice(VOICE.byteOffset, VOICE.byteOffset + VOICE.length)]);
  const len = readAdts(VOICE).seconds;
  const v = await speakBeats(ai, [{ role: "hook", text: "a" }, { role: "line", text: "b" }, { role: "outro", text: "c" }]);
  assert.deepEqual(ai.calls.map((c) => [c.model, c.input.encoding, c.input.text, c.input.speaker]), [[VOICE_MODEL, "aac", "a", "luna"], [VOICE_MODEL, "aac", "b", "luna"], [VOICE_MODEL, "aac", "c", "luna"]]);
  assert.deepEqual(v.beats.map((b) => b.start), [0, Math.round(len * 1000) / 1000, Math.round(2 * len * 1000) / 1000]);
  assert.equal(readAdts(v.adts).frames.length, 3 * readAdts(VOICE).frames.length);
  assert.deepEqual(await audioBytes({ audio: btoa("ab") }), new Uint8Array([97, 98]));
});

test("voice: refused without the binding, when it is not ADTS AAC, or too long", async () => {
  await assert.rejects(speakBeats(null, [{ text: "a" }]), /no AI binding/);
  await assert.rejects(speakBeats(fakeAi([new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0])]), [{ text: "a" }]), /not ADTS AAC .*494433/);
  await assert.rejects(speakBeats(fakeAi([VOICE]), [{ text: "a" }, { text: "b" }], { maxSeconds: 1.5 }), /over 1.5 s/);
  await assert.rejects(speakBeats(fakeAi([{}]), [{ text: "a" }]), /no audio/);
  await assert.rejects(speakBeats(fakeAi([VOICE]), []), /nothing to say/);
});

// ---- The voiced timeline ---------------------------------------------------------------------------------------------
test("the voiced script: captions for exactly as long as each beat is spoken, the end card on the disclaimer", () => {
  const draft = { kind: "reel", text: "Education · XAUUSD key-level map\nResistance 4,215.50 (D1)\nSupport 4,120.00 (D1)\n\nChart by TradingView.\nNot financial advice." };
  const beats = [{ role: "hook", text: "h", start: 0, seconds: 2 }, { role: "line", text: "l1", start: 2, seconds: 3 }, { role: "outro", text: "o", start: 5, seconds: 3.05 }];
  const s = videoScript(draft, brand, { voice: { title: "T", beats, seconds: 8.05 } });
  assert.equal(s.title, "T");
  assert.deepEqual(s.lines, ["l1"]);
  assert.equal(s.plan.voiced, true);
  assert.equal(s.plan.seconds, Math.ceil((8.05 + VOICE_TAIL_SECONDS) * 10) / 10);
  assert.deepEqual(s.plan.lines, [{ role: "hook", text: "h", start: 0, dur: 2 }, { role: "line", text: "l1", start: 2, dur: 3 }]);
  assert.deepEqual(s.plan.end, { start: 5, dur: 3.9 });
  assert.match(videoHtml("data:,", s, { format: "mp4" }), /"voiced":true/);
  assert.match(videoHtml("data:,", videoScript(draft, brand)), /"voiced":false/);
  assert.deepEqual(voicedScript({ title: "x", lines: [] }, { title: "", beats: [{ role: "outro", text: "o", start: 0, seconds: 1 }], seconds: 1 }).title, "x");
});

test("the daily reels are voiced only after a reel check that carried the voice and passed", () => {
  assert.equal(voiceReady({ ok: true, voice: true }), true);
  assert.equal(voiceReady({ ok: true }), false, "an older, silent check: the reels stay silent");
  assert.equal(voiceReady({ ok: false, voice: true }), false);
  assert.equal(voiceReady(null), false);
});

test("narration: AGENTS.md rule 3 in the spoken words too: no lot, rating, SL, TP, stop, leverage or margin on any beat", () => {
  const fails = (over) => checkNarration(script, { ...good, ...over }, { outro: OUTRO }).fails;
  assert.match(fails({ takeaway: "Keep your lot size small around these zones." }).takeaway, /rule3_word/);
  assert.match(fails({ lesson: "Many traders place a stop just beyond a zone like this one." }).lesson, /rule3_word/);
  assert.match(fails({ hook: "The SL and TP traders watch on gold today." }).hook, /rule3_word/);
  assert.match(fails({ lines: ["Resistance sits at 4,215.50 (D1), rated strong.", good.lines[1]] })[0], /rule3_word/);
  assert.match(fails({ title: "Gold levels and margin" }).title, /rule3_word/);
  assert.deepEqual(fails({}), {});
});

// ---- The voice diagnostic (the voice gave 0 bytes on 2026-12-04) ------------------------------------------------------
test("voice diagnostic: no audio retries once with container none, then once with returnRawResponse; each attempt logged", async () => {
  const calls = [], logs = [];
  const ai = { run: async (model, input, options) => { calls.push({ input, options }); return calls.length === 3 ? new Response(VOICE, { headers: { "content-type": "audio/aac" } }) : new Uint8Array(0); } };
  const v = await speakBeats(ai, [{ role: "hook", text: "abcd" }], { log: (e) => logs.push(e) });
  assert.equal(readAdts(v.adts).frames.length, readAdts(VOICE).frames.length);
  assert.deepEqual(calls.map((c) => [c.input.container ?? null, c.options?.returnRawResponse ?? null]), [[null, null], ["none", null], [null, true]]);
  assert.deepEqual(logs.map((l) => [l.event, l.beat, l.role, l.text_length, l.attempt, l.raw.type, l.bytes]), [
    ["cta_voice_raw", 0, "hook", 4, "default", "Uint8Array", 0], ["cta_voice_raw", 0, "hook", 4, "container_none", "Uint8Array", 0],
    ["cta_voice_raw", 0, "hook", 4, "raw_response", "Response", VOICE.length]]);
  assert.equal(logs[2].raw.content_type, "audio/aac");
  assert.ok(!JSON.stringify(logs).includes("abcd"), "the beat's text is never logged");
});

test("voice diagnostic: audio on the first call makes one call; all three empty or failing gives the reasons", async () => {
  const logs = [], ai = fakeAi([VOICE]);
  await speakBeats(ai, [{ text: "a" }], { log: (e) => logs.push(e) });
  assert.equal(ai.calls.length, 1);
  assert.equal(logs.length, 1);
  const bad = { run: async (m, input) => { if (input.container) throw new Error("bad container"); return new Uint8Array(0); } };
  await assert.rejects(speakBeats(bad, [{ text: "a" }], { log: () => {} }), /no audio \(default: 0 bytes; container_none: bad container; raw_response: 0 bytes\)/);
  assert.deepEqual(rawKind({ audio: "xx" }), { type: "object", keys: ["audio"], length: 2 });
  assert.deepEqual(rawKind(undefined), { type: "undefined" });
  assert.equal(rawKind(new Response("x").body).type, "ReadableStream");
});
