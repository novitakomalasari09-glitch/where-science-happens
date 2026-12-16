
import { buildFallbackAnswer } from "@/lib/fallback-answer";
import type { Lang } from "@/lib/i18n/languages";
import { ensureLatestNews } from "@/lib/monid/inject";

/** Text of the newest user message. */
export function lastUserText(messages: { role: string; parts?: { type: string; text?: string }[] }[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === "user") return (m.parts ?? []).filter((p) => p.type === "text").map((p) => p.text ?? "").join(" ").trim();
  }
  return "";
}

// ---- quota memory (per server instance) -------------------------------------------------------
const g = globalThis as typeof globalThis & { __prdQuotaUntil?: number };
export function quotaExhausted(): boolean {
  return (g.__prdQuotaUntil ?? 0) > Date.now();
}
export function markQuotaExhausted(): void {
  const now = new Date();
  g.__prdQuotaUntil = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
}
export function isQuotaError(error: unknown): boolean {
  const text = (() => {
    try {
      return JSON.stringify(error, Object.getOwnPropertyNames(error as object)) + String(error);
    } catch {
      return String(error);
    }
  })();
  return /free-model requests|used today's|quota/i.test(text);
}

// ---- answer cache (identical question + language) ----------------------------------------------
type Entry = { text: string; at: number };
const c = globalThis as typeof globalThis & { __prdAnswerCache?: Map<string, Entry> };
const cache = (c.__prdAnswerCache ??= new Map());
const TTL = 24 * 60 * 60 * 1000;
const key = (q: string, lang: Lang) => lang + "|" + q.toLowerCase().replace(/\s+/g, " ").trim();
export function cacheGet(q: string, lang: Lang): string | null {
  const e = cache.get(key(q, lang));
  if (!e) return null;
  if (Date.now() - e.at > TTL) {
    cache.delete(key(q, lang));
    return null;
  }
  return e.text;
}
export function cacheSet(q: string, lang: Lang, text: string): void {
  if (!text.trim()) return;
  if (cache.size > 500) cache.delete(cache.keys().next().value as string);
  cache.set(key(q, lang), { text, at: Date.now() });
}

// ---- UI message stream -------------------------------------------------------------------------
function sse(parts: object[]): Response {
  const body = parts.map((p) => "data: " + JSON.stringify(p) + "\n\n").join("") + "data: [DONE]\n\n";
  return new Response(body, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache", "x-vercel-ai-ui-message-stream": "v1" },
  });
}

export function textResponse(text: string): Response {
  const id = "t1";
  return sse([{ type: "start" }, { type: "text-start", id }, { type: "text-delta", id, delta: text }, { type: "text-end", id }, { type: "finish" }]);
}

const NOTICE = {
  quota: {
    en: "Our free AI quota for today is used up. It resets at 08:00 WITA (00:00 UTC). Please try again later.",
    id: "Kuota AI gratis kami untuk hari ini sudah habis. Kuota akan tersedia lagi pukul 08.00 WITA (00.00 UTC). Silakan coba lagi nanti.",
  },
  other: {
    en: "Sorry, the answer could not be created right now. Please try again.",
    id: "Maaf, jawaban belum bisa dibuat saat ini. Silakan coba lagi.",
  },
};

/**
 * Friendly, localized notice as a normal assistant message (so the library's generic error box is not shown),
 * plus a "Try again" button that re-sends the same question (@ToAssistant sends its text as the user message).
 */
export function noticeResponse(kind: "quota" | "other", lang: Lang, question = ""): Response {
  const text = NOTICE[kind][lang];
  const lines = ["root = Col([note, retry])", "note = Text(" + JSON.stringify(text) + ")"];
  const asked = question.trim();
  if (asked) {
    const label = lang === "id" ? "Coba lagi" : "Try again";
    lines.push("retry = Button(" + JSON.stringify(label) + ", @ToAssistant(" + JSON.stringify(asked) + ")," + ' "outline")');
  } else {
    lines[0] = "root = Col([note])";
  }
  return textResponse(lines.join("\n"));
}

export async function fallbackResponse(question: string, lang: Lang): Promise<Response | null> {
  try {
    const fb = await buildFallbackAnswer(question, lang);
    if (!fb) return null;
    // Rule-based path: the Latest news panel (Monid) is added deterministically.
    return textResponse(ensureLatestNews(fb.lang, lang));
  } catch (error) {
    console.error("fallback answer failed:", error instanceof Error ? error.message : error);
    return null;
  }
}
