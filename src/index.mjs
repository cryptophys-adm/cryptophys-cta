// cryptophys-cta: the content engine and CTA app at cta.cryptophys.work (owner 2026-11-14: "Buatkan aplikasi
// cta.cryptophys.work sesuai standar profesional expert digital marketing & content creator yang terhubung kernel,
// sebagai services/engine terpisah dari xauusd-ai-trading-assistant"; 2026-11-15: "pindah content queue ke cta,
// nexus hanya khusus war room").
//
// Two faces on one host:
//   - the public CTA page ("/", "/api/public/*"): the brand's profile, links to its channels, the disclaimer and
//     the archive of what was published. No draft, no queue, no account data;
//   - the studio ("/studio", "/api/studio/*"): the content queue, a person's approval or rejection, a dry run,
//     the channels' status. Behind Cloudflare Access, and this Worker verifies the Access JWT itself (fail
//     closed): without a valid JWT the studio answers 403.
// The engine: drafts from the xauusd AI Worker's PublicProjection only (the daily recap of the last 24 hours,
// PUBLIC_DELAY_HOURS 0; real-time analysis with key levels and patterns, never a plan or account), in fixed
// English templates, each checked by the guardian; each draft waits for its approval (a person's, or a channel's
// auto-approve rule, AGENTS.md rule 2); publishing only while CONTENT_PUBLISH is "on".
// Kernel: the OrganismDna and CtaHealth entrypoints serve the platform's census and drift checks.
import { DurableObject, WorkerEntrypoint } from "cloudflare:workers";
import puppeteer from "@cloudflare/puppeteer";
import { expireStale, expireDraft, addDrafts, listDrafts, getDraft, draftEvents, decideDraft, recordPublish, requeueFailed, deskCounts, channelStatusCounts, storedToken, storeToken, draftIdsWithPrefix, kindCountsSince, publishedPosts, draftsNeedingImage, attachImage, attachSlides, framesPublished, mediaOf, noteDraft, publishedSince, saveMetrics, storedSettings, saveChannelSettings, channelCountsSince, searchDrafts, editDraft, duplicateDraft, calendarMonth, listMedia, nextApproved, approvedCounts, claimSlot, slotOutcome, recentSlots, addLink, getLink, countClick, listLinks, listHashtagSets, saveHashtagSet, studioSetting, saveStudioSetting, kindMixSince, addAbTest, listAbTests, measuredPosts, copiedSince, putOAuthState, takeOAuthState, saveConnection, connectionsOf, removeConnection, saveCreds, credsOf, credsStatus, recordModelCall, modelOutcome, modelOutcomes, modelSpendSince, recentModelCalls, replySeen, answeredInThread, repliesSentSince, recordReply, recentReplies, forgetReplies, commentedPost, commentsSentSince, authorCommentedSince, recordComment, recentComments, autoCandidates, writeCandidates, recordWrite, recentWrites, claimPublish, draftsWithPrefixSince, putReelCheck, endReelCheck, publishedHarmonics, harmonicOutcomes, harmonicOutcomeIds, saveHarmonicOutcomes } from "./desk.mjs";
import { editCheck } from "./compose.mjs";
import { handle, desk, publishOn, draftDay, draftAnalysis, refreshTokens, renderImages, collectInsights, runSchedule, agentWeekly, agentReplies, agentProfiles, agentTrends, agentComments, forgetOldReplies, ANALYSIS_CRON, PATTERN_CRON, analysisRunDue, fastPassOn, draftHarmonics, recordHarmonicOutcomes, reelCheckQueued } from "./app.mjs";
import { SCHEDULE_CRON } from "./scheduler.mjs";
import ORGANISM from "../organism.json" with { type: "json" };
import { versionOf, organismDna } from "./version.mjs";

/** The queue: one Durable Object (SQLite storage), named "desk". */
export class ContentDesk extends DurableObject {
  get sql() { return this.ctx.storage.sql; }
  async add(drafts, now, actor) { return addDrafts(this.sql, drafts, { now, ...(actor ? { actor } : {}) }); }
  async list(input) { return listDrafts(this.sql, input ?? {}); }
  async get(id) { const d = getDraft(this.sql, id); return d ? { ...d, events: draftEvents(this.sql, id) } : null; }
  async decide(input, now) { return decideDraft(this.sql, input, { now }); }
  async published(input, now) { return recordPublish(this.sql, input, { now }); }
  async expire(input, now) { return expireDraft(this.sql, input, { now: now ?? Date.now() }); }
  async putReelCheck(input, now) { return putReelCheck(this.sql, input, { now: now ?? Date.now() }); }
  async endReelCheck(input, now) { return endReelCheck(this.sql, input, { now: now ?? Date.now() }); }
  async claimPublish(input, now) { return claimPublish(this.sql, input, { now }); }
  async requeue(input, now) { return requeueFailed(this.sql, input, { now }); }
  async counts() { return deskCounts(this.sql); }
  async channelCountsByStatus() { return channelStatusCounts(this.sql); }
  async token(channel) { return storedToken(this.sql, channel); }
  async saveToken(channel, token, now) { storeToken(this.sql, channel, token, { now }); return true; }
  async idsWithPrefix(prefix) { return draftIdsWithPrefix(this.sql, prefix); }
  async draftsSince(prefix, sinceIso) { return draftsWithPrefixSince(this.sql, prefix, sinceIso); }
  async publishedHarmonics(sinceIso) { return publishedHarmonics(this.sql, sinceIso); }
  async harmonicOutcomes(input) { return harmonicOutcomes(this.sql, input ?? {}); }
  async harmonicOutcomeIds(ids) { return harmonicOutcomeIds(this.sql, ids); }
  async saveHarmonicOutcomes(list, now) { return saveHarmonicOutcomes(this.sql, list, { now: now ?? Date.now() }); }
  async kindCounts(kind, sinceIso, excludePrefix = null) { return kindCountsSince(this.sql, kind, sinceIso, excludePrefix); }
  async archive(limit) { return publishedPosts(this.sql, { limit }); }
  async needingImage(limit, retry) { return draftsNeedingImage(this.sql, { limit, retry }); }
  async attachImage(input, now) { return attachImage(this.sql, input, { now }); }
  async attachSlides(input, now) { return attachSlides(this.sql, input, { now }); }
  async commentedPost(id) { return commentedPost(this.sql, id); }
  async commentsSentSince(since) { return commentsSentSince(this.sql, since); }
  async authorCommentedSince(author, since) { return authorCommentedSince(this.sql, author, since); }
  async recordComment(row) { return recordComment(this.sql, row); }
  async recentComments(n) { return recentComments(this.sql, { limit: n }); }
  async framesPublished(input, now) { return framesPublished(this.sql, input, { now }); }
  async media(id) { return mediaOf(this.sql, id); }
  async note(input, now) { return noteDraft(this.sql, input, { now }); }
  async publishedSince(sinceIso, limit) { return publishedSince(this.sql, sinceIso, { limit }); }
  async saveMetrics(input, now) { return saveMetrics(this.sql, input, { now }); }
  async settings() { return storedSettings(this.sql); }
  async saveSettings(input, now) { return saveChannelSettings(this.sql, input, { now }); }
  async channelCounts(sinceIso) { return channelCountsSince(this.sql, sinceIso); }
  async library(input) { return searchDrafts(this.sql, input ?? {}); }
  async edit(input, now) { return editDraft(this.sql, { ...input, check: (d) => editCheck(d, input.checkOptions ?? {}) }, { now }); }
  async duplicate(input, now) { return duplicateDraft(this.sql, { ...input, check: (d) => editCheck(d, input.checkOptions ?? {}) }, { now }); }
  async calendar(month) { return calendarMonth(this.sql, month); }
  async mediaList(input) { return listMedia(this.sql, input ?? {}); }
  async nextApproved(channel, now) { return nextApproved(this.sql, channel, { now: now ?? Date.now() }); }
  async expireStale(now) { return expireStale(this.sql, { now: now ?? Date.now() }); }
  async approvedCounts() { return approvedCounts(this.sql); }
  async claimSlot(input, now) { return claimSlot(this.sql, input, { now }); }
  async slotOutcome(input) { slotOutcome(this.sql, input); return true; }
  async recentSlots(limit) { return recentSlots(this.sql, { limit }); }
  async addLink(input, now) { return addLink(this.sql, input, { now }); }
  async link(slug) { return getLink(this.sql, slug); }
  async click(input, now) { countClick(this.sql, input, { now }); return true; }
  async links() { return listLinks(this.sql); }
  async hashtagSets() { return listHashtagSets(this.sql); }
  async saveHashtagSet(input, now) { return saveHashtagSet(this.sql, input, { now }); }
  async studioSetting(key) { return studioSetting(this.sql, key); }
  async saveStudioSetting(input, now) { return saveStudioSetting(this.sql, input, { now }); }
  async recordModelCall(input, now) { return recordModelCall(this.sql, input, { now }); }
  async modelOutcome(id, input) { return modelOutcome(this.sql, id, input ?? {}); }
  async modelOutcomes(input) { return modelOutcomes(this.sql, input ?? {}); }
  async modelSpendSince(since, provider) { return modelSpendSince(this.sql, since, provider ?? null); }
  async recentModelCalls(n) { return recentModelCalls(this.sql, { limit: n }); }
  async replySeen(id) { return replySeen(this.sql, id); }
  async answeredInThread(postId, author) { return answeredInThread(this.sql, postId, author); }
  async repliesSentSince(since) { return repliesSentSince(this.sql, since); }
  async recordReply(r) { return recordReply(this.sql, r); }
  async recentReplies(n) { return recentReplies(this.sql, { limit: n }); }
  async forgetReplies(before) { return forgetReplies(this.sql, before); }
  async autoCandidates(input) { return autoCandidates(this.sql, input); }
  async writeCandidates(input) { return writeCandidates(this.sql, input); }
  async recordWrite(input, now) { return recordWrite(this.sql, input, { now }); }
  async recentWrites(n) { return recentWrites(this.sql, { limit: n }); }
  async kindMix(from, to) { return kindMixSince(this.sql, from, to); }
  async addAbTest(input, now) { addAbTest(this.sql, input, { now }); return true; }
  async abTests() { return listAbTests(this.sql); }
  async measuredPosts() { return measuredPosts(this.sql); }
  async copiedSince(sinceIso) { return copiedSince(this.sql, sinceIso); }
  async putOAuthState(input, now) { return putOAuthState(this.sql, input, { now }); }
  async takeOAuthState(input, now) { return takeOAuthState(this.sql, input, { now }); }
  async saveConnection(input, now) { return saveConnection(this.sql, input, { now }); }
  async connections() { return connectionsOf(this.sql); }
  async removeConnection(input, now) { return removeConnection(this.sql, input, { now }); }
  async saveCreds(input, now) { return saveCreds(this.sql, input, { now }); }
  async creds(input) { return credsOf(this.sql, input); }
  async credsStatus() { return credsStatus(this.sql); }
}
/** The platform's census: this organ's DNA (agents, AI tasks) and its deployed commit, read through the Forge (EXT_ORGANISM_CTA). */
export class OrganismDna extends WorkerEntrypoint {
  async dna() { return organismDna(ORGANISM, this.env); }
}
/** The platform's drift check (EXT_CRYPTOPHYS_CTA): health and the running version (`version.tag`, the commit's first 12). */
export class CtaHealth extends WorkerEntrypoint {
  async health() {
    const version = versionOf(this.env);
    try { return { ok: true, service: "cryptophys-cta", publish: publishOn(this.env) ? "on" : "off", counts: await desk(this.env).counts(), version }; }
    catch (e) { return { ok: false, service: "cryptophys-cta", error: String(e?.message ?? e).slice(0, 200), version }; }
  }
}

/** Browser Run (BROWSER): one browser per render run, for the Instagram cards (src/render.mjs). */
const launcher = (env) => (env.BROWSER ? () => puppeteer.launch(env.BROWSER) : null);

export default {
  fetch(request, env) { return handle(request, env, { launch: launcher(env) }); },
  async scheduled(event, env) {
    const fail = (e) => ({ status: "error", message: String(e?.message ?? e).slice(0, 200) });
    // Every 5 minutes: the channels' posting slots (nothing while publishing is off; no Desk call then).
    if (event?.cron === SCHEDULE_CRON) {
      const r = await runSchedule(env, { now: event.scheduledTime || Date.now() }).catch(fail);
      if (r?.slots?.length || r?.auto?.length || r?.status === "error" || r?.written) console.log("cta_schedule", JSON.stringify(r));
      const at = event.scheduledTime || Date.now();
      // The CTA agent's Replies, every 15 minutes (src/agent/replies.mjs).
      if (new Date(at).getUTCMinutes() % 15 === 0) {
        const replies = await agentReplies(env, { now: at }).catch(fail);
        if (replies?.status !== "off") console.log("cta_agent_replies", JSON.stringify(replies));
      }
      // cta-comment (src/agent/comment.mjs), every hour at minute 30: off until Meta approves threads_keyword_search.
      if (new Date(at).getUTCMinutes() === 30) {
        const comments = await agentComments(env, { now: at }).catch(fail);
        if (comments?.status !== "off") console.log("cta_agent_comments", JSON.stringify(comments));
      }
      // The studio's Instagram reel check, when an approver queued it (owner 2026-12-04): here, where it has the minutes.
      const rc = await reelCheckQueued(env, { launch: launcher(env), now: at }).catch(fail);
      if (rc) console.log("cta_reel_check", JSON.stringify({ ok: rc.ok ?? false, status: rc.status ?? null, reason: rc.reason ?? null, voice: rc.voice ?? null, voice_reason: rc.voice_reason ?? null, bytes: rc.bytes ?? null }));
      return;
    }
    // Patterns of every chart, every 5 minutes at minute 3, 8, … while gold trades, while PATTERN_FAST_PASS is "on" (owner
    // 2026-11-27: "pattern confirmed 15m dicek tiap 15m dan langsung dipost ketika muncul confirmed"; "5m itu mungkin harga
    // sudah bergerak ke target proyeksi": one minute after xauusd writes them): a new confirmed or invalidated one is
    // drafted, its card made when it takes one, and, under the auto-approve rule, published in this run.
    if (event?.cron === PATTERN_CRON) {
      const at = event.scheduledTime || Date.now();
      await harmonicRun(env, at, fail); // the harmonic pattern alerts (owner 2026-12-03), whatever the switch
      if (!fastPassOn(env) || !analysisRunDue(at)) return;
      const live = await draftAnalysis(env, { now: at, fast: true }).catch(fail);
      if (live?.added?.length || live?.dropped?.length || live?.status === "error") console.log("cta_pattern_drafts", JSON.stringify(live));
      if (live?.added?.length) { await cards(env, fail); await publishNow(env, fail); }
      return;
    }
    if (event?.cron === ANALYSIS_CRON) {
      if (!analysisRunDue(event.scheduledTime || Date.now())) return;
      const drafted = await draftAnalysis(env, { now: event.scheduledTime || Date.now() }).catch(fail);
      // Every run is logged (orchestrator review, 2026-11-25): what it read per chart, what it added, what it left out and why.
      console.log("cta_analysis_drafts", JSON.stringify(drafted));
      await cards(env, fail);
      await publishNow(env, fail);
      return;
    }
    console.log("cta_recap_drafts", JSON.stringify(await draftDay(env).catch(fail)));
    await cards(env, fail);
    await publishNow(env, fail);
    const tokens = await refreshTokens(env).catch(fail);
    if (tokens?.status !== "publishing_off") console.log("cta_tokens", JSON.stringify(tokens));
    // Once a day: the metrics of the last two weeks' posts (only while publishing is on: before, there are none).
    if (publishOn(env)) console.log("cta_insights", JSON.stringify(await collectInsights(env).catch(fail)));
    // The CTA agent's weekly Audit summary (src/agent/weekly.mjs): once a WIB week, with the model's key only.
    const weekly = await agentWeekly(env).catch(fail);
    await forgetOldReplies(env).catch(fail);
    if (weekly?.status !== "no_key" && weekly?.status !== "done_already") console.log("cta_agent_weekly", JSON.stringify(weekly));
    // cta-profile (src/agent/profile.mjs): the channels' profiles scored on the 12-part rubric, once every 30 days. Read only.
    // cta-trends (src/agent/trends.mjs): the day's gold posts on Threads, from its keyword search (off until approved).
    const trends = await agentTrends(env).catch(fail);
    if (trends?.status !== "off") console.log("cta_agent_trends", JSON.stringify(trends));
    const profiles = await agentProfiles(env).catch(fail);
    if (profiles?.status !== "nothing" || Object.values(profiles?.channels ?? {}).some((c) => c.status === "error")) console.log("cta_agent_profiles", JSON.stringify(profiles));
  }
};

/** The cards of the drafts waiting for one, right after drafting (the chart is read close to the analysis). */
/**
 * Right after a run's drafts have their cards (owner 2026-11-25: "Jendela 0 menit + opsi 3"): cta-write, auto-approve
 * and publishing at once, the scheduler's own steps (runSchedule), instead of waiting for its next 5-minute tick.
 */
/**
 * The harmonic pattern alerts (owner 2026-12-03: "tidak terbatas waktu"), every 5 minutes whenever gold trades,
 * independent of PATTERN_FAST_PASS: no read while no channel takes the kind; the cards, then auto-approve and publishing.
 */
async function harmonicRun(env, at, fail) {
  if (!analysisRunDue(at)) return;
  let answer;
  const h = await draftHarmonics(env, { now: at, onAnswer: (res) => { answer = res; } }).catch(fail);
  if (h?.added?.length || h?.dropped?.length || ["error", "unreadable", "no_method"].includes(h?.status)) console.log("cta_harmonic_drafts", JSON.stringify(h));
  // Every harmonic draft waits for its card (owner 2026-12-03: "contentnya harus disertai gambar tidak hanya text").
  if (h?.added?.length) { await cards(env, fail); await publishNow(env, fail); }
  // The outcome log (owner 2026-12-04), on the same answer when the drafting pass read one; off by default.
  const o = await recordHarmonicOutcomes(env, { now: at, answer }).catch(fail);
  if (o?.changed?.length || ["error", "unreadable", "no_method"].includes(o?.status)) console.log("cta_harmonic_outcomes", JSON.stringify(o));
}

async function publishNow(env, fail) {
  const r = await runSchedule(env, { now: Date.now() }).catch(fail);
  if (r?.slots?.length || r?.auto?.length || r?.status === "error" || r?.written) console.log("cta_schedule", JSON.stringify(r));
}

async function cards(env, fail) {
  const r = await renderImages(env, { launch: launcher(env) }).catch(fail);
  if (r?.waiting || r?.status === "error") console.log("cta_cards", JSON.stringify(r));
}
