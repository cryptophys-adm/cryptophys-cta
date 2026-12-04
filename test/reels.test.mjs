// E4 (owner 2026-12-02: "Siapkan jalur konversi MP4"): Instagram reels as MP4 recorded by the browser itself, no
// transcoding service. The recorder's format choice, the MP4's layout, the reel publisher's steps.
import test from "node:test";
import assert from "node:assert/strict";
import { pickMime, VIDEO_MIMES, videoHtml, videoScript } from "../src/video.mjs";
import { mp4Boxes, mp4Layout } from "../src/mp4.mjs";
import { publishInstagramReel, publishTo, REEL_MP4 } from "../src/publishers.mjs";
import { KIND_FAMILY, MANUAL_KINDS } from "../src/analysis-drafts.mjs";
import { withFamily } from "../src/app.mjs";
import { BRANDS } from "../src/brands.mjs";

const box = (type, body = new Uint8Array(0)) => { const b = new Uint8Array(8 + body.length); new DataView(b.buffer).setUint32(0, b.length); b.set([...type].map((c) => c.charCodeAt(0)), 4); b.set(body, 8); return b; };
const cat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };

test("the recorder's format: MP4 (H.264) for a reel, WebM otherwise; the first supported type, never another format", () => {
  assert.equal(pickMime("mp4", (m) => m === "video/mp4;codecs=avc1"), "video/mp4;codecs=avc1");
  assert.equal(pickMime("mp4", (m) => m.startsWith("video/webm")), null, "no mp4: none, never a webm");
  assert.equal(pickMime("webm", () => true), "video/webm;codecs=vp9");
  assert.equal(pickMime("mp4", () => { throw new Error("x"); }), null);
  const script = videoScript({ kind: "reel", text: "Education · XAUUSD key-level map\nPrice when read: 4118.40\n\nChart by TradingView.\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice." }, Object.values(BRANDS)[0]);
  assert.match(videoHtml("data:,", script, { format: "mp4" }), /"mimes":\["video\/mp4;codecs=avc1.42E01E","video\/mp4;codecs=avc1","video\/mp4"\]/);
  assert.match(videoHtml("data:,", script), /"mimes":\["video\/webm;codecs=vp9"/);
  assert.equal(script.kind, "Education · Key-level map");
  assert.deepEqual(VIDEO_MIMES.mp4.every((m) => m.startsWith("video/mp4")), true);
});

test("the MP4's layout: ftyp first, its moov, fragmented or not; anything else is not an MP4", () => {
  const frag = cat(box("ftyp", new Uint8Array(8)), box("moov", new Uint8Array(20)), box("moof"), box("mdat", new Uint8Array(30)), box("moof"), box("mdat", new Uint8Array(10)));
  assert.deepEqual(mp4Layout(frag), { ok: true, boxes: ["ftyp", "moov", "moof", "mdat", "moof", "mdat"], fragmented: true, moov_first: true });
  const flat = cat(box("ftyp"), box("mdat", new Uint8Array(4)), box("moov"));
  assert.deepEqual([mp4Layout(flat).fragmented, mp4Layout(flat).moov_first], [false, false]);
  assert.equal(mp4Layout(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0])).ok, false, "a WebM");
  assert.equal(mp4Boxes(cat(box("ftyp"), new Uint8Array([0, 0, 0, 99, 0x6d]))), null, "a truncated box");
});

const account = { access_token: "IGAAtoken", user_id: "9" };
const URL_OK = `https://cta.cryptophys.work/media/${"a".repeat(32)}.mp4`;
const ig = ({ failAt = null, status = "FINISHED" } = {}) => {
  const log = [];
  const f = async (url, init) => {
    const u = String(url), m = init?.method ?? "GET";
    const body = init?.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : null;
    log.push({ m, u, body });
    if (u.includes("/me?")) return Response.json({ user_id: "9" });
    if (m === "POST" && u.endsWith("/9/media")) return failAt === "create" ? Response.json({ error: { message: "bad video", code: 2207026 } }, { status: 400 }) : Response.json({ id: "77" });
    if (u.endsWith("/media_publish")) return failAt === "publish" ? Response.json({ error: { message: "nope" } }, { status: 400 }) : Response.json({ id: "reel-1" });
    return Response.json({ status_code: failAt === "status" ? "ERROR" : status });
  };
  f.log = log;
  return f;
};

test("the reel publisher: our own https MP4 only; REELS with the caption, a bounded wait, then publish; checkOnly never publishes; each step named when it fails", async () => {
  assert.ok(REEL_MP4.test(URL_OK));
  for (const bad of [URL_OK.replace(".mp4", ".webm"), "https://evil.example/media/x.mp4", "http://cta.cryptophys.work/media/" + "a".repeat(32) + ".mp4"]) await assert.rejects(publishInstagramReel({ account, caption: "c", videoUrl: bad }), /public https mp4/);
  const f = ig();
  const r = await publishInstagramReel({ account, caption: "The caption", videoUrl: URL_OK, fetcher: f, sleep: async () => {} });
  assert.deepEqual(r, { remote_id: "reel-1", container_id: "77" });
  const create = f.log.find((x) => x.m === "POST" && x.u.endsWith("/9/media"));
  assert.deepEqual([create.body.media_type, create.body.video_url, create.body.caption], ["REELS", URL_OK, "The caption"]);
  const check = ig();
  assert.deepEqual(await publishInstagramReel({ account, caption: "c", videoUrl: URL_OK, fetcher: check, checkOnly: true, sleep: async () => {} }), { checked: true, container_id: "77", status: "FINISHED" });
  assert.ok(!check.log.some((x) => x.u.endsWith("/media_publish")), "the check never publishes");
  for (const step of ["create", "status", "publish"]) {
    const g = ig({ failAt: step });
    await assert.rejects(publishInstagramReel({ account, caption: "c", videoUrl: URL_OK, fetcher: g, sleep: async () => {} }), new RegExp(`instagram reel ${step}`));
    if (step !== "publish") assert.ok(!g.log.some((x) => x.u.endsWith("/media_publish")));
  }
  await assert.rejects(publishInstagramReel({ account, caption: "c", videoUrl: URL_OK, fetcher: ig({ status: "IN_PROGRESS" }), sleep: async () => {}, polls: 3 }), /instagram reel status: container not ready in time/, "a bounded wait");
  const dry = await publishTo("instagram", { account, draft: { kind: "reel", text: "cap", image_url: URL_OK }, dryRun: true });
  assert.equal(dry.requests[0].params.media_type, "REELS");
});

test("a reel is the key-level map's family for the settings; auto-approved only by its own kind, ticked by a person on Instagram (owner 2026-12-04)", async () => {
  const { normalizeSettings, defaultSettings, AUTO_KINDS } = await import("../src/settings.mjs");
  assert.equal(KIND_FAMILY.reel, "key_levels");
  assert.ok(MANUAL_KINDS.includes("reel"));
  assert.ok(!withFamily(["key_levels"]).includes("reel"), "never through the Key-level map's auto-approve");
  assert.ok(AUTO_KINDS.includes("reel") && withFamily(["reel"]).includes("reel"));
  assert.ok(!defaultSettings("instagram").auto_approve.includes("reel"), "off until a person ticks it");
  assert.deepEqual(normalizeSettings("instagram", { auto_approve: ["reel"] }).settings.auto_approve, ["reel"]);
  assert.deepEqual(normalizeSettings("threads", { auto_approve: ["reel", "carousel"] }).settings.auto_approve, ["carousel"], "the reel only on Instagram");
});
