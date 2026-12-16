/**
 * Smaller system prompt for the chat model.
 *
 * The OpenUI cloud prompt ("]>openui:config" block) carries the full chat library: ~50 components
 * (forms, inputs, Svg drawings, YouTube, Flashcard...) and ~60 @functions for interactive pages, plus
 * the base library's generic design rules and examples. This app only answers research questions with
 * a title, one line of text and one of our five research cards. Sending all of that costs about
 * 18k tokens per model call and burns the daily free-model quota quickly.
 *
 * We keep the same cloud format, but only the components we use, no @functions, and only our own
 * research rules and examples. The browser still renders with the full library.
 */
type Json = Record<string, unknown>;

const KEEP_COMPONENTS = new Set([
  "Col",
  "Row",
  "Card",
  "Title",
  "Text",
  "Markdown",
  "WorldMap",
  "RankingChart",
  "TrendChart",
  "CountryDetail",
  "CompareCountries",
  "LatestNews",
  "DiscussionPulse",
]);

const OUR_RULE_COUNT = 12;
const OUR_EXAMPLE_COUNT = 5;

const refName = (node: unknown): string[] => {
  const out: string[] = [];
  const walk = (n: unknown) => {
    if (Array.isArray(n)) n.forEach(walk);
    else if (n && typeof n === "object") {
      for (const [k, v] of Object.entries(n as Json)) {
        if (k === "$ref" && typeof v === "string" && v.startsWith("#/$defs/")) out.push(v.slice("#/$defs/".length));
        else walk(v);
      }
    }
  };
  walk(node);
  return out;
};

function slimLibrary(library: Json): Json {
  const L = structuredClone(library);
  const comps = L.components as Json | unknown[] | undefined;
  if (Array.isArray(comps)) L.components = comps.filter((c) => KEEP_COMPONENTS.has(String((c as Json)?.name ?? c)));
  else if (comps && typeof comps === "object") for (const k of Object.keys(comps)) if (!KEEP_COMPONENTS.has(k)) delete comps[k];

  const fns = L.functions;
  L.functions = Array.isArray(fns) ? [] : {};

  if (Array.isArray(L.componentGroups)) {
    L.componentGroups = (L.componentGroups as Json[])
      .map((g) => ({ ...g, components: ((g.components as string[]) ?? []).filter((c) => KEEP_COMPONENTS.has(c)) }))
      .filter((g) => (g.components as string[]).length > 0);
  }

  const schema = L.schema as Json | undefined;
  if (schema) {
    const props = schema.properties as Json | undefined;
    if (props) for (const k of Object.keys(props)) if (!KEEP_COMPONENTS.has(k)) delete props[k];
    if (Array.isArray(schema.required)) schema.required = (schema.required as string[]).filter((k) => KEEP_COMPONENTS.has(k));
    if (schema.functions) schema.functions = Array.isArray(schema.functions) ? [] : {};
    const defs = schema.$defs as Json | undefined;
    if (defs) {
      // Keep a $def only if something kept still references it (transitively).
      const reachable = new Set<string>();
      const queue = refName({ ...schema, $defs: undefined });
      while (queue.length) {
        const name = queue.pop() as string;
        if (reachable.has(name) || !(name in defs)) continue;
        reachable.add(name);
        queue.push(...refName(defs[name]));
      }
      for (const k of Object.keys(defs)) if (!reachable.has(k)) delete defs[k];
    }
  }
  return L;
}

type PromptOptionsLike = { examples?: string[]; additionalRules?: string[]; [k: string]: unknown };

/** Returns { library, promptOptions } trimmed to what this app's answers need. */
export function slimPromptSpec<L extends Json, P extends PromptOptionsLike>(library: L, promptOptions: P): { library: L; promptOptions: P } {
  const po = { ...promptOptions } as P;
  if (Array.isArray(promptOptions.additionalRules)) po.additionalRules = promptOptions.additionalRules.slice(0, OUR_RULE_COUNT);
  if (Array.isArray(promptOptions.examples)) po.examples = promptOptions.examples.slice(0, OUR_EXAMPLE_COUNT);
  return { library: slimLibrary(library) as L, promptOptions: po };
}
