import { openui } from "@/lib/openui";
import { executeGetWeather, getWeatherTool } from "@/lib/tools/get-weather";
import { tool } from "ai";
import { z } from "zod";

/** Tools that run on our own server and work with any LLM provider. */
export const ownTools = {
  get_weather: tool({
    description: getWeatherTool.description,
    inputSchema: z.object({
      location: z.string().trim().min(1).describe("City or place name, e.g. Berlin."),
    }),
    execute: ({ location }, { abortSignal }) =>
      executeGetWeather(JSON.stringify({ location }), {
        signal: abortSignal,
      }),
  }),
} as const;

/** Gateway mode adds OpenUI's hosted search tools (they need THESYS_API_KEY). */
export const appTools = {
  ...ownTools,
  ...openui.search.tools(),
} as const;

export const appToolNames = new Set(Object.keys(appTools));
