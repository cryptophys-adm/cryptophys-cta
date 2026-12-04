// The voiced reel's file (owner 2026-12-04: "high quality production ... faceless, dan dengan suara (english) bersifat
// education"; "langsung live saja kita batasi dulu 1 video per hari"). Chromium's MediaRecorder writes H.264 video but
// no AAC (its codecs hold none), and Instagram's reels take AAC audio only; the voice comes as AAC from Workers AI's
// text-to-speech (src/agent/voice.mjs). So the two are put together here, in the Worker, without re-encoding either:
// the recorder's fragmented MP4 (ftyp, moov, moof/mdat pairs) gives the video samples, the voice's ADTS stream the
// audio frames, and one plain MP4 comes out (ftyp, moov first, then one mdat): what Instagram, YouTube and TikTok take.
// Pure: bytes in, bytes out; it throws with a short reason when an input is not what it should be.

const u32 = (b, i) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
const u64 = (b, i) => u32(b, i) * 2 ** 32 + u32(b, i + 4);
const type = (b, i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);

/** The boxes inside [start, end): [{ type, start, size, body }] (`body`: where the box's content starts). */
function boxes(b, start = 0, end = b.length) {
  const out = [];
  let i = start;
  while (i + 8 <= end) {
    let size = u32(b, i), head = 8;
    if (size === 1) { size = u64(b, i + 8); head = 16; } else if (size === 0) size = end - i;
    if (size < head || i + size > end) throw new Error(`bad box at ${i}`);
    out.push({ type: type(b, i + 4), start: i, size, body: i + head });
    i += size;
  }
  return out;
}
const child = (b, box, name) => boxes(b, box.body, box.start + box.size).find((x) => x.type === name) ?? null;
const path = (b, box, ...names) => names.reduce((x, n) => (x ? child(b, x, n) : null), box);

/**
 * The video samples of a fragmented MP4 from Chromium's MediaRecorder: { timescale, width, height, stsd (the sample
 * description box, as it is), samples: [{ offset, size, duration, sync, cto }] }. Throws when it holds no video track.
 */
export function readFragmented(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const top = boxes(b);
  const moov = top.find((x) => x.type === "moov");
  if (!moov) throw new Error("no moov");
  const trak = boxes(b, moov.body, moov.start + moov.size).filter((x) => x.type === "trak")
    .find((t) => { const h = path(b, t, "mdia", "hdlr"); return h && type(b, h.body + 8) === "vide"; });
  if (!trak) throw new Error("no video track");
  const tkhd = child(b, trak, "tkhd"), mdhd = path(b, trak, "mdia", "mdhd"), stsd = path(b, trak, "mdia", "minf", "stbl", "stsd");
  if (!tkhd || !mdhd || !stsd) throw new Error("video track incomplete");
  const tv = b[tkhd.body];
  const trackId = u32(b, tkhd.body + (tv === 1 ? 20 : 12));
  const wAt = tkhd.start + tkhd.size - 8;
  const width = u32(b, wAt) >>> 16, height = u32(b, wAt + 4) >>> 16;
  const mv = b[mdhd.body];
  const timescale = u32(b, mdhd.body + (mv === 1 ? 20 : 12));
  // The track's defaults (mvex/trex), which a fragment may leave out.
  let def = { duration: 0, size: 0, flags: 0 };
  const mvex = child(b, moov, "mvex");
  for (const t of mvex ? boxes(b, mvex.body, mvex.start + mvex.size).filter((x) => x.type === "trex") : []) {
    if (u32(b, t.body + 4) === trackId) def = { duration: u32(b, t.body + 12), size: u32(b, t.body + 16), flags: u32(b, t.body + 20) };
  }
  const samples = [];
  for (const moof of top.filter((x) => x.type === "moof")) {
    for (const traf of boxes(b, moof.body, moof.start + moof.size).filter((x) => x.type === "traf")) {
      const tfhd = child(b, traf, "tfhd");
      if (!tfhd) continue;
      const ff = u32(b, tfhd.body) & 0xffffff;
      if (u32(b, tfhd.body + 4) !== trackId) continue;
      let p = tfhd.body + 8, base = moof.start;
      if (ff & 0x1) { base = u64(b, p); p += 8; }
      if (ff & 0x2) p += 4;
      let dDur = def.duration, dSize = def.size, dFlags = def.flags;
      if (ff & 0x8) { dDur = u32(b, p); p += 4; }
      if (ff & 0x10) { dSize = u32(b, p); p += 4; }
      if (ff & 0x20) { dFlags = u32(b, p); p += 4; }
      let next = null;
      for (const trun of boxes(b, traf.body, traf.start + traf.size).filter((x) => x.type === "trun")) {
        const v = b[trun.body], tf = u32(b, trun.body) & 0xffffff, n = u32(b, trun.body + 4);
        let q = trun.body + 8, at = next ?? base;
        if (tf & 0x1) { const o = u32(b, q); at = base + (o | 0); q += 4; }
        let first = null;
        if (tf & 0x4) { first = u32(b, q); q += 4; }
        for (let k = 0; k < n; k++) {
          const duration = tf & 0x100 ? u32(b, (q += 4) - 4) : dDur;
          const size = tf & 0x200 ? u32(b, (q += 4) - 4) : dSize;
          const flags = tf & 0x400 ? u32(b, (q += 4) - 4) : k === 0 && first !== null ? first : dFlags;
          let cto = 0;
          if (tf & 0x800) { const raw = u32(b, q); cto = v === 0 ? raw : raw | 0; q += 4; }
          if (at + size > b.length) throw new Error("sample past the end");
          samples.push({ offset: at, size, duration, sync: !(flags & 0x10000), cto });
          at += size;
        }
        next = at;
      }
    }
  }
  if (!samples.length) throw new Error("no video samples");
  return { timescale, width, height, stsd: b.slice(stsd.start, stsd.start + stsd.size), samples, bytes: b };
}

const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
/**
 * An ADTS stream (AAC with a 7- or 9-byte header per frame) as { sampleRate, channels, config (AudioSpecificConfig, 2
 * bytes), frames: [Uint8Array] (without headers), seconds }. Throws on a broken stream or frames that change format.
 */
export function readAdts(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const frames = [];
  let i = 0, fmt = null;
  while (i + 7 <= b.length) {
    if (b[i] !== 0xff || (b[i + 1] & 0xf6) !== 0xf0) throw new Error(`no ADTS sync at ${i}`);
    const crc = !(b[i + 1] & 0x01), profile = b[i + 2] >> 6, rate = (b[i + 2] >> 2) & 0x0f;
    const channels = ((b[i + 2] & 0x01) << 2) | (b[i + 3] >> 6);
    const length = ((b[i + 3] & 0x03) << 11) | (b[i + 4] << 3) | (b[i + 5] >> 5);
    const head = crc ? 9 : 7;
    if (length < head || i + length > b.length || rate >= RATES.length || !channels) throw new Error(`bad ADTS frame at ${i}`);
    const f = `${profile}/${rate}/${channels}`;
    if (fmt && fmt !== f) throw new Error("ADTS format changed");
    fmt = f;
    frames.push(b.slice(i + head, i + length));
    i += length;
  }
  if (!frames.length || i !== b.length) throw new Error("no ADTS frames");
  const [profile, rate, channels] = fmt.split("/").map(Number);
  const objectType = profile + 1;
  const config = new Uint8Array([(objectType << 3) | (rate >> 1), ((rate & 1) << 7) | (channels << 3)]);
  return { sampleRate: RATES[rate], channels, config, frames, seconds: frames.length * 1024 / RATES[rate] };
}

/** ADTS streams of one format, one after another (each beat's voice), as one stream's bytes. */
export function joinAdts(parts) {
  const all = parts.map((p) => (p instanceof Uint8Array ? p : new Uint8Array(p)));
  const fmts = new Set(all.map((p) => { const a = readAdts(p); return `${a.sampleRate}/${a.channels}`; }));
  if (fmts.size > 1) throw new Error("voice parts differ in format");
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of all) { out.set(p, o); o += p.length; }
  return out;
}

// ---- Writing --------------------------------------------------------------------------------------------------------
const enc = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const be32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const be16 = (n) => [(n >>> 8) & 255, n & 255];
function cat(parts) {
  const list = parts.map((p) => (p instanceof Uint8Array ? p : Uint8Array.from(p)));
  const out = new Uint8Array(list.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of list) { out.set(p, o); o += p.length; }
  return out;
}
const box = (name, ...parts) => { const body = cat(parts); return cat([be32(body.length + 8), enc(name), body]); };
const full = (name, version, flags, ...parts) => box(name, [version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255], ...parts);
const MATRIX = [0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000].flatMap(be32);

function sttsOf(durations) {
  const runs = [];
  for (const d of durations) { const r = runs[runs.length - 1]; if (r && r[1] === d) r[0] += 1; else runs.push([1, d]); }
  return full("stts", 0, 0, be32(runs.length), runs.flatMap(([n, d]) => [...be32(n), ...be32(d)]));
}
function trak({ id, kind, timescale, duration, movieDuration, width = 0, height = 0, stsd, sizes, durations, syncs = null, ctts = null, chunkOffset }) {
  const tkhd = full("tkhd", 0, 3, be32(0), be32(0), be32(id), be32(0), be32(movieDuration), be32(0), be32(0),
    be16(0), be16(kind === "soun" ? 1 : 0), be16(kind === "soun" ? 0x0100 : 0), be16(0), MATRIX, be32(width << 16), be32(height << 16));
  const mdhd = full("mdhd", 0, 0, be32(0), be32(0), be32(timescale), be32(duration), be16(0x55c4), be16(0));
  const hdlr = full("hdlr", 0, 0, be32(0), enc(kind), be32(0), be32(0), be32(0), enc(kind === "soun" ? "SoundHandler\0" : "VideoHandler\0"));
  const head = kind === "soun" ? full("smhd", 0, 0, be16(0), be16(0)) : full("vmhd", 0, 1, be16(0), be16(0), be16(0), be16(0));
  const dinf = box("dinf", full("dref", 0, 0, be32(1), full("url ", 0, 1)));
  const stbl = box("stbl", stsd, sttsOf(durations),
    ...(syncs && syncs.length < sizes.length ? [full("stss", 0, 0, be32(syncs.length), syncs.flatMap(be32))] : []),
    ...(ctts ? [ctts] : []),
    full("stsc", 0, 0, be32(1), be32(1), be32(sizes.length), be32(1)),
    full("stsz", 0, 0, be32(0), be32(sizes.length), sizes.flatMap(be32)),
    full("stco", 0, 0, be32(1), be32(chunkOffset)));
  return box("trak", tkhd, box("mdia", mdhd, hdlr, box("minf", head, dinf, stbl)));
}
function esds(config, avgBitrate) {
  const desc = (tag, body) => [tag, 0x80, 0x80, 0x80, body.length, ...body];
  const dsi = desc(0x05, [...config]);
  const dcd = desc(0x04, [0x40, 0x15, 0, 0x18, 0, ...be32(avgBitrate), ...be32(avgBitrate), ...dsi]);
  const es = desc(0x03, [0, 2, 0, ...dcd, ...desc(0x06, [0x02])]);
  return full("esds", 0, 0, es);
}

/**
 * Pure: one plain MP4 from the recorder's fragmented video and an ADTS voice: ftyp, moov (video track 1, audio track 2),
 * one mdat with the video samples then the audio frames; nothing re-encoded. Returns { bytes, seconds, video_seconds,
 * audio_seconds }.
 */
export function muxVoice(videoBytes, adtsBytes) {
  const v = readFragmented(videoBytes);
  const a = readAdts(adtsBytes);
  const vSizes = v.samples.map((s) => s.size), vDur = v.samples.map((s) => s.duration || 1);
  const vTotal = vDur.reduce((n, d) => n + d, 0);
  const aSizes = a.frames.map((f) => f.length), aTotal = a.frames.length * 1024;
  const movie = Math.max(Math.round(vTotal * 1000 / v.timescale), Math.round(aTotal * 1000 / a.sampleRate));
  const syncs = v.samples.map((s, i) => (s.sync ? i + 1 : 0)).filter(Boolean);
  const anyCto = v.samples.some((s) => s.cto);
  const ctts = anyCto ? full("ctts", 1, 0, be32(v.samples.length), v.samples.flatMap((s) => [...be32(1), ...be32(s.cto >>> 0)])) : null;
  const vBytes = vSizes.reduce((n, s) => n + s, 0);
  const avg = Math.round(aSizes.reduce((n, s) => n + s, 0) * 8 / Math.max(0.001, a.seconds));
  const mp4a = box("mp4a", [0, 0, 0, 0, 0, 0], be16(1), be32(0), be32(0), be16(a.channels), be16(16), be16(0), be16(0), be32(a.sampleRate << 16 >>> 0), esds(a.config, avg));
  const aStsd = full("stsd", 0, 0, be32(1), mp4a);
  const ftyp = box("ftyp", enc("isom"), be32(512), enc("isom"), enc("iso2"), enc("avc1"), enc("mp41"));
  const build = (vOff, aOff) => box("moov",
    full("mvhd", 0, 0, be32(0), be32(0), be32(1000), be32(movie), be32(0x00010000), be16(0x0100), be16(0), be32(0), be32(0), MATRIX, new Array(24).fill(0), be32(3)),
    trak({ id: 1, kind: "vide", timescale: v.timescale, duration: vTotal, movieDuration: Math.round(vTotal * 1000 / v.timescale), width: v.width, height: v.height, stsd: v.stsd, sizes: vSizes, durations: vDur, syncs, ctts, chunkOffset: vOff }),
    trak({ id: 2, kind: "soun", timescale: a.sampleRate, duration: aTotal, movieDuration: Math.round(aTotal * 1000 / a.sampleRate), stsd: aStsd, sizes: aSizes, durations: a.frames.map(() => 1024), chunkOffset: aOff }));
  const moovSize = build(0, 0).length;
  const mdatHead = 8;
  const vOff = ftyp.length + moovSize + mdatHead, aOff = vOff + vBytes;
  const moov = build(vOff, aOff);
  const mdatBody = new Uint8Array(vBytes + aSizes.reduce((n, s) => n + s, 0));
  let o = 0;
  for (const s of v.samples) { mdatBody.set(v.bytes.subarray(s.offset, s.offset + s.size), o); o += s.size; }
  for (const f of a.frames) { mdatBody.set(f, o); o += f.length; }
  const bytes = cat([ftyp, moov, be32(mdatBody.length + 8), enc("mdat"), mdatBody]);
  return { bytes, seconds: movie / 1000, video_seconds: vTotal / v.timescale, audio_seconds: a.seconds };
}
