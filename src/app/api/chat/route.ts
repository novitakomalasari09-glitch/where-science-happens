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
  // Protects the LLM budget: 20 questions per 10 minutes per IP.
  const limited = rateLimit(req, "chat", 20);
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

  const basePrompt = direct
    ? generateSystemPrompt({ library, promptOptions })
    : generateSystemPrompt({ cloud: true, library, promptOptions });

  const result = streamText({
    model: getProvider().chat(model),
    system: `${basePrompt}\n\n${uiLanguageHint(isLang(uiLanguage) ? uiLanguage : DEFAULT_LANG)}`,
    messages: modelMessages,
    // Gateway search tools only work with a Gateway key, so direct mode uses only our own tools.
    tools: direct ? ownTools : appTools,
    stopWhen: stepCountIs(5),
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

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}

/** A hint only: the question's own language wins (see the prompt rules in src/lib/library.ts). */
function uiLanguageHint(lang: Lang): string {
  const name = lang === "id" ? "Indonesian" : "English";
  return `UI language hint: the app is shown in ${name}. Reply in the language of the user's question; use ${name} (language "${lang}") only when that is unclear.`;
}

function badRequest(message: string): Response {
  return Response.json({ error: { message } }, { status: 400 });
}
