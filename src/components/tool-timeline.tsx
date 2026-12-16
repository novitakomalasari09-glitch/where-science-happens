"use client";

import type { ToolActivity, ToolCallTimelineComponent } from "@openuidev/react-ui";

import { AlertIcon, CheckIcon, DatabaseIcon, GlobeIcon } from "@/components/ui/icons";
import { flagEmoji } from "@/lib/geo/flag";
import { useI18n, type I18n } from "@/lib/i18n/context";

type ResearchInput = {
  search_terms?: unknown;
  country?: unknown;
  countries?: unknown;
  from_year?: unknown;
  to_year?: unknown;
  open_access_only?: unknown;
};

type ResearchResult = { total_papers?: unknown; country_papers?: unknown; error?: unknown; from_year?: unknown; to_year?: unknown };

const RESEARCH_TOOLS = new Set(["research_by_country", "research_trend", "research_country_detail", "research_compare"]);
/** Tools whose args name one country (shown as flag + name) or several. */
const ONE_COUNTRY_TOOLS = new Set(["research_trend", "research_country_detail"]);

/** The model's tool result JSON, or null. */
function parseResult(activity: ToolActivity): ResearchResult | null {
  if (activity.status !== "complete") return null;
  try {
    const parsed: unknown = JSON.parse(activity.result);
    return parsed && typeof parsed === "object" ? (parsed as ResearchResult) : null;
  } catch {
    return null;
  }
}

/**
 * "“climate change” · 🇮🇩 Indonesia · 2011–2026 · open access" from the tool arguments (they stream in,
 * so all optional). Trend years fall back to the resolved range in the result once it arrives.
 */
function describeArgs(activity: ToolActivity, result: ResearchResult | null, i18n: I18n): string {
  const input = activity.input;
  if (!input || typeof input !== "object") return "";
  const { search_terms, country, countries, from_year, to_year, open_access_only } = input as ResearchInput;
  const isTrend = ONE_COUNTRY_TOOLS.has(activity.toolName);
  const parts: string[] = [];
  if (typeof search_terms === "string" && search_terms.trim()) parts.push(`“${search_terms.trim()}”`);
  if (isTrend) {
    if (typeof country === "string" && /^[A-Za-z]{2}$/.test(country)) {
      parts.push(`${flagEmoji(country)} ${i18n.country(country)}`);
    } else if (activity.status === "complete") {
      parts.push(i18n.t.timeline.worldwide);
    }
  }
  if (activity.toolName === "research_compare" && Array.isArray(countries)) {
    const codes = countries.filter((c): c is string => typeof c === "string" && /^[A-Za-z]{2}$/.test(c));
    if (codes.length) parts.push(codes.map((c) => flagEmoji(c) + " " + i18n.country(c.toUpperCase())).join(" · "));
  }
  const from = typeof from_year === "number" ? from_year : typeof result?.from_year === "number" ? result.from_year : null;
  const to = typeof to_year === "number" ? to_year : typeof result?.to_year === "number" ? result.to_year : null;
  if (from !== null || to !== null) {
    const a = from ?? "…";
    const b = to ?? "…";
    parts.push(a === b ? String(a) : `${a}–${b}`);
  }
  if (open_access_only === true) parts.push(i18n.t.timeline.openAccess);
  return parts.join(" · ");
}

type RowState = "running" | "done" | "failed";

function rowFor(activity: ToolActivity, i18n: I18n): { state: RowState; label: string; detail: string } {
  const { t } = i18n;
  if (activity.toolName === "latest_news") {
    const input = activity.input as { search_terms?: unknown } | undefined;
    const topic = input && typeof input.search_terms === "string" ? "“" + input.search_terms.trim() + "”" : "";
    const res = parseResult(activity) as (ResearchResult & { news_count?: unknown; video_count?: unknown }) | null;
    const counts =
      res && (res as { pending?: unknown }).pending !== true && typeof res.news_count === "number"
        ? [t.news.newsCount(res.news_count), typeof res.video_count === "number" && res.video_count > 0 ? t.news.videoCount(res.video_count) : ""]
            .filter(Boolean)
            .join(" · ")
        : "";
    const country = input && typeof (input as { country?: unknown }).country === "string" ? String((input as { country?: unknown }).country).toUpperCase() : "";
    const via = res && Array.isArray((res as { sources?: unknown }).sources) ? ((res as { sources?: unknown[] }).sources ?? []).join(", ") : "";
    const detail = [topic, country ? i18n.country(country) : "", counts, via].filter(Boolean).join(" · ");
    if (activity.status === "streaming" || activity.status === "executing") return { state: "running", label: t.news.tlFetching, detail };
    if (activity.status === "error" || (res && typeof res.error === "string" && res.error)) return { state: "failed", label: t.news.tlUnavailable, detail: topic };
    if (res && (res as { pending?: unknown }).pending !== true && res.news_count === 0 && res.video_count === 0)
      return { state: "done", label: t.news.tlUnavailable, detail: topic };
    return { state: "done", label: t.news.tlDone, detail };
  }
  if (activity.toolName === "discussion_pulse") {
    const input = activity.input as { search_terms?: unknown } | undefined;
    const topic = input && typeof input.search_terms === "string" ? "“" + input.search_terms.trim() + "”" : "";
    const res = parseResult(activity) as (ResearchResult & { reddit_threads?: unknown; x_posts?: unknown; pending?: unknown; sources?: unknown }) | null;
    const via = res && Array.isArray(res.sources) ? res.sources.join(", ") : "";
    // pending=true: the tool answered before Monid finished; the card loads the result itself, so the
    // finished row shows the topic instead of a stale "Reading…" detail.
    const counts = res && res.pending === true ? "" : res && typeof res.reddit_threads === "number" && typeof res.x_posts === "number" ? t.pulse.counts(res.reddit_threads, res.x_posts) : "";
    const detail = [topic, counts, via].filter(Boolean).join(" · ");
    if (activity.status === "streaming" || activity.status === "executing") return { state: "running", label: t.pulse.tlFetching, detail: topic };
    if (activity.status === "error" || (res && typeof res.error === "string" && res.error)) return { state: "failed", label: t.pulse.tlUnavailable, detail: topic };
    if (res && res.pending !== true && res.reddit_threads === 0 && res.x_posts === 0) return { state: "done", label: t.pulse.tlUnavailable, detail: topic };
    return { state: "done", label: t.pulse.tlDone, detail };
  }
  const isResearch = RESEARCH_TOOLS.has(activity.toolName);
  const result = parseResult(activity);
  const args = isResearch ? describeArgs(activity, result, i18n) : "";
  if (activity.status === "streaming" || activity.status === "executing") {
    return { state: "running", label: t.timeline.fetching, detail: args };
  }
  if (activity.status === "error") {
    return { state: "failed", label: t.timeline.failed, detail: args };
  }
  if (result && typeof result.error === "string" && result.error) {
    return { state: "failed", label: t.timeline.unavailable, detail: args };
  }
  const count = typeof result?.country_papers === "number" ? result.country_papers : result?.total_papers;
  const total =
    typeof count === "number" ? ` · ${t.timeline.papers(i18n.num(count))}` : "";
  const label =
    activity.toolName === "research_trend"
      ? t.timeline.doneTrend
      : activity.toolName === "research_country_detail"
        ? t.timeline.doneDetail
        : activity.toolName === "research_compare"
          ? t.timeline.doneCompare
          : t.timeline.done;
  return { state: "done", label, detail: `${args}${total}` };
}

/**
 * Replaces the library's "Working / Behind the scenes" timeline (AgentInterface
 * `components.ToolCallTimeline`) with one compact row per tool call. Prose steps the model
 * emitted between tool calls are kept as small muted lines.
 */
export const ToolTimeline: ToolCallTimelineComponent = ({ activities, steps, isLast, awaitingResponse }) => {
  const i18n = useI18n();
  if (activities.length === 0) return null;
  const live = isLast && awaitingResponse;
  const rows = steps.length > 0 ? steps : activities.map((activity) => ({ type: "activity" as const, activity }));

  return (
    <div className="prd-timeline" data-live={live || undefined} role="status" aria-live="polite">
      {rows.map((step) => {
        if (step.type === "text") {
          const text = step.text.trim();
          return text ? (
            <p key={step.id} className="prd-timeline__note">
              {text}
            </p>
          ) : null;
        }
        const { state, label, detail } = rowFor(step.activity, i18n);
        return (
          <div key={step.activity.id} className={`prd-timeline__row prd-timeline__row--${state}`}>
            <span className="prd-timeline__icon" aria-hidden="true">
              {state === "running" ? <GlobeIcon /> : state === "done" ? <DatabaseIcon /> : <AlertIcon />}
            </span>
            <span className="prd-timeline__text">
              <span className="prd-timeline__label">{label}</span>
              {detail && <span className="prd-timeline__detail">{detail}</span>}
            </span>
            {state === "done" && <CheckIcon className="prd-timeline__check" />}
          </div>
        );
      })}
    </div>
  );
};
