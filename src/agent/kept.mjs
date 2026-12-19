// The kept-rate readout (owner 2026-12-19, OpenRouter's measurement before `write` goes live): from the model call log's
// counts (src/desk.mjs modelOutcomes), per task and channel, how many calls there were, how many answers the guards
// kept, why the others failed, and what they cost. Pure, counts only: no prompt, no answer, no post text.
import { taskOf, channelOf } from "./openrouter.mjs";

const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const usd = (v) => Math.round(v * 1e6) / 1e6;

/**
 * Pure: the grouped rows ({ purpose, provider, mode, status, outcome, reason, calls, tokens_in, tokens_out, cost_usd })
 * as one line per task, channel, provider and mode: `calls`; `answered` (the model gave a whole answer); `kept` and
 * `failed` (the caller's guards on that answer); `unjudged` (an answer no caller reported on); `kept_pct` of all calls
 * and `kept_pct_of_answered`; `usd`; and the `top` reasons a call was not kept. A guard failure lists each guard's name
 * (a call can fail several); a call with no whole answer counts under "model:<status>".
 */
export function keptRate(rows, { top = 5 } = {}) {
  const groups = new Map();
  const blank = (k) => ({ ...k, calls: 0, answered: 0, kept: 0, failed: 0, unjudged: 0, usd: 0, tokens_in: 0, tokens_out: 0, _why: new Map() });
  const all = blank({ task: "all", channel: "all", provider: "all", mode: "all" });
  for (const r of Array.isArray(rows) ? rows : []) {
    const k = { task: taskOf(r.purpose) || "unknown", channel: channelOf(r.purpose) || "", provider: String(r.provider ?? "beam"), mode: r.mode === "record" ? "record" : "live" };
    const id = `${k.task}|${k.channel}|${k.provider}|${k.mode}`;
    if (!groups.has(id)) groups.set(id, blank(k));
    const n = Math.max(0, Number(r.calls) || 0);
    for (const g of [groups.get(id), all]) {
      g.calls += n; g.usd += Number(r.cost_usd) || 0; g.tokens_in += Number(r.tokens_in) || 0; g.tokens_out += Number(r.tokens_out) || 0;
      const why = (name) => g._why.set(name, (g._why.get(name) ?? 0) + n);
      if (r.status !== "ok") { why(`model:${String(r.status ?? "unknown")}`); continue; }
      g.answered += n;
      if (r.outcome === "kept") g.kept += n;
      else if (r.outcome === "failed") { g.failed += n; for (const name of new Set(String(r.reason ?? "unknown").split(",").map((x) => x.trim()).filter(Boolean))) why(name); }
      else g.unjudged += n;
    }
  }
  const shape = ({ _why, ...g }) => ({ ...g, usd: usd(g.usd), kept_pct: pct(g.kept, g.calls), kept_pct_of_answered: pct(g.kept, g.answered),
    reasons: [..._why.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, Math.max(1, top)).map(([reason, calls]) => ({ reason, calls })) });
  const lines = [...groups.values()].sort((a, b) => b.calls - a.calls || (`${a.task}|${a.channel}` < `${b.task}|${b.channel}` ? -1 : 1)).map(shape);
  return { rows: lines, total: shape(all) };
}
