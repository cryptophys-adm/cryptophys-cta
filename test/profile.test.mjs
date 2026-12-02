// cta-profile (src/agent/profile.mjs): ig-profile's 12-part rubric on our channels' profiles, read from their own APIs.
import test from "node:test";
import assert from "node:assert/strict";
import { RUBRIC, scoreProfile, profileOf, profileDue, profileKey, PROFILE_CHANNELS, PROFILE_EVERY_DAYS } from "../src/agent/profile.mjs";

const NOW = Date.parse("2026-12-02T03:00:00Z");
const day = 86_400_000;
const item = (s, id) => s.items.find((x) => x.id === id);

test("rubric.json's twelve items, 100 points", () => {
  assert.equal(RUBRIC.length, 12);
  assert.equal(RUBRIC.reduce((s, r) => s + r.points, 0), 100);
  assert.deepEqual(PROFILE_CHANNELS, ["threads", "telegram"]);
  assert.equal(profileKey("threads"), "agent_profile:threads");
});

test("Threads: Instagram's surfaces are n/a, what the API does not show is a person's, the rest measured; the score is over what is measured", () => {
  const p = { channel: "threads", name: "Cryptophys", handle: "cryptophys", bio: "Trader | Coder | Gold", photo: true, pinned: null, contact: null };
  const s = scoreProfile(p, { activity: { last_post_at: new Date(NOW - 2 * day).toISOString(), replied_at: null }, handles: { telegram: "cryptophys" }, now: NOW });
  assert.deepEqual(["highlights", "grid_legibility", "story_presence", "category_contact"].map((id) => item(s, id).mode), ["n/a", "n/a", "n/a", "n/a"]);
  assert.deepEqual(["pinned_three", "link"].map((id) => item(s, id).mode), ["person", "person"]);
  const auto = s.items.filter((x) => x.mode === "auto");
  assert.equal(s.covered, auto.reduce((a, x) => a + x.points, 0));
  assert.equal(s.score, Math.round((auto.reduce((a, x) => a + x.earned, 0) / s.covered) * 100));
  // A name alone: no word people search; a pipe-separated bio; posted but no reply this week.
  assert.equal(item(s, "name_field").earned, 3);
  assert.equal(item(s, "bio_first_line").earned, 3);
  assert.equal(item(s, "bio_body").earned, 0);
  assert.equal(item(s, "recent_activity").earned, 7);
  assert.equal(item(s, "handle").earned, 6, "the same handle on Telegram");
  // Fix first: the most points lost first, each with the rubric's words, and options where copy is asked.
  assert.deepEqual(s.fixes.map((f) => f.lost), [...s.fixes.map((f) => f.lost)].sort((a, b) => b - a));
  const name = s.fixes.find((f) => f.id === "name_field");
  assert.equal(name.options.length, 3);
  assert.ok(name.options.every((o) => o.length <= 30 && /XAUUSD|gold/i.test(o)), JSON.stringify(name.options));
  assert.deepEqual(name.options, ["Cryptophys | XAUUSD gold", "Cryptophys | Gold key levels", "Cryptophys · XAUUSD education"], "whole options only, none cut mid-word");
  const long = scoreProfile({ ...p, name: "A very long account name here" }, { now: NOW }).fixes.find((f) => f.id === "name_field").options;
  assert.ok(long.length === 3 && long.every((o) => o.length <= 30), JSON.stringify(long));
  assert.match(name.full_marks, /words people search/);
});

test("a full profile scores 100 over what is measured, and has nothing to fix", () => {
  const p = { channel: "telegram", name: "Cryptophys · XAUUSD gold", handle: "cryptophys", bio: "Gold (XAUUSD) key levels and chart patterns, explained as they form.\nEvery post is education, not advice. cta.cryptophys.work", photo: true, pinned: { text: "What this channel is: XAUUSD education." }, contact: true };
  const s = scoreProfile(p, { activity: { last_post_at: new Date(NOW - day).toISOString(), replied_at: new Date(NOW - day).toISOString() }, handles: { threads: "cryptophys" }, now: NOW });
  assert.equal(s.score, 100, JSON.stringify(s.items.filter((x) => x.mode === "auto" && x.earned < x.points)));
  assert.deepEqual(s.fixes, []);
  assert.equal(s.covered, 100 - 8 - 8 - 6, "Telegram: highlights, grid and stories are n/a");
});

test("what loses points: no pin, links that are a menu or not ours, a handle that differs or has stacked digits, a gap in posting", () => {
  const base = { channel: "telegram", name: "Cryptophys gold", handle: "cryptophys", bio: "Gold key levels explained for learners.\nhttps://a.example.com https://cta.cryptophys.work", photo: false, pinned: false, contact: false };
  const s = scoreProfile(base, { activity: { last_post_at: new Date(NOW - 40 * day).toISOString() }, handles: { threads: "cryptophys_gold" }, now: NOW });
  assert.equal(item(s, "pinned_three").earned, 0);
  assert.equal(item(s, "link").earned, 5, "two links: a menu");
  assert.equal(item(s, "photo").earned, 0);
  assert.equal(item(s, "category_contact").earned, 0);
  assert.equal(item(s, "handle").earned, 3);
  assert.match(item(s, "handle").why, /differs from @cryptophys_gold on threads/);
  assert.equal(item(s, "recent_activity").earned, 0);
  assert.match(item(s, "recent_activity").why, /40 days ago/);
  assert.equal(item(scoreProfile({ ...base, handle: "crypto__phys99" }, { now: NOW }), "handle").earned, 3);
  assert.equal(item(scoreProfile({ ...base, bio: "Gold key levels explained for learners.\nhttps://a.example.com" }, { now: NOW }), "link").earned, 3, "no link to our site");
});

test("profileOf reads Threads' /me and Telegram's getChat into one shape (read only: GET)", async () => {
  const urls = [];
  const get = async (url) => {
    urls.push(url);
    if (url.startsWith("https://graph.threads.net/v1.0/me?")) return { id: "1", username: "cryptophys", name: "Cryptophys", threads_biography: "Gold.", threads_profile_picture_url: "https://x/y.jpg", is_verified: false };
    if (url.includes("/getChat?")) return { ok: true, result: { id: -100, title: "Cryptophys", username: "cryptophys", description: "Gold.", photo: { small_file_id: "a" }, pinned_message: { text: "XAUUSD education" }, linked_chat_id: -200 } };
    throw new Error("unexpected");
  };
  const th = await profileOf("threads", { access_token: "tok" }, get);
  assert.deepEqual(th, { channel: "threads", name: "Cryptophys", handle: "cryptophys", bio: "Gold.", photo: true, pinned: null, contact: null, verified: false });
  assert.match(urls[0], /fields=id%2Cusername%2Cname%2Cthreads_profile_picture_url%2Cthreads_biography%2Cis_verified/);
  const tg = await profileOf("telegram", { bot_token: "123:abc", chat_id: "@cryptophys" }, get);
  assert.deepEqual(tg, { channel: "telegram", name: "Cryptophys", handle: "cryptophys", bio: "Gold.", photo: true, pinned: { text: "XAUUSD education" }, contact: true, verified: false });
  assert.match(urls[1], /^https:\/\/api\.telegram\.org\/bot123:abc\/getChat\?chat_id=%40cryptophys$/);
  await assert.rejects(profileOf("x", {}, get), /no profile reader/);
});

test("profileDue: never scored, or older than 30 days", () => {
  assert.equal(profileDue(null, NOW), true);
  assert.equal(profileDue({ scored_at: new Date(NOW - (PROFILE_EVERY_DAYS - 1) * day).toISOString() }, NOW), false);
  assert.equal(profileDue({ scored_at: new Date(NOW - PROFILE_EVERY_DAYS * day).toISOString() }, NOW), true);
});
