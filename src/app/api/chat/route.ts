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

// LLM backends, tried in order until one starts answering:
// 1. Nebius Token Factory (NEBIUS_API_KEY, optional NEBIUS_BASE_URL / NEBIUS_MODEL): paid from credits,
//    no daily call cap. OpenAI-compatible, so the AI SDK OpenAI provider talks to it.
// 2. OpenUI Gateway free models (THESYS_API_KEY), until its daily free quota runs out.
// 3. Rule-based answer straight from OpenAlex (chat-fallback.ts), no model at all.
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
    if (process.env.NEBIUS_API_KEY) {
      backends.push({ provider: "nebius", modelId: envOr("NEBIUS_MODEL", NEBIUS_DEFAULT_MODEL), gatewayReasoning: false });
    }
    // The gateway said its daily free-model quota is used up: skip it.
    if (gatewayModel && !quotaExhausted()) {
      backends.push({ provider: "thesys", modelId: gatewayModel, gatewayReasoning: true });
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
  for (const backend of backends) {
    const res = await runBackend(backend);
    if (res) return res;
  }

  // Every model failed (or none is configured): answer from OpenAlex with rules instead.
  const quota = !direct && quotaExhausted();
  console.error("[chat] all models failed, using rule fallback. quota=" + quota + " last=" + describe(lastFailure));
  const fb = (await fallbackResponse(questionText, lang)) ?? noticeResponse(quota ? "quota" : "other", lang, questionText);
  return withHeaders(fb, { "x-llm-provider": "fallback" });

  /** Streams one backend's answer, or returns null when it fails before the first byte. */
  async function runBackend(backend: Backend): Promise<Response | null> {
    const started = Date.now();
    let stored = false;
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
      abortSignal: req.signal,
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
        if (direct || stored || !responseMessages?.length) return;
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

    // Errors that happen before the first byte: try the next backend.
    const reader = ui.getReader();
    const head: unknown[] = [];
    let failedEarly = false;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      head.push(value);
      const t = (value as { type: string }).type;
      if (t === "error") {
        failedEarly = !answer.trim();
        break;
      }
      if (t === "text-delta" || t === "tool-input-start" || t === "tool-input-available") break;
    }
    if (failedEarly) {
      await reader.cancel().catch(() => undefined);
      if (backend.provider === "thesys" && isQuotaError(failure)) markQuotaExhausted();
      lastFailure = failure;
      console.error("[chat] provider=" + backend.provider + " failed before first byte: " + describe(failure));
      return null;
    }
    console.log("[chat] provider=" + backend.provider + " model=" + backend.modelId + " first-part ms=" + (Date.now() - started));
    const rest = new ReadableStream({
      start(controller) {
        for (const v of head) controller.enqueue(v);
      },
      async pull(controller) {
        const { done, value } = await reader.read();
        if (done) controller.close();
        else controller.enqueue(value);
      },
      cancel(reason) {
        return reader.cancel(reason);
      },
    });
    return createUIMessageStreamResponse({
      stream: rest as typeof ui,
      headers: { "x-llm-provider": backend.provider, "x-llm-model": backend.modelId },
    });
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
