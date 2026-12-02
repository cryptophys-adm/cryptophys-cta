// MP4 files from the recorder (E4, owner 2026-12-02: "Siapkan jalur konversi MP4"): Chromium's MediaRecorder writes a
// fragmented MP4 (ftyp, moov, then moof/mdat pairs). Pure helpers to read a file's top-level boxes, for the render's own
// check and the studio's reel check; nothing here changes a file.

/** The top-level boxes of an MP4: [{ type, offset, size }], or null when the bytes are not a well-formed box list. */
export function mp4Boxes(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes ?? []);
  const out = [];
  let i = 0;
  while (i + 8 <= b.length) {
    let size = ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
    const type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
    let head = 8;
    if (size === 1) {
      if (i + 16 > b.length) return null;
      size = Number(new DataView(b.buffer, b.byteOffset + i + 8, 8).getBigUint64(0));
      head = 16;
    } else if (size === 0) size = b.length - i;
    if (!/^[\x20-\x7e]{4}$/.test(type) || size < head || i + size > b.length) return null;
    out.push({ type, offset: i, size });
    i += size;
  }
  return i === b.length ? out : null;
}

/** Pure: a short description of an MP4's layout: { ok, boxes: [types], fragmented, moov_first }. */
export function mp4Layout(bytes) {
  const boxes = mp4Boxes(bytes);
  if (!boxes || boxes[0]?.type !== "ftyp") return { ok: false, boxes: boxes ? boxes.map((x) => x.type) : null };
  const types = boxes.map((x) => x.type);
  const moov = types.indexOf("moov"), mdat = types.indexOf("mdat");
  return { ok: moov > 0, boxes: types.slice(0, 12), fragmented: types.includes("moof"), moov_first: moov > 0 && (mdat < 0 || moov < mdat) };
}
