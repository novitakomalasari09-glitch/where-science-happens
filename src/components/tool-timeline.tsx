"use client";

import type { ToolActivity, ToolCallTimelineComponent } from "@openuidev/react-ui";

import { AlertIcon, CheckIcon, DatabaseIcon, GlobeIcon } from "@/components/ui/icons";
import { formatNumberId } from "@/lib/format";

type ResearchInput = {
  search_terms?: unknown;
  from_year?: unknown;
  to_year?: unknown;
  open_access_only?: unknown;
};

type ResearchResult = { total_papers?: unknown; error?: unknown; no_data?: unknown };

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

/** "renewable energy · 2020–2025 · akses terbuka" from the tool arguments (they stream in, so all optional). */
function describeArgs(input: unknown): string {
  if (!input || typeof input !== "object") return "";
  const { search_terms, from_year, to_year, open_access_only } = input as ResearchInput;
  const parts: string[] = [];
  if (typeof search_terms === "string" && search_terms.trim()) parts.push(`“${search_terms.trim()}”`);
  if (typeof from_year === "number" || typeof to_year === "number") {
    const from = typeof from_year === "number" ? from_year : "…";
    const to = typeof to_year === "number" ? to_year : "…";
    parts.push(from === to ? String(from) : `${from}–${to}`);
  }
  if (open_access_only === true) parts.push("akses terbuka");
  return parts.join(" · ");
}

type RowState = "running" | "done" | "failed";

function rowFor(activity: ToolActivity): { state: RowState; label: string; detail: string } {
  const isResearch = activity.toolName === "research_by_country";
  const args = isResearch ? describeArgs(activity.input) : "";
  if (activity.status === "streaming" || activity.status === "executing") {
    return { state: "running", label: "Mengambil data OpenAlex…", detail: args };
  }
  if (activity.status === "error") {
    return { state: "failed", label: "Gagal mengambil data OpenAlex", detail: args };
  }
  const result = parseResult(activity);
  if (result && typeof result.error === "string" && result.error) {
    return { state: "failed", label: "Data OpenAlex tidak dapat diambil", detail: args };
  }
  const total = result && typeof result.total_papers === "number" ? ` · ${formatNumberId(result.total_papers)} paper` : "";
  return { state: "done", label: "Data OpenAlex diambil", detail: `${args}${total}` };
}

/**
 * Replaces the library's "Working / Behind the scenes" timeline (AgentInterface
 * `components.ToolCallTimeline`) with one compact row per tool call. Prose steps the model
 * emitted between tool calls are kept as small muted lines.
 */
export const ToolTimeline: ToolCallTimelineComponent = ({ activities, steps, isLast, awaitingResponse }) => {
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
        const { state, label, detail } = rowFor(step.activity);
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
