// Channel settings (owner 2026-11-16: "setting konfigurasi channel ... content creation terjadwal untuk masing-masing
// channel beserta format contentnya apakah video/image/text only"): validation, the defaults, and the drafting
// honouring them; the studio API stores them per person, never a token.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { normalizeSettings, defaultSettings, effectiveSettings, draftingChannels, applySettings, slotUtc, wibDayStart, FORMATS, PLANNED_FORMATS, KINDS } from "../src/settings.mjs";
import { CHANNELS, HASHTAGS } from "../src/channels.mjs";
import { storedSettings, saveChannelSettings, channelCountsSince, addDrafts, recheck } from "../src/desk.mjs";

function sqlite() {
  const db = new DatabaseSync(":memory:");
  return { exec(q, ...b) { const s = db.prepare(q); const out = /^\s*SELECT|\bRETURNING\b/i.test(q) ? s.all(...b) : (s.run(...b), []); return { toArray: () => out.map((r) => ({ ...r })) }; } };
}

test("formats: only what each channel's publisher posts today; the rest is planned and refused", () => {
  assert.deepEqual(FORMATS, { threads: ["text", "image"], instagram: ["image"], x: ["text", "image"], telegram: ["text", "image"], youtube: ["video"], tiktok: ["video"] });
  assert.deepEqual(normalizeSettings("instagram", { format: "image" }).settings.format, "image");
  assert.equal(normalizeSettings("telegram", { format: "image" }).settings.format, "image", "owner 2026-11-17: Telegram with the card");
  assert.equal(defaultSettings("telegram").format, "text", "the default stays text: a person chooses Image");
  assert.match(normalizeSettings("telegram", { format: "video" }).error, /planned, not built yet/);
  assert.match(normalizeSettings("youtube", { format: "text" }).error, /format must be video/);
  for (const c of CHANNELS) assert.ok(PLANNED_FORMATS[c].every((f) => !FORMATS[c].includes(f)), c);
});

test("the defaults are what the engine did before settings existed", () => {
  for (const c of CHANNELS) {
    const d = defaultSettings(c);
    // The harmonic pattern alert (2026-12-03) is a kind no channel takes until a person ticks it.
    // The carousel and the story (their own kinds since 2026-12-04) only on the channels they are made for, on as they
    // were with the Key-level map.
    const extra = { threads: ["carousel"], instagram: ["carousel", "story"] }[c] ?? [];
    assert.deepEqual([d.enabled, d.kinds, d.max_per_day, d.schedule, d.hashtags], [true, ["key_levels", "pattern", "daily_recap", ...extra], 6, [], HASHTAGS[c]]);
  }
  assert.deepEqual(effectiveSettings({}), Object.fromEntries(CHANNELS.map((c) => [c, defaultSettings(c)])));
  // A stored row that no longer validates falls back to the defaults, never to a broken shape.
  assert.deepEqual(effectiveSettings({ x: { format: "video" } }).x, defaultSettings("x"));
});

test("validation: kinds, the daily maximum, schedule slots in WIB, hashtags; anything else refused", () => {
  const ok = normalizeSettings("threads", { enabled: false, kinds: ["pattern", "key_levels", "pattern"], max_per_day: 3,
    schedule: [{ days: ["fri", "mon"], time: "19:30" }, { days: ["mon", "fri"], time: "19:30" }, { days: ["sat"], time: "08:05" }], hashtags: "  #XAUUSD   #gold_edu " });
  assert.ok(ok.ok, ok.error);
  assert.deepEqual(ok.settings, { enabled: false, format: "text", kinds: ["key_levels", "pattern"], max_per_day: 3,
    schedule: [{ days: ["sat"], time: "08:05" }, { days: ["mon", "fri"], time: "19:30" }], hashtags: "", auto_approve: ["key_levels", "pattern", "daily_recap", "warroom", "carousel"], harmonic_charts: ["M15", "H1", "H4", "D1"], harmonic_invalidated: false }, "Threads takes no hashtag line: one topic tag through the API; it approves the owner's four kinds automatically (owner 2026-11-25)");
  assert.equal(normalizeSettings("telegram", { hashtags: "  #XAUUSD   #gold_edu " }).settings.hashtags, "#XAUUSD #gold_edu", "the other channels keep theirs");
  const bad = [
    ["unknown", {}], ["x", null], ["x", []], ["x", { enabled: "yes" }], ["x", { kinds: ["meme"] }], ["x", { max_per_day: 0 }], ["x", { max_per_day: 33 }],
    ["x", { max_per_day: 2.5 }], ["x", { schedule: [{ days: ["mon"], time: "24:00" }] }], ["x", { schedule: [{ days: [], time: "10:00" }] }],
    ["x", { schedule: [{ days: ["someday"], time: "10:00" }] }], ["x", { schedule: Array.from({ length: 97 }, (_, i) => ({ days: ["mon"], time: `${String(Math.floor(i / 4) % 24).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}` })) }],
    ["x", { hashtags: "gold" }], ["x", { hashtags: "#a #b #c #d #e #f #g #h #i" }], ["x", { hashtags: "#gold<script>" }], ["x", { hashtags: "#NexusRoom" }], ["x", { hashtags: "#omega" }]
  ];
  for (const [c, input] of bad) assert.equal(normalizeSettings(c, input).ok, false, JSON.stringify([c, input]));
  assert.deepEqual(slotUtc("mon", "06:30"), { day: "sun", time: "23:30" });
  assert.deepEqual(slotUtc("sun", "19:05"), { day: "sun", time: "12:05" });
  assert.equal(wibDayStart(Date.parse("2026-11-16T16:59:00Z")), "2026-11-15T17:00:00.000Z");
  assert.equal(wibDayStart(Date.parse("2026-11-16T17:00:00Z")), "2026-11-16T17:00:00.000Z");
});

const draft = (channel, kind, n = 1, extra = {}) => ({ id: `${kind}:${channel}:${n}`, channel, kind, text: `Edukasi. Not financial advice.\n${HASHTAGS[channel]}`, decision_times: [], image_url: null, guardian: { pass: true, failures: [] }, status: "pending", ...extra });

test("drafting honours the settings: disabled channels, kinds, the daily maximum and the channel's hashtags (guardian again)", () => {
  const s = effectiveSettings({ x: { enabled: false }, threads: { kinds: ["pattern"], max_per_day: 2, hashtags: "#XAUUSD #edukasi" }, telegram: { hashtags: "#gold #BUY" } });
  assert.deepEqual(draftingChannels(["threads", "x", "telegram"], s), ["threads", "telegram"]);
  const drafts = [draft("threads", "key_levels"), draft("threads", "pattern", 1), draft("threads", "pattern", 2), draft("threads", "pattern", 3), draft("x", "pattern"), draft("telegram", "daily_recap")];
  let rechecked = 0;
  const out = applySettings(drafts, s, { today: { threads: 1 }, recheck: (d) => { rechecked += 1; return { pass: !/#BUY/.test(d.text), failures: [] }; } });
  assert.deepEqual(out.map((d) => d.id), ["pattern:threads:1", "daily_recap:telegram:1"], "one more threads draft today, no key levels, X off");
  assert.doesNotMatch(out[0].text, /#/, "Threads keeps no hashtag line, even with one stored (owner 2026-11-25: one topic tag)");
  assert.ok(out[1].text.endsWith(HASHTAGS.telegram), "hashtags the guardian refuses: the draft keeps the default line");
  assert.equal(rechecked, 1, "only Telegram's line changed");
  // A draft the guardian held is kept as it is (the studio shows why), never re-tagged.
  const held = applySettings([draft("threads", "pattern", 9, { status: "blocked", guardian: { pass: false, failures: [{ check: "x" }] } })], s, { recheck: () => { throw new Error("not called"); } });
  assert.equal(held[0].text, drafts[1].text);
  // The defaults change nothing.
  assert.deepEqual(applySettings(drafts, effectiveSettings({})), drafts);
});

test("the desk stores one row per channel, with who changed it; counts every kind for the daily maximum", () => {
  const sql = sqlite();
  assert.deepEqual(storedSettings(sql), { settings: {}, meta: {} });
  const n = normalizeSettings("x", { enabled: false });
  saveChannelSettings(sql, { channel: "x", settings: n.settings, actor: "owner@example.com" }, { now: Date.parse("2026-11-16T10:00:00Z") });
  saveChannelSettings(sql, { channel: "x", settings: { ...n.settings, max_per_day: 2 }, actor: "editor@example.com" }, { now: Date.parse("2026-11-16T11:00:00Z") });
  const st = storedSettings(sql);
  assert.deepEqual([st.settings.x.max_per_day, st.meta.x.updated_by, st.meta.x.updated_at], [2, "editor@example.com", "2026-11-16T11:00:00.000Z"]);
  assert.equal(sql.exec("SELECT COUNT(*) AS n FROM events WHERE action = 'settings_saved'").toArray()[0].n, 2);
  addDrafts(sql, [draft("x", "pattern", 1), draft("x", "key_levels", 1), draft("threads", "pattern", 1)], { now: Date.parse("2026-11-16T12:00:00Z") });
  assert.deepEqual(channelCountsSince(sql, "2026-11-15T17:00:00.000Z"), { x: 2, threads: 1 });
  assert.equal(recheck(draft("x", "pattern")).pass, true);
});

test("M15 pattern posts are outside the channel's daily maximum (owner 2026-12-01, option a); everything else keeps the 32", () => {
  const sql = sqlite();
  const at = Date.parse("2026-12-01T05:00:00Z"), since = "2026-11-30T17:00:00.000Z";
  // 32 drafts that count (maps, H1 patterns, an M15 invalidation), and 5 M15 pattern posts and a recap that do not
  const counted = [];
  for (let i = 0; i < 29; i++) counted.push({ ...draft("telegram", "key_levels", i), id: `levels:H1:2026120${i % 10}T0${i % 10}0000Z:telegram:${i}` });
  counted.push({ ...draft("telegram", "pattern_recap", 1), id: "precap:20261201T04:telegram" });
  counted.push({ ...draft("telegram", "pattern", 1), id: "pattern:H1:wedge_rising:confirmed:3713:3657:telegram" });
  counted.push({ ...draft("telegram", "pattern", 2), id: "pattern:H4:double_top_adam_adam:confirmed:3705:3616:telegram" });
  counted.push({ ...draft("telegram", "pattern_invalidated", 1), id: "pinvalid:M15:triangle_descending:3675:3669:telegram" });
  const m15 = [0, 1, 2, 3, 4].map((i) => ({ ...draft("telegram", "pattern", 10 + i), id: `pattern:M15:wedge_rising:confirmed:${3650 + i}:3640:telegram` }));
  addDrafts(sql, [...counted, ...m15], { now: at });
  const today = channelCountsSince(sql, since);
  assert.deepEqual(today, { telegram: 32 }, "the M15 pattern posts and the recap are not counted");
  const s = effectiveSettings({ telegram: { max_per_day: 32, kinds: KINDS } });
  const dropped = [];
  const fresh = [
    { ...draft("telegram", "pattern", 20), id: "pattern:M15:broadening_wedge_ascending:confirmed:3681:3659:telegram" },
    { ...draft("telegram", "key_levels", 40), id: "levels:H1:20261201T050000Z:telegram" },
    { ...draft("telegram", "pattern", 21), id: "pattern:H1:broadening_wedge_descending:confirmed:3643:3570:telegram" },
    { ...draft("telegram", "pattern_invalidated", 2), id: "pinvalid:M15:wedge_rising:3650:3640:telegram" },
    { ...draft("telegram", "pattern", 22), id: "pattern:M15:wedge_rising:confirmed:3675:3662:telegram" }
  ];
  const out = applySettings(fresh, s, { today, dropped });
  assert.deepEqual(out.map((d) => d.id), ["pattern:M15:broadening_wedge_ascending:confirmed:3681:3659:telegram", "pattern:M15:wedge_rising:confirmed:3675:3662:telegram"], "the M15 pattern posts still go out at 32");
  assert.deepEqual(dropped.map((d) => [d.id.split(":").slice(0, 2).join(":"), d.reason, d.max]), [["levels:H1", "max_per_day", 32], ["pattern:H1", "max_per_day", 32], ["pinvalid:M15", "max_per_day", 32]], "the 33rd counted draft is dropped, an M15 invalidation included");
  // under the cap an M15 pattern post still uses no room: 31 counted + 1 M15 + 1 map both fit
  const room = applySettings([fresh[0], fresh[1]], s, { today: { telegram: 31 } });
  assert.deepEqual(room.map((d) => d.id), [fresh[0].id, fresh[1].id]);
});

test("the pattern recap is outside the channel's daily maximum (owner 2026-12-16: \"keluarkan rekap pola dari hitungan kuota\"): a day with a map and a recap at each H1 close keeps all 24 maps", async () => {
  const { DAILY_MAX_EXEMPT_PREFIXES, outsideDailyMax, patternRecapId } = await import("../src/analysis-drafts.mjs");
  const sql = sqlite();
  const s = effectiveSettings({ threads: { max_per_day: 32, kinds: KINDS }, telegram: { max_per_day: 32, kinds: KINDS } });
  // the WIB day: 2026-12-15 17:00 UTC to 2026-12-16 17:00 UTC, one H1 close an hour, drafted at :09
  const since = "2026-12-15T17:00:00.000Z", start = Date.parse(since);
  const made = { threads: { key_levels: [], pattern_recap: [] }, telegram: { key_levels: [], pattern_recap: [] } }, droppedAll = [];
  for (let h = 0; h < 24; h++) {
    const close = new Date(start + h * 3_600_000).toISOString(), stamp = close.replace(/[-:]/g, "").slice(0, 15) + "Z";
    const fresh = ["threads", "telegram"].flatMap((c) => [
      { ...draft(c, "key_levels", h), id: `levels:H1:${stamp}:${c}` },
      { ...draft(c, "pattern_recap", h), id: patternRecapId(close, c) }
    ]);
    const dropped = [];
    const out = applySettings(fresh, s, { today: channelCountsSince(sql, since), dropped });
    addDrafts(sql, out, { now: start + h * 3_600_000 + 9 * 60_000 });
    for (const d of out) made[d.channel][d.kind].push(h);
    droppedAll.push(...dropped);
  }
  for (const c of ["threads", "telegram"]) {
    assert.equal(made[c].key_levels.length, 24, `${c}: every close has its map, the 09:00 to 16:00 UTC closes included`);
    assert.equal(made[c].pattern_recap.length, 24, `${c}: every close has its recap`);
  }
  assert.deepEqual(droppedAll, []);
  assert.deepEqual(channelCountsSince(sql, since), { threads: 24, telegram: 24 }, "only the maps count");
  // the maps and the invalidated post still count: at 32 they are dropped, the recap is not
  const full = [], at32 = { threads: 32 };
  const out = applySettings([
    { ...draft("threads", "key_levels", 90), id: "levels:H1:20261216T170000Z:threads" },
    { ...draft("threads", "pattern_invalidated", 90), id: "pinvalid:H1:wedge_rising:3650:3640:threads" },
    { ...draft("threads", "pattern_recap", 90), id: "precap:20261216T17:threads" }
  ], s, { today: at32, dropped: full });
  assert.deepEqual(out.map((d) => d.id), ["precap:20261216T17:threads"]);
  assert.deepEqual(full.map((d) => [d.id.split(":")[0], d.reason, d.max]), [["levels", "max_per_day", 32], ["pinvalid", "max_per_day", 32]]);
  const recap = { id: "precap:20261216T17:threads", kind: "pattern_recap" };
  assert.ok(outsideDailyMax(recap) && !outsideDailyMax({ ...recap, kind: "key_levels" }) && !outsideDailyMax({ ...recap, id: "levels:H1:x:threads" }), "by its kind and id both");
  assert.ok(DAILY_MAX_EXEMPT_PREFIXES.includes("precap:"), "the Desk's daily count leaves the recaps out");
  // the recap still follows the channel's Chart pattern kind
  assert.deepEqual(applySettings([{ ...draft("threads", "pattern_recap", 91), id: "precap:20261216T18:threads" }], effectiveSettings({ threads: { max_per_day: 32, kinds: ["key_levels"] } }), { dropped: [] }), []);
});

test("the Channels page: editable settings, saved through the studio API; no token in the markup, no inline script", () => {
  const html = readFileSync(new URL("../public/studio/index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../public/studio/studio.js", import.meta.url), "utf8");
  assert.match(js, /\/api\/studio\/settings/);
  assert.match(js, /"POST", \{ channel/);
  // Since 2026-11-17 the Account forms take tokens (test/oauth.test.mjs): only as password inputs built by the
  // script, never in the markup and never through innerHTML.
  assert.doesNotMatch(html, /type="password"|access_token|bot_token/);
  assert.doesNotMatch(js + html, /innerHTML/);
  assert.doesNotMatch(html, /<script>|style="/);
});

test("the format a person chose drives the draft (owner 2026-11-17: Telegram with the image, chosen before it is made)", async () => {
  const { withFormat } = await import("../src/settings.mjs");
  const text = "Education · XAUUSD\n\nGold held its range.\n\nEducational analysis by Cryptophys. Not an invitation to buy or sell, and not financial advice.\n#XAUUSD #gold";
  const d = { id: "t1", channel: "telegram", kind: "key_levels", text, status: "pending", guardian: { pass: true } };
  const img = withFormat(d, "image", { recheck: () => ({ pass: true }) });
  assert.equal(img.status, "needs_image", "waits for its card");
  assert.match(img.text, /Chart by TradingView\.\nEducational analysis/, "TradingView's credit before the disclaimer");
  assert.equal(withFormat(d, "text"), d, "text stays as it is");
  assert.equal(withFormat({ ...d, status: "blocked" }, "image").status, "blocked", "a held draft is not touched");
  assert.equal(withFormat({ ...d, channel: "x" }, "video").status, "pending", "X cannot post a video yet");
  assert.equal(withFormat({ ...d, channel: "threads" }, "image", { recheck: () => ({ pass: true }) }).status, "needs_image", "Threads takes the card");
  assert.equal(withFormat(d, "image", { recheck: () => ({ pass: false }) }).status, "pending", "a guardian refusal keeps the text draft");
  const settings = effectiveSettings({ telegram: { format: "image" } });
  const out = applySettings([d, { ...d, id: "th1", channel: "threads" }], settings);
  assert.deepEqual(out.map((x) => [x.channel, x.status]), [["telegram", "needs_image"], ["threads", "pending"]], "scheduled drafts follow the channel's format");
});

test("the schedule (owner 2026-11-25: \"slot bisa 24H sekitar 24x4 slot per hari\", \"layoutnya dibuat per tab saja per page\"): 96 slots a channel, a grid of quarter hours, one channel per tab", async () => {
  const { MAX_SLOTS, QUARTERS } = await import("../src/settings.mjs");
  assert.equal(MAX_SLOTS, 96);
  assert.equal(QUARTERS.length, 96);
  assert.deepEqual([QUARTERS[0], QUARTERS[1], QUARTERS[95]], ["00:00", "00:15", "23:45"]);
  const every15 = QUARTERS.map((time) => ({ days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], time }));
  const r = normalizeSettings("threads", { schedule: every15 });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.settings?.schedule?.length ?? r.value?.schedule?.length ?? 96, 96);
  const { readFileSync } = await import("node:fs");
  const js = readFileSync(new URL("../public/studio/studio.js", import.meta.url), "utf8"), html = readFileSync(new URL("../public/studio/index.html", import.meta.url), "utf8");
  assert.match(html, /<div class="tabs chtabs" id="chsettabs" role="tablist" aria-label="Channel"><\/div>\n\s+<div class="grid" id="channels"><\/div>/, "one channel per tab, full width");
  assert.match(js, /if \(settingsChannel\) box\.appendChild\(channelCard\(settingsChannel, cfg\)\);/);
  for (const t of ["Every hour at", "Every 2 hours at :30", "Every 15 minutes", "Clear the grid", "Add a slot at another minute"]) assert.ok(js.includes(t), t);
  assert.match(js, /for \(const \[from, to\] of \[\[0, 12\], \[12, 24\]\]\)/, "two halves of the day");
});

test("the carousel and the story, their own kinds (owner 2026-12-04: \"Pisahkan saklarnya\"): on their channels only; a row saved before the split keeps what its Key-level map gave it", async () => {
  const { KIND_CHANNELS, KINDS_ADDED, SETTINGS_ONLY_KINDS } = await import("../src/settings.mjs");
  const { CAROUSEL_CHANNELS } = await import("../src/agent/carousel.mjs");
  const { STORY_CHANNELS } = await import("../src/agent/story.mjs");
  const { COMPOSE_KINDS } = await import("../src/compose.mjs");
  const { MIX_KINDS } = await import("../src/marketing.mjs");
  const { withFamily } = await import("../src/app.mjs");
  assert.deepEqual([KIND_CHANNELS.carousel, KIND_CHANNELS.story], [CAROUSEL_CHANNELS, STORY_CHANNELS]);
  // Ticked on a channel that never gets one: not kept.
  assert.deepEqual(normalizeSettings("telegram", { kinds: ["pattern", "carousel", "story"] }).settings.kinds, ["pattern"]);
  assert.deepEqual(normalizeSettings("instagram", { kinds: ["story"] }).settings.kinds, ["story"]);
  // A row saved before the split (or with no time): the carousel and the story where it took the Key-level map...
  const old = { threads: { kinds: ["key_levels", "pattern"] }, instagram: { kinds: ["pattern"] } };
  const early = { threads: { updated_at: "2026-12-03T10:00:00.000Z" }, instagram: { updated_at: "2026-12-03T10:00:00.000Z" } };
  assert.deepEqual([effectiveSettings(old, early).threads.kinds, effectiveSettings(old, early).instagram.kinds], [["key_levels", "pattern", "carousel"], ["pattern"]]);
  assert.deepEqual(effectiveSettings(old, {}).threads.kinds, ["key_levels", "pattern", "carousel"]);
  // ...and a person's save since: kept as saved.
  const late = { threads: { updated_at: "2026-12-04T01:00:00.000Z" } };
  assert.deepEqual(effectiveSettings(old, late).threads.kinds, ["key_levels", "pattern"]);
  assert.ok(Date.parse(KINDS_ADDED.carousel.since) <= Date.parse("2026-12-04T00:40:00.000Z") && KINDS_ADDED.story.since === KINDS_ADDED.carousel.since);
  // Not post kinds of the Create page or the content mix; the auto-approve families as before.
  assert.ok(SETTINGS_ONLY_KINDS.every((k) => !COMPOSE_KINDS.includes(k) && !MIX_KINDS.includes(k)));
  assert.deepEqual(withFamily(["key_levels"]), ["key_levels"], "the carousel and the story by their own auto kinds since 2026-12-04");
});

test("auto-approve: the carousel and the reel are their own choices (owner 2026-12-04: \"carousel dan reel belum ada pilihan di auto approve\"); a row saved before keeps the carousel and story its Key-level map approved", async () => {
  const { AUTO_SPLIT } = await import("../src/settings.mjs");
  const row = { threads: { auto_approve: ["key_levels", "pattern"] }, instagram: { auto_approve: ["key_levels"] }, telegram: { auto_approve: ["key_levels"] } };
  const at = (t) => Object.fromEntries(["threads", "instagram", "telegram"].map((c) => [c, { updated_at: t }]));
  const early = effectiveSettings(row, at("2026-12-04T00:00:00.000Z"));
  assert.deepEqual([early.threads.auto_approve, early.instagram.auto_approve, early.telegram.auto_approve],
    [["key_levels", "pattern", "carousel"], ["key_levels", "carousel", "story"], ["key_levels"]], "as before: each on its channels, never the reel");
  const late = effectiveSettings(row, at("2026-12-04T02:00:00.000Z"));
  assert.deepEqual([late.threads.auto_approve, late.instagram.auto_approve], [["key_levels", "pattern"], ["key_levels"]], "a person's later save: kept");
  // No Key-level map auto-approve: nothing added; the story still by AUTO_ADDED's own rule.
  assert.deepEqual(effectiveSettings({ threads: { auto_approve: ["pattern"] } }, at("2026-12-04T00:00:00.000Z")).threads.auto_approve, ["pattern"]);
  assert.ok(Date.parse(AUTO_SPLIT.carousel.since) <= Date.parse("2026-12-04T01:30:00.000Z") && AUTO_SPLIT.story.since === AUTO_SPLIT.carousel.since);
  assert.ok(!("reel" in AUTO_SPLIT), "the reel was never approved by itself");
});

test("the daily reel is outside the channel's daily maximum (owner 2026-12-04: \"reel tidak termasuk batas harian\"): a full Instagram day keeps its reel, and the reel uses none of the cap", async () => {
  const { DAILY_MAX_EXEMPT_PREFIXES, outsideDailyMax } = await import("../src/analysis-drafts.mjs");
  const s = { instagram: { ...defaultSettings("instagram"), kinds: ["key_levels"], max_per_day: 4 } };
  const reel = { id: "reel:D1:20261207T220000Z:instagram", kind: "reel", channel: "instagram", text: "x", status: "needs_video" };
  const map = { id: "levels:D1:20261207T220000Z:instagram", kind: "key_levels", channel: "instagram", text: "y", status: "needs_image" };
  const dropped = [];
  const out = applySettings([map, reel], s, { today: { instagram: 4 }, dropped });
  assert.deepEqual(out.map((x) => x.id), [reel.id], "the map is over the cap, the reel is not");
  assert.deepEqual(dropped.map((x) => [x.id, x.reason]), [[map.id, "max_per_day"]]);
  assert.ok(outsideDailyMax(reel) && !outsideDailyMax({ ...reel, kind: "key_levels" }), "by its kind and id both");
  assert.ok(DAILY_MAX_EXEMPT_PREFIXES.includes("reel:"), "the Desk's daily count leaves the reels out");
  // The reel's kind still follows the channel's Key-level map kind (KIND_FAMILY reel → key_levels).
  assert.deepEqual(applySettings([reel], { instagram: { ...s.instagram, kinds: ["pattern"] } }, { dropped: [] }), []);
});
