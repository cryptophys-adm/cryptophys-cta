// The voiced reel's voice (owner 2026-12-04: "dengan suara (english)"; "tanpa musik"): Workers AI's text-to-speech over
// the AI binding (Deepgram Aura-2, English), one call per beat of the narration (src/agent/narrate.mjs), as AAC in ADTS
// frames: the audio Instagram's reels take, joined to the recorder's video by src/mux.mjs without re-encoding. Each
// beat's length comes from its frames, so the captions and the chart's beats follow the voice exactly.
import { readAdts, joinAdts } from "../mux.mjs";

export const VOICE_MODEL = "@cf/deepgram/aura-2-en";
/** One voice for every reel: a warm, clear English voice; the channel sounds the same every day. */
export const VOICE_SPEAKER = "luna";
/** A reel's voice at most this long (Instagram takes far longer; a lesson this short keeps viewers to the end). */
export const VOICE_MAX_SECONDS = 60;

/** Bytes from whatever the binding returns: a stream, a buffer, bytes, a Response, or { audio: base64 }. */
export async function audioBytes(out) {
  if (out instanceof Uint8Array) return out;
  if (out instanceof ArrayBuffer) return new Uint8Array(out);
  if (out && typeof out.getReader === "function") return new Uint8Array(await new Response(out).arrayBuffer());
  if (out && typeof out.arrayBuffer === "function") return new Uint8Array(await out.arrayBuffer());
  if (typeof out?.audio === "string") { const s = atob(out.audio); return Uint8Array.from(s, (c) => c.charCodeAt(0)); }
  throw new Error("the voice gave no audio");
}
const head = (b) => [...b.subarray(0, 8)].map((x) => x.toString(16).padStart(2, "0")).join("");

/**
 * Speaks each beat (Workers AI over `ai`, the AI binding) and returns { adts (one stream), beats: [{ ...beat, start,
 * seconds }], seconds }. Throws with a short reason (no binding, not AAC, too long, a format change).
 */
export async function speakBeats(ai, beats, { speaker = VOICE_SPEAKER, maxSeconds = VOICE_MAX_SECONDS } = {}) {
  if (!ai || typeof ai.run !== "function") throw new Error("no AI binding");
  const parts = [], out = [];
  let at = 0;
  for (const b of beats) {
    const bytes = await audioBytes(await ai.run(VOICE_MODEL, { text: b.text, speaker, encoding: "aac" }));
    let a;
    try { a = readAdts(bytes); } catch (e) { throw new Error(`the voice is not ADTS AAC (${e.message}; ${bytes.length} bytes, ${head(bytes)})`); }
    parts.push(bytes);
    out.push({ ...b, start: Math.round(at * 1000) / 1000, seconds: Math.round(a.seconds * 1000) / 1000 });
    at += a.seconds;
  }
  if (!parts.length) throw new Error("nothing to say");
  if (at > maxSeconds) throw new Error(`the voice is ${at.toFixed(1)} s, over ${maxSeconds} s`);
  return { adts: joinAdts(parts), beats: out, seconds: Math.round(at * 1000) / 1000 };
}
