// The CTA agent's cta-profile skill (owner 2026-11-25: "lengkapi semua tidak boleh ada sebagian, tiru semuanya"):
// adapted from instagram-agent-skill's ig-profile (SKILL.md and rubric.json; MIT License, Copyright (c) 2026 Jake
// Schincariol: src/agent/LICENSE-instagram-agent-skill). No model; it reads, it changes nothing on any account.
//
// ig-profile scores a profile out of 100 on a 12-part rubric and rewrites, fix-first, the parts that lose points; "a
// generous score helps nobody". Here, for each channel the CTA posts to, from what the channel's own API says about our
// profile (`profileOf`: Threads' /me, Telegram's getChat) and from our own posts and replies:
//   - each of the twelve items is scored where it can be measured (`auto`), left to a person where the API does not
//     show it (`person`: e.g. Threads has no pinned-post or link field), or not applicable on the channel (`n/a`:
//     highlights, the grid and stories are Instagram's);
//   - the score is the measured points over the measured items' points, out of 100, and says how many points it covers;
//   - the fixes come in the order of the points lost, each with what full marks look like (the rubric's words) and, where
//     the rubric asks for copy, the CTA's own options for it (fixed templates of the brand's words, never a model);
//     a person edits the profile.
// Runs once a month (PROFILE_EVERY_DAYS, at the daily run) and on "Score now" in the studio. Stored as a studio setting.
import { SEARCH_TERMS } from "./rules.mjs";

export const PROFILE_CHANNELS = Object.freeze(["threads", "telegram"]);
export const PROFILE_EVERY_DAYS = 30;
export const profileKey = (channel) => `agent_profile:${channel}`;

/** rubric.json's twelve items: their points, what full marks look like, how they usually fail. */
export const RUBRIC = Object.freeze([
  { id: "name_field", points: 12, full_marks: "The name field carries the name plus what the account does, in words people search. This field is indexed by search and most accounts waste it on a name alone.", common_fail: "Just a name, or a name with an emoji." },
  { id: "bio_first_line", points: 12, full_marks: "Line one names who this is for and what changes for them, in their words. Not a job title, not a list of adjectives, not emoji separated by bars.", common_fail: "'Entrepreneur | Coffee lover | Dog dad'." },
  { id: "bio_body", points: 8, full_marks: "The rest of the bio carries one piece of proof or one specific offer, and reads as sentences rather than a pipe-separated list.", common_fail: "Keyword soup, or blank space." },
  { id: "pinned_three", points: 10, full_marks: "Posts pinned to the top doing different jobs: the best proof, the clearest explanation of the offer, the best introduction. Not the highest-view posts by accident.", common_fail: "Nothing pinned, so the top is whatever was posted last." },
  { id: "link", points: 8, full_marks: "One destination that matches what the bio just promised. More than two is a menu, and a menu converts worse than a door.", common_fail: "A link tree with eleven options, or no link at all." },
  { id: "highlights", points: 8, full_marks: "Four to six highlights named for the questions a reader actually asks.", common_fail: "'Random', 'Life', 'Faves', or 14 highlights in no order." },
  { id: "grid_legibility", points: 8, full_marks: "The first nine covers are legible at thumbnail size and say what the account is about without a tap.", common_fail: "Nine covers with no text." },
  { id: "photo", points: 6, full_marks: "A picture that reads at about 40 pixels: the face, or for a brand its mark, filling the circle; background not competing.", common_fail: "No picture, or one that is unreadable at that size." },
  { id: "handle", points: 6, full_marks: "Readable, sayable out loud, and the same handle as the other platforms. No stacked underscores or numbers standing in for letters.", common_fail: "A handle nobody can spell after hearing it once." },
  { id: "category_contact", points: 6, full_marks: "A way to reach the account that works: a contact button, or a discussion group linked to the channel.", common_fail: "No way to reach anyone." },
  { id: "recent_activity", points: 10, full_marks: "Posted in the last seven days and replied to comments on the recent posts. An account that last posted in March reads as closed.", common_fail: "A five-week gap, or a wall of unanswered comments." },
  { id: "story_presence", points: 6, full_marks: "A story up right now, or at least most days.", common_fail: "No ring, ever." }
]);
const ITEM = Object.fromEntries(RUBRIC.map((r) => [r.id, r]));
/** What each channel cannot have: Instagram's surfaces (highlights, the grid, stories); Threads has no contact button or category. */
const NA = { threads: ["highlights", "grid_legibility", "story_presence", "category_contact"], telegram: ["highlights", "grid_legibility", "story_presence"] };
/** What the channel's API does not show, so a person checks it. */
const PERSON = { threads: ["pinned_three", "link"], telegram: [] };
/** The name field's limit, where the platform documents one (Instagram's 30; Threads uses the same account name). */
const NAME_MAX = 30;

const searchHits = (text) => SEARCH_TERMS.filter((t) => new RegExp(`\\b${t}\\b`, "i").test(String(text ?? "")));
const EMOJI = /\p{Extended_Pictographic}/u;
const LINK = /https?:\/\/\S+|\b(?:[a-z0-9-]+\.)+(?:com|co|io|net|org|ai|app|work|me)\b\S*/gi;
const pipes = (t) => (String(t ?? "").match(/[|•·]/g) ?? []).length;
const wordCount = (t) => (String(t ?? "").match(/[A-Za-z0-9$%'’-]+/g) ?? []).length;

/**
 * Our profile as the channel's API returns it, in one shape: { channel, name, handle, bio, photo, pinned, link_ok,
 * contact, verified }. `get(url)` returns the parsed JSON (the caller's fetch with the account's token).
 */
export async function profileOf(channel, account, get) {
  if (channel === "threads") {
    const b = await get(`https://graph.threads.net/v1.0/me?${new URLSearchParams({ fields: "id,username,name,threads_profile_picture_url,threads_biography,is_verified", access_token: account.access_token })}`);
    return { channel, name: b?.name ?? null, handle: b?.username ?? null, bio: b?.threads_biography ?? null, photo: Boolean(b?.threads_profile_picture_url), pinned: null, contact: null, verified: b?.is_verified === true };
  }
  if (channel === "telegram") {
    const r = await get(`https://api.telegram.org/bot${account.bot_token}/getChat?${new URLSearchParams({ chat_id: account.chat_id })}`);
    const c = r?.result ?? {};
    return { channel, name: c.title ?? null, handle: c.username ?? (c.active_usernames ?? [])[0] ?? null, bio: c.description ?? null, photo: Boolean(c.photo), pinned: c.pinned_message ? { text: String(c.pinned_message.text ?? c.pinned_message.caption ?? "").slice(0, 280) } : false, contact: Boolean(c.linked_chat_id), verified: false };
  }
  throw new Error(`no profile reader for ${channel}`);
}

/**
 * The rubric on one profile. `activity`: { last_post_at, replied_at } (our latest published post on the channel and our
 * latest sent reply there); `handles`: our handle on each channel, to compare. Returns { channel, scored_at, score,
 * covered, items: [{ id, points, mode, earned, why }], fixes: [{ id, lost, full_marks, options }] }.
 */
export function scoreProfile(profile, { activity = {}, handles = {}, now = Date.now(), site = "cta.cryptophys.work", brand = "Cryptophys" } = {}) {
  const ch = profile.channel;
  const items = RUBRIC.map((r) => {
    if ((NA[ch] ?? []).includes(r.id)) return { id: r.id, points: r.points, mode: "n/a", earned: null, why: "Not on this channel." };
    if ((PERSON[ch] ?? []).includes(r.id)) return { id: r.id, points: r.points, mode: "person", earned: null, why: "The channel's API does not show it: a person checks it." };
    return { id: r.id, points: r.points, mode: "auto", ...measure(r.id, r.points, profile, { activity, handles, now, site }) };
  });
  const auto = items.filter((x) => x.mode === "auto");
  const possible = auto.reduce((s, x) => s + x.points, 0), earned = auto.reduce((s, x) => s + x.earned, 0);
  const fixes = auto.filter((x) => x.earned < x.points).sort((a, b) => (b.points - b.earned) - (a.points - a.earned) || b.points - a.points)
    .map((x) => ({ id: x.id, lost: x.points - x.earned, full_marks: ITEM[x.id].full_marks, options: optionsFor(x.id, profile, { site, brand }) }));
  return { channel: ch, scored_at: new Date(now).toISOString(), score: possible ? Math.round((earned / possible) * 100) : null, covered: possible, earned, items, fixes, profile };
}

function measure(id, points, p, { activity, handles, now, site }) {
  const bio = String(p.bio ?? "").trim();
  const [first = "", ...rest] = bio.split(/\n+/);
  const part = (share, why) => ({ earned: Math.round(points * share), why });
  switch (id) {
    case "name_field": {
      const name = String(p.name ?? "").trim();
      if (!name) return part(0, "No name.");
      const hits = searchHits(name);
      if (hits.length && name.length <= NAME_MAX && !EMOJI.test(name)) return part(1, `"${name}" carries ${hits.join(" and ")}, words people search.`);
      if (hits.length) return part(0.6, `"${name}" carries ${hits.join(" and ")}, but ${name.length > NAME_MAX ? `is over ${NAME_MAX} characters` : "has an emoji"}.`);
      return part(0.25, `"${name}" is a name alone: no word people search (${SEARCH_TERMS.join(", ")}).`);
    }
    case "bio_first_line": {
      if (!first) return part(0, "No bio.");
      if (pipes(first) >= 2 || (EMOJI.test(first.slice(0, 2)))) return part(0.25, "Line one is a list or opens with an emoji, not who this is for.");
      const hits = searchHits(first);
      if (wordCount(first) >= 5 && hits.length) return part(1, `Line one is a sentence naming ${hits.join(" and ")}.`);
      return part(0.5, wordCount(first) < 5 ? "Line one is too short to say who this is for." : `Line one names no search word (${SEARCH_TERMS.join(", ")}).`);
    }
    case "bio_body": {
      const body = rest.join(" ").trim();
      if (!body) return part(0, "Nothing after line one: no proof and no offer.");
      if (pipes(body) >= 2 || (body.match(/#\w+/g) ?? []).length >= 4) return part(0.35, "The rest is keyword soup, not sentences.");
      return part(1, "The rest reads as sentences.");
    }
    case "pinned_three": {
      if (p.pinned === false) return part(0, "Nothing pinned, so the top is whatever was posted last.");
      if (p.pinned && searchHits(p.pinned.text).length) return part(1, "A post is pinned, and it says what the channel is about.");
      return part(0.6, "A post is pinned, but it does not say what the channel is about.");
    }
    case "link": {
      const links = [...new Set(bio.match(LINK) ?? [])];
      if (!links.length) return part(0, "No link in the description.");
      const ours = links.some((l) => l.toLowerCase().includes(site));
      if (links.length === 1 && ours) return part(1, `One link, to ${site}.`);
      if (ours) return part(0.6, `${links.length} links: a menu, not a door.`);
      return part(0.4, `No link to ${site}.`);
    }
    case "photo": return p.photo ? part(1, "A picture is set (a person checks it reads at 40 pixels).") : part(0, "No picture.");
    case "handle": {
      const h = String(p.handle ?? "");
      if (!h) return part(0, "No handle.");
      const others = Object.entries(handles).filter(([c, v]) => c !== p.channel && v).map(([c, v]) => [c, String(v).replace(/^@/, "")]);
      const odd = /__|\d{2,}|[0-9](?=[a-z])/i.test(h);
      const differ = others.filter(([, v]) => v.toLowerCase() !== h.toLowerCase());
      if (odd) return part(0.5, `@${h} has stacked underscores or numbers: hard to say out loud.`);
      if (differ.length) return part(0.5, `@${h} differs from ${differ.map(([c, v]) => `@${v} on ${c}`).join(", ")}.`);
      return part(1, others.length ? `@${h}, the same on ${others.map(([c]) => c).join(", ")}.` : `@${h} reads cleanly.`);
    }
    case "category_contact": return p.contact ? part(1, "A discussion group is linked: readers can talk to us.") : part(0, "No discussion group linked to the channel.");
    case "recent_activity": {
      const day = 86_400_000, post = Date.parse(activity.last_post_at ?? ""), reply = Date.parse(activity.replied_at ?? "");
      const posted = Number.isFinite(post) && now - post <= 7 * day, replied = Number.isFinite(reply) && now - reply <= 7 * day;
      if (posted && replied) return part(1, "Posted and replied in the last seven days.");
      if (posted) return part(0.7, "Posted in the last seven days; no reply sent in them.");
      return part(replied ? 0.3 : 0, Number.isFinite(post) ? `The last post was ${Math.floor((now - post) / day)} days ago.` : "No post yet.");
    }
    default: return part(0, "Not measured.");
  }
}

/** The CTA's own copy options for an item the rubric asks copy for (ig-profile gives three for the name field). */
function optionsFor(id, p, { site, brand }) {
  const name = String(p.name ?? brand).split(/[|·]/)[0].trim() || brand;
  // Whole options only: one longer than the field is left out, never cut mid-word; with a long name, the brand's.
  if (id === "name_field") {
    const fit = (n) => [`${n} | XAUUSD gold`, `${n} · Gold (XAUUSD) analysis`, `${n} | Gold key levels`, `${n} · XAUUSD education`, `${n} | Gold`].filter((o) => o.length <= NAME_MAX);
    const own = fit(name);
    return (own.length >= 3 ? own : [...own, ...fit(brand).filter((o) => !own.includes(o))]).slice(0, 3);
  }
  if (id === "bio_first_line") return ["Gold (XAUUSD) key levels and chart patterns, explained as they form.", "XAUUSD analysis for people learning to read gold's chart."];
  if (id === "bio_body") return ["Every post is education, not advice: the levels, the patterns and what the system read."];
  if (id === "link") return [`One link: ${site}`];
  if (id === "pinned_three") return ["Pin one post that says what the channel is: education on gold's key levels and patterns, not signals."];
  return [];
}

/** Whether a stored score is due again (none, or older than PROFILE_EVERY_DAYS). */
export const profileDue = (stored, now = Date.now()) => !stored?.scored_at || now - Date.parse(stored.scored_at) >= PROFILE_EVERY_DAYS * 86_400_000;
