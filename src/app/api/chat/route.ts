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
import { rateLimit } from "@/lib/rate-limit";
import { appTools, ownTools } from "@/lib/tools";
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

// LLM switch (set in .env):
// - OPENAI_API_KEY set  -> "direct": any OpenAI-compatible provider, e.g. Nebius Token Factory
//   (OPENAI_BASE_URL, OPENAI_API_KEY, OPENAI_MODEL). No OpenUI Gateway, no cloud storage.
// - otherwise           -> "gateway": OpenUI Gateway free models with THESYS_API_KEY.
const GATEWAY_URL = "https://api.thesys.dev/v1";

function getProvider() {
  if (llmMode() === "direct") {
    return createOpenAI({
      baseURL: envOr("OPENAI_BASE_URL", "https://api.tokenfactory.nebius.com/v1/"),
      apiKey: requiredEnv("OPENAI_API_KEY"),
    });
  }
  return createOpenAI({ baseURL: GATEWAY_URL, apiKey: requiredEnv("THESYS_API_KEY") });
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

  const model = direct
    ? envOr("OPENAI_MODEL", "deepseek-ai/DeepSeek-V4.1-Flash-1017")
    : resolveRequestedModel(requestedModel);
  if (!model) {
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
  if (cached) return textResponse(cached);

  // The gateway said its daily free-model quota is used up: answer from OpenAlex with rules instead.
  if (!direct && quotaExhausted()) {
    return (await fallbackResponse(questionText, lang)) ?? noticeResponse("quota", lang, questionText);
  }

  const basePrompt = direct
    ? generateSystemPrompt({ library, promptOptions })
    : generateSystemPrompt({ cloud: true, library, promptOptions });

  const result = streamText({
    model: getProvider().chat(model),
    system: `${basePrompt}\n\n${uiLanguageHint(isLang(uiLanguage) ? uiLanguage : DEFAULT_LANG)}`,
    messages: modelMessages,
    // Gateway search tools only work with a Gateway key, so direct mode uses only our own tools.
    tools: direct ? ownTools : appTools,
    stopWhen: stepCountIs(4),
    maxRetries: 0,
    maxOutputTokens: 1200,
    ...(direct ? {} : { reasoning: "low" as const }),
    abortSignal: req.signal,
    // Save the completed turn so OpenUI Cloud storage can reload the thread.
    // Only the new user message and this turn's replies; never the replayed history.
    onEnd: async ({ responseMessages }) => {
      if (direct) return;
      try {
        await storeTurn(threadId, [question, ...responseMessages]);
      } catch (error) {
        console.error("Failed to save the turn to OpenUI Cloud:", error);
      }
    },
  });

  // Watch the model stream: log token usage, cache the finished answer, and if the model fails
  // (quota, outage) answer from OpenAlex with rules instead of showing a generic error.
  let answer = "";
  let failure: unknown = null;
  const watched = result.stream.pipeThrough(
    new TransformStream({
      transform(part, controller) {
        const p = part as { type: string; text?: string; error?: unknown };
        if (p.type === "text-delta" && typeof p.text === "string") answer += p.text;
        if (p.type === "error") failure = p.error ?? new Error("stream error");
        controller.enqueue(part);
      },
      async flush() {
        try {
          const u = await result.usage;
          console.log("[chat] tokens in=" + u.inputTokens + " out=" + u.outputTokens + " total=" + u.totalTokens);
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
      if (isQuotaError(error)) markQuotaExhausted();
      return "model-unavailable";
    },
  });

  // Errors that happen before the first byte: swap in the fallback answer.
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
    if (isQuotaError(failure)) markQuotaExhausted();
    console.error("[chat] model failed, using fallback. quota=" + isQuotaError(failure));
    return (await fallbackResponse(questionText, lang)) ?? noticeResponse(isQuotaError(failure) ? "quota" : "other", lang, questionText);
  }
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
  return createUIMessageStreamResponse({ stream: rest as typeof ui });
}

/** A hint only: the question's own language wins (see the prompt rules in src/lib/library.ts). */
function uiLanguageHint(lang: Lang): string {
  const name = lang === "id" ? "Indonesian" : "English";
  return `UI language hint: the app is shown in ${name}. Reply in the language of the user's question; use ${name} (language "${lang}") only when that is unclear.`;
}

function badRequest(message: string): Response {
  return Response.json({ error: { message } }, { status: 400 });
}
