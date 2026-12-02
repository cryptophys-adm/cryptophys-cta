// The CTA agent's Checks skill, for every channel (owner 2026-11-25: "setuju semua, mulai dari Checks"; "Agent jangan
// dedicated ke thread, harus untuk semua channel ... hanya fase 1 ini thread dulu"). Pure: for each recent draft of a
// channel, what the channel gets (on Threads: no hashtag line, no invisible character, the topic tag), the channel's
// linter and the humanizer's five checks, on the text as it goes out: humanized (humanize.py in full, owner 2026-11-25:
// "Everything, templates too"; src/agent/humanizer.mjs publishText at publish), then the channel's own form.
import { lintPost, textFor } from "./lint.mjs";
import { humanScore, humanize } from "./humanizer.mjs";
import { rulesOf } from "./rules.mjs";
import { hookScore, openingLine } from "./hook.mjs";

/**
 * The CTA agent's skills, under the CTA's own names (owner 2026-11-25: "gunakan nama cta lebih general"), and where each
 * stands (the studio's Overview). All are adapted from instagram-agent-skill (MIT, src/agent/LICENSE-instagram-agent-skill)
 * for every channel; `live: false` ones are adopted next (owner: "lengkapi semua ... tiru semuanya").
 */
export const AGENT_SKILLS = Object.freeze([
  { id: "cta-lint", name: "Lint", what: "The channel's own rules on every draft: its length, the first line, a concrete hook, hashtags or the topic tag and where they sit, links, one ask, the search terms", runs: "each draft", model: "none", live: true },
  { id: "cta-human", name: "Humanize", what: "Scores five checks; rewrites every post before it goes out (invisible characters, typography, the 154-term lexicon), checked by the guardian again; flags the shapes it cannot rewrite", runs: "each draft", model: "none", live: true },
  { id: "cta-audit", name: "Audit", what: "Which posts of the last full week worked, against the channel's own median", runs: "each WIB week (Monday to Sunday)", model: "Beam writes the week's summary (studio only), once a week", live: true },
  { id: "cta-plan", name: "Plan", what: "The week's mix and posting slots, from the audit; a person adds a slot", runs: "each WIB week", model: "none: the reasons are the audit's numbers", live: true },
  { id: "cta-reply", name: "Reply", what: "Sorts replies under our posts and answers them without approval, within the caps; the first 72 hours a dry run", runs: "every 15 min", model: "Beam answers questions; buy or sell questions get a fixed answer; every answer checked", live: true },
  { id: "cta-write", name: "Write", what: "Rewords a fresh template post's body from its own facts, behind rule 4's guards (the same numbers, no advice or forecast word, the humanizer, the guardian, the linter); the template when any fails. Off until an approver turns it on", runs: "every 5 min, each fresh draft once", model: "Beam", live: true },
  { id: "cta-hook", name: "Hook", what: "Scores a post's opening line on five properties and names the hook formula it follows (26 formulas)", runs: "each draft", model: "none", live: true },
  { id: "cta-carousel", name: "Carousel", what: "One carousel a day on Threads from the daily close's key-level map: the cover, where the price sits, the map's card, one chart a card, every level in one list, one ask; checked by the guardian card by card and approved like the map", runs: "each daily close (D1)", model: "none: the cards are the map's own facts in a fixed template", live: true },
  { id: "cta-repurpose", name: "Repurpose", what: "Last week's record as three standalone Threads posts: the week in chart patterns (Tuesday), how the system read gold (Wednesday), how to read a key-level map (Friday); shares and counts, no price; approved like the daily recap", runs: "Tuesday, Wednesday and Friday at 12:00 WIB", model: "none: fixed templates of the week's own facts", live: true },
  { id: "cta-profile", name: "Profile", what: "Scores each channel's profile (Threads, Telegram) on a 12-part rubric from the channel's own API and our posts, and lists the fixes in the order of the points lost; read only", runs: "each month, and on \"Score now\"", model: "none", live: true },
  { id: "cta-reel", name: "Reel", what: "The short video's beat sheet: each line held for its own reading time, the hook card from frame 1, every word inside the safe zone the platforms' buttons leave", runs: "each video", model: "none: the video's words are the post's own (cta-write when it is on)", live: true },
  { id: "cta-story", name: "Story", what: "An Instagram story a day from the daily close's map: the map's card, where the price sits, the daily zones, one ask, the close; five 9:16 frames inside the safe zone, each checked by the guardian; approved by Instagram's story rule", runs: "each daily close (D1)", model: "none: the map's own facts in a fixed template", live: true },
  { id: "cta-trends", name: "Trends", what: "The day's gold posts on Threads from its keyword search (Meta's order), each named by its hook formula and scored; read only. Off until Meta approves threads_keyword_search", runs: "each day", model: "none", live: true },
  { id: "cta-comment", name: "Comment", what: "A short checked comment under others' gold posts from the trends: the reply guards, no number or link, at most 10 a day, 2 an hour, 08:00 to 22:00 WIB, one per account a week. Off until Meta approves threads_keyword_search", runs: "every hour", model: "Beam, behind rule 4's guards", live: true },
  { id: "cta-dm", name: "Message", what: "Answers a person who wrote to us first, checked like a reply", runs: "on each message", model: "Beam, behind rule 4's guards", live: false }
]);

/** The Agent page's data for one channel from its latest drafts (newest first). */
export function agentChecks(drafts = [], { channel = "threads" } = {}) {
  const checks = (drafts || []).filter((d) => d?.channel === channel && typeof d.text === "string").map((d) => {
    const h = d.status === "published" ? { text: d.text, report: null } : humanize(d.text);
    const text = textFor(channel, h.text);
    return { id: d.id, kind: d.kind, status: d.status, created_at: d.created_at ?? null, text, humanized: h.text !== d.text, structures: h.report?.structures ?? [], lint: lintPost(channel, text), human: humanScore(text), hook: hookScore(openingLine(text)) };
  });
  const by = (v) => checks.filter((c) => c.lint.verdict === v).length;
  return { channel, topic_tag: rulesOf(channel)?.topic_tag ?? null, skills: AGENT_SKILLS, checks, summary: { checked: checks.length, ready: by("READY"), review: by("REVIEW"), fix: by("FIX"), human_pass: checks.filter((c) => c.human.verdict === "PASS").length } };
}
