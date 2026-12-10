export function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
}

export function envOr(name: string, fallback: string): string {
  return process.env[name] || fallback;
}

export function isDevelopment() {
  return process.env.NODE_ENV === "development";
}

/**
 * Which LLM backend to use.
 * - "direct": any OpenAI-compatible provider (e.g. Nebius Token Factory). Used when OPENAI_API_KEY is set.
 * - "gateway": OpenUI Gateway (free plan models) with THESYS_API_KEY. The default.
 */
export type LlmMode = "gateway" | "direct";

export function llmMode(): LlmMode {
  return process.env.OPENAI_API_KEY ? "direct" : "gateway";
}
