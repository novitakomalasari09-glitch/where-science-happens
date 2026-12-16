import librarySpec from "@/generated/spec.json";
import { createOpenAI } from "@ai-sdk/openai";
import { generateSystemPrompt } from "@openuidev/lang-core";
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  stepCountIs,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";

import { envOr, llmMode, requiredEnv } from "@/lib/env";
import { DEFAULT_LANG, isLang, type Lang } from "@/lib/i18n/languages";
import { storeTurn } from "@/lib/history";
import { resolveRequestedModel } from "@/lib/models";
import { ownsThread } from "@/lib/openui";
import { slimPromptSpec } from "@/lib/prompt-slim";
import { rateLimit } from "@/lib/rate-limit";
import { appTools, ownTools } from "@/lib/tools";
import { buildFallbackAnswer } from "@/lib/fallback-answer";
import { ensureLatestNews } from "@/lib/monid/inject";
import {
  cacheGet,
  cacheSet,
  fallbackResponse,
  isQuotaError,
  lastUserText,
  markQuotaExhausted,
  noticeResponse,
  quotaExhausted,
  textResponse,
} from "@/lib/chat-fallback";

// The generated spec carries the library and its prompt options; generateSystemPrompt takes them separately.
const { promptOptions, ...library } = librarySpec;

export const runtime = "nodejs";
// Several backends may be tried one after another; leave room for their time limits.
export const maxDuration = 120;

/**
 * Per-backend time limits. NO_OUTPUT: nothing useful (no tool call, no text) within this time -> next backend.
 * TOTAL: the whole answer not finished within this time -> next backend (the last backend gets TOTAL_LAST).
 */
const NO_OUTPUT_MS = 18_000;
const TOTAL_MS = 40_000;
const TOTAL_LAST_MS = 40_000;

// LLM backends, tried in order until one produces a usable answer:
// 1. OpenUI Gateway free models (THESYS_API_KEY), until its daily free quota (~100 calls/day) runs out.
//    First because it answered reliably in ~15-20 s while Nebius GLM was overloaded (HTTP 529).
// 2. Nebius Token Factory (NEBIUS_API_KEY, optional NEBIUS_BASE_URL / NEBIUS_MODEL): paid from credits,
//    no daily call cap. OpenAI-compatible, so the AI SDK OpenAI provider talks to it.
// 3. Rule-based answer straight from OpenAlex (chat-fallback.ts), no model at all.
//
// Tool progress streams to the browser as it happens, but a backend's answer text is held until it
// finishes, and its error parts are never forwarded, so a failure at ANY point (before the first byte or mid-stream, e.g. 529 overloaded), a timeout with no
// useful output, or an unusable answer moves on to the next backend. The browser never sees
// "model-unavailable" while a backup can still answer.
// Threads stay in OpenUI Cloud storage either way, so the chat UI is unchanged.
//
// "direct" mode (OPENAI_API_KEY set) is the older single-provider switch without OpenUI Cloud storage.
const GATEWAY_URL = "https://api.thesys.dev/v1";
const NEBIUS_URL = "https://api.tokenfactory.nebius.com/v1/";
const NEBIUS_DEFAULT_MODEL = "zai-org/GLM-5.3-Flash";

type Backend = { provider: "nebius" | "thesys" | "direct"; modelId: string; gatewayReasoning: boolean };

function makeModel(b: Backend) {
  if (b.provider === "nebius") {
    return createOpenAI({ baseURL: envOr("NEBIUS_BASE_URL", NEBIUS_URL), apiKey: requiredEnv("NEBIUS_API_KEY") }).chat(b.modelId);
  }
  if (b.provider === "direct") {
    return createOpenAI({ baseURL: envOr("OPENAI_BASE_URL", NEBIUS_URL), apiKey: requiredEnv("OPENAI_API_KEY") }).chat(b.modelId);
  }
  return createOpenAI({ baseURL: GATEWAY_URL, apiKey: requiredEnv("THESYS_API_KEY") }).chat(b.modelId);
}

// Names the browser can render (the full chat library plus our research cards).
const KNOWN_COMPONENTS = new Set(Object.keys(librarySpec.components as Record<string, unknown>));
// Models sometimes translate component names into the answer's language; map the common ones back.
const NAME_FIXES: Record<string, string> = { Judul: "Title", Teks: "Text", Kolom: "Col", Baris: "Row", Kartu: "Card", Tombol: "Button" };

/** Repairs translated component names; returns null when the answer still cannot be rendered. */
function usableAnswer(text: string): string | null {
  if (!/\broot\s*=/.test(text)) return null;
  const fixed = text.replace(/\b(Judul|Teks|Kolom|Baris|Kartu|Tombol)\s*\(/g, (_m, name: string) => NAME_FIXES[name] + "(");
  const code = fixed.replace(/"(?:[^"\\]|\\.)*"/g, '""');
  for (const m of code.matchAll(/\b([A-Z][A-Za-z0-9]*)\s*\(/g)) if (!KNOWN_COMPONENTS.has(m[1])) return null;
  return fixed;
}

function sorryLang(lang: Lang): string {
  const msg =
    lang === "id"
      ? "Maaf, jawaban belum bisa dibuat. Coba tulis ulang pertanyaannya, misalnya: Di mana riset energi terbarukan dilakukan?"
      : "Sorry, I could not build an answer. Try rephrasing, for example: Where is renewable energy research happening?";
  return "root = Col([note])\nnote = Text(" + JSON.stringify(msg) + ")";
}

function withHeaders(res: Response, headers: Record<string, string>): Response {
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(headers)) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

export async function POST(req: Request) {
  // Protects the LLM budget: 40 questions per 10 minutes per IP (judge-friendly).
  const limited = rateLimit(req, "chat", 40);
  if (limited) return limited;

  const {
    messages,
    threadId,
    model: requestedModel,
    uiLanguage,
  } = (await req.json()) as {
    messages?: UIMessage[];
    threadId?: string;
    model?: unknown;
    uiLanguage?: unknown;
  };

  if (!Array.isArray(messages) || messages.length === 0) {
    return badRequest("messages must be a non-empty UIMessage[]");
  }

  if (typeof threadId !== "string" || !threadId.trim()) {
    return badRequest("threadId is required");
  }

  const direct = llmMode() === "direct";

  // Gateway threads live in OpenUI Cloud, so check ownership there. Direct mode keeps threads in the browser.
  if (!direct && !(await ownsThread(threadId, req.signal))) {
    return Response.json({ error: { message: "Thread not found" } }, { status: 404 });
  }

  const gatewayModel = direct ? null : resolveRequestedModel(requestedModel);
  if (!direct && !gatewayModel) {
    return badRequest("model is not available in this agent");
  }

  const modelMessages = await convertToModelMessages(messages);
  const question = modelMessages.at(-1);
  if (question?.role !== "user") {
    return badRequest("messages must end with a user message");
  }

  const questionText = lastUserText(messages as unknown as { role: string; parts?: { type: string; text?: string }[] }[]);
  const lang: Lang = isLang(uiLanguage) ? uiLanguage : DEFAULT_LANG;

  // Same question + language answered before: replay it, no model call, no quota used.
  const cached = questionText ? cacheGet(questionText, lang) : null;
  if (cached) return withHeaders(textResponse(ensureLatestNews(cached, lang)), { "x-llm-provider": "cache" });

  const backends: Backend[] = [];
  if (direct) {
    backends.push({ provider: "direct", modelId: envOr("OPENAI_MODEL", NEBIUS_DEFAULT_MODEL), gatewayReasoning: false });
  } else {
    // The gateway said its daily free-model quota is used up: skip it.
    if (gatewayModel && !quotaExhausted()) {
      backends.push({ provider: "thesys", modelId: gatewayModel, gatewayReasoning: true });
    }
    if (process.env.NEBIUS_API_KEY) {
      backends.push({ provider: "nebius", modelId: envOr("NEBIUS_MODEL", NEBIUS_DEFAULT_MODEL), gatewayReasoning: false });
    }
  }

  const hint = "\n\n" + uiLanguageHint(lang);
  const gatewaySystem = () => generateSystemPrompt({ cloud: true, library, promptOptions }) + hint;
  // Paid models get the slim prompt (only our research components; ~5x fewer input tokens) plus a
  // one-tool rule, because some models keep calling tools instead of answering.
  const paidSystem = () =>
    (direct
      ? generateSystemPrompt(slimPromptSpec(library, promptOptions))
      : generateSystemPrompt({ cloud: true, ...slimPromptSpec(library, promptOptions) })) +
    hint +
    "\n\nTool budget: first call exactly ONE research tool for the question (research_compare for comparisons), " +
    "then call the Monid live-web tools once each with the same English search_terms: latest_news (recent news and videos; " +
    "pass country for a one-country question) and discussion_pulse (who is talking about it on Reddit and X). Call both in the " +
    "same step if you can. Then write the OpenUI Lang answer with the matching card, the LatestNews panel and the " +
    "DiscussionPulse card. Do not call more tools.";

  let lastFailure: unknown = null;
  // One response stream for the whole request. Backends are tried in order; their parts are forwarded as
  // they arrive (tool progress stays live), but a backend's error is never forwarded: the next backend
  // takes over in the same stream. Tool steps already shown may repeat after a switch; the answer does not.
  type Part = { type: string; [k: string]: unknown };
  const stream = new ReadableStream<Part>({
    async start(controller) {
      let forwarded = false;
      let sawStart = false;
      for (const [i, backend] of backends.entries()) {
        if (req.signal.aborted) break;
        const ok = await runBackend(backend, i === backends.length - 1, (part) => {
          if (part.type === "start") {
            if (sawStart) return;
            sawStart = true;
          }
          forwarded = true;
          controller.enqueue(part);
        });
        if (ok) {
          controller.close();
          return;
        }
      }

      // Every model failed (or none is configured): answer from OpenAlex with rules instead.
      const quota = !direct && quotaExhausted();
      console.error("[chat] all models failed, using rule fallback. quota=" + quota + " last=" + describe(lastFailure));
      if (req.signal.aborted) {
        controller.close();
        return;
      }
      const fb = (await fallbackResponse(questionText, lang)) ?? noticeResponse(quota ? "quota" : "other", lang, questionText);
      const text = await fb.text();
      const events = text
        .split("\n")
        .filter((line) => line.startsWith("data: ") && !line.includes("[DONE]"))
        .map((line) => JSON.parse(line.slice(6)) as Part);
      for (const ev of events) {
        if (ev.type === "start" && sawStart) continue;
        // A fallback that starts a new message after partial output must still render as the answer.
        controller.enqueue(ev);
      }
      void forwarded;
      controller.close();
    },
  });
  return createUIMessageStreamResponse({
    stream: stream as never,
    headers: { "x-llm-provider": "auto" },
  });

  /** Forwards one backend's answer through `emit`; returns false when it failed (error, timeout, empty). */
  async function runBackend(backend: Backend, isLast: boolean, emit: (part: Part) => void): Promise<boolean> {
    const started = Date.now();
    let stored = false;
    let failed = false;
    let timedOut = false;
    let sawUseful = false;
    const timerAbort = new AbortController();
    let rejectAbort: (e: Error) => void = () => undefined;
    const aborted = new Promise<never>((_res, rej) => (rejectAbort = rej));
    aborted.catch(() => undefined);
    const timeOut = (why: string) => {
      timedOut = true;
      timerAbort.abort();
      rejectAbort(new Error("timeout: " + why));
    };
    const noOutputTimer = setTimeout(() => {
      if (!sawUseful) timeOut("no useful output");
    }, NO_OUTPUT_MS);
    const totalTimer = setTimeout(() => timeOut("total"), isLast ? TOTAL_LAST_MS : TOTAL_MS);
    const paid = backend.provider !== "thesys";
    const result = streamText({
      model: makeModel(backend),
      system: paid ? paidSystem() : gatewaySystem(),
      messages: modelMessages,
      // Gateway search tools only work with a Gateway key, so direct mode uses only our own tools.
      tools: direct ? ownTools : appTools,
      stopWhen: stepCountIs(6),
      // Paid models: the first tool step runs the research tool; the next steps may run the Monid tools
      // (latest_news, discussion_pulse), each at most once. After that, tools are off so the next step must be
      // the answer. (Some models keep calling tools instead.)
      ...(paid
        ? {
            prepareStep: ({ stepNumber, steps }: { stepNumber: number; steps: { toolCalls?: { toolName: string }[] }[] }) => {
              const none = { activeTools: [] as (keyof typeof ownTools)[] };
              if (stepNumber >= 3) return none;
              const called = steps.flatMap((st) => (st.toolCalls ?? []).map((c) => c.toolName));
              if (called.length === 0) return {};
              const monid = (["latest_news", "discussion_pulse"] as (keyof typeof ownTools)[]).filter((n) => !called.includes(n));
              return monid.length ? { activeTools: monid } : none;
            },
          }
        : {}),
      maxRetries: 0,
      maxOutputTokens: backend.provider === "thesys" ? 1200 : 2400,
      ...(backend.gatewayReasoning ? { reasoning: "low" as const } : {}),
      abortSignal: AbortSignal.any([req.signal, timerAbort.signal]),
      onStepFinish: process.env.CHAT_DEBUG
        ? (step) => {
            const st = step as unknown as { finishReason?: string; text?: string; reasoningText?: string; toolCalls?: { toolName: string }[] };
            console.log("[chat-debug] step finish=" + st.finishReason + " tools=" + (st.toolCalls ?? []).map((c) => c.toolName).join(",") +
              " reasoning=" + (st.reasoningText?.length ?? 0) + " text=" + JSON.stringify((st.text ?? "").slice(0, 900)));
          }
        : undefined,
      // Save the completed turn so OpenUI Cloud storage can reload the thread.
      // Only the new user message and this turn's replies; never the replayed history.
      onEnd: async ({ responseMessages }) => {
        if (direct || stored || failed || !responseMessages?.length) return;
        stored = true;
        try {
          await storeTurn(threadId as string, [question!, ...responseMessages]);
        } catch (error) {
          console.error("Failed to save the turn to OpenUI Cloud:", error);
        }
      },
    });

    // Watch the model stream: log token usage, cache the finished answer, and note failures.
    let answer = "";
    let failure: unknown = null;
    // Hold the answer text until the model finishes (all backends, so the LatestNews panel can be added), check that it renders, and swap in
    // the rule-based answer if it is empty or broken. Tool progress still streams right away.
    const held: unknown[] = [];
    let heldText = "";
    type Ctl = TransformStreamDefaultController<(typeof result.stream) extends ReadableStream<infer P> ? P : never>;
    const release = async (controller: Ctl) => {
      if (!held.length && !heldText) return;
      const fixed = usableAnswer(heldText);
      let text: string;
      if (fixed !== null) {
        text = fixed;
      } else if (!isLast) {
        // Another backend can still answer: do not send the rule-based answer from this one.
        held.length = 0;
        heldText = "";
        return;
      } else {
        const fb = await buildFallbackAnswer(questionText, lang).catch(() => null);
        text = fb?.lang ?? sorryLang(lang);
        console.error("[chat] provider=" + backend.provider + " answer unusable (" + heldText.length + " chars), sent " + (fb ? "rule answer" : "notice"));
      }
      const withNews = ensureLatestNews(text, lang);
      if (withNews === heldText) for (const part of held) controller.enqueue(part as never);
      else {
        controller.enqueue({ type: "text-start", id: "answer" } as never);
        controller.enqueue({ type: "text-delta", id: "answer", text: withNews } as never);
        controller.enqueue({ type: "text-end", id: "answer" } as never);
      }
      answer = fixed !== null ? withNews : "";
      held.length = 0;
      heldText = "";
    };
    const watched = result.stream.pipeThrough(
      new TransformStream({
        async transform(part, controller) {
          const p = part as { type: string; text?: string; error?: unknown };
          if (p.type === "error") failure = p.error ?? new Error("stream error");
          if (p.type === "text-start" || p.type === "text-delta" || p.type === "text-end") {
            if (p.type === "text-delta" && typeof p.text === "string") heldText += p.text;
            held.push(part);
            return;
          }
          if (p.type === "text-delta" && typeof p.text === "string") answer += p.text;
          if (p.type === "finish" && !failure) await release(controller);
          controller.enqueue(part);
        },
        async flush(controller) {
          if (!failure) await release(controller);
          try {
            const u = await result.usage;
            console.log(
              "[chat] provider=" + backend.provider + " model=" + backend.modelId +
                " tokens in=" + u.inputTokens + " out=" + u.outputTokens + " total=" + u.totalTokens +
                " ms=" + (Date.now() - started),
            );
          } catch {
            /* usage unavailable */
          }
          if (!failure && answer.trim() && questionText) cacheSet(questionText, lang, answer);
        },
      }),
    );

    const ui = toUIMessageStream({
      stream: watched,
      onError: (error: unknown) => {
        failure = error;
        if (backend.provider === "thesys" && isQuotaError(error)) markQuotaExhausted();
        return "model-unavailable";
      },
    });

    // Forward parts as they arrive. Answer text is held until the end (see `release`), so a failure at any
    // point before the answer is complete can still be handed to the next backend.
    let sawError = false;
    let answerSent = false;
    try {
      const reader = ui.getReader();
      for (;;) {
        const { done, value } = await Promise.race([reader.read(), aborted]);
        if (done) break;
        const part = value as Part;
        const t = part.type;
        if (t === "error") {
          sawError = true;
          break;
        }
        if (!sawUseful && (t === "tool-input-start" || t === "tool-input-available" || t === "tool-output-available" || t === "text-delta" || t === "text-start")) {
          sawUseful = true;
        }
        if (t === "text-start" || t === "text-delta" || t === "text-end") answerSent = true;
        emit(part);
      }
      if (sawError || timedOut) await reader.cancel().catch(() => undefined);
    } catch (error) {
      sawError = true;
      failure ??= error;
    } finally {
      clearTimeout(noOutputTimer);
      clearTimeout(totalTimer);
    }
    const ms = Date.now() - started;
    if (sawError || timedOut || failure || !answer.trim()) {
      failed = true;
      if (backend.provider === "thesys" && isQuotaError(failure)) markQuotaExhausted();
      lastFailure = failure ?? new Error(timedOut ? "timeout" : "empty answer");
      console.error(
        "[chat] provider=" + backend.provider + " failed (" + (timedOut ? "timeout" : sawError || failure ? "error" : "empty") +
          ", useful-output=" + sawUseful + ", answer-sent=" + answerSent + ", ms=" + ms + "): " + describe(failure),
      );
      // The answer text is only released at the finish, so nothing of a failed answer reached the browser.
      return answerSent && !sawError && !timedOut ? true : false;
    }
    console.log("[chat] provider=" + backend.provider + " model=" + backend.modelId + " answered ms=" + ms);
    return true;
  }

}

/** Short, key-free description of a provider error for the logs. */
function describe(error: unknown): string {
  if (!error) return "none";
  const e = error as { name?: string; statusCode?: number; message?: string };
  return (e.name ?? "Error") + (e.statusCode ? " " + e.statusCode : "") + ": " + String(e.message ?? error).slice(0, 200);
}

/** A hint only: the question's own language wins (see the prompt rules in src/lib/library.ts). */
function uiLanguageHint(lang: Lang): string {
  const name = lang === "id" ? "Indonesian" : "English";
  return "UI language hint: the app is shown in " + name + ". Reply in the language of the user's question; use " + name +
    ' (language "' + lang + '") only when that is unclear.';
}

function badRequest(message: string): Response {
  return Response.json({ error: { message } }, { status: 400 });
}
