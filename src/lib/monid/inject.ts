import { decodeAnyRef } from "@/lib/openalex/ref";
import type { Lang } from "@/lib/i18n/languages";

/**
 * Makes sure every research answer ends with the Monid live-web cards, even when the model forgets them:
 *   prdNews  = LatestNews(topic, topicLabel, lang, country?)   recent news + videos (local news for a one-country card)
 *   prdPulse = DiscussionPulse(topic, topicLabel, lang)        who is talking about it on Reddit and X
 * Both cards load their own data in the browser and hide themselves when Monid has nothing, so adding them
 * is always safe. Each is added only when the answer does not already have it (idempotent).
 *
 * The topic (and country) come from the data_ref of the first research card, which stores the English
 * search_terms, so the model can never point the cards at the wrong topic.
 */
const CARD = /\b(WorldMap|RankingChart|TrendChart|CountryDetail|CompareCountries)\(\s*"([A-Za-z0-9_-]+)"(?:\s*,\s*"((?:[^"\\]|\\.)*)")?(?:\s*,\s*"((?:[^"\\]|\\.)*)")?/g;

export function ensureLatestNews(text: string, lang: Lang): string {
  if (!text || !/\broot\s*=/.test(text)) return text;
  const hasNews = /\bLatestNews\s*\(/.test(text);
  const hasPulse = /\bDiscussionPulse\s*\(/.test(text);
  if (hasNews && hasPulse) return text;

  let topic: string | null = null;
  let topicLabel: string | null = null;
  let country: string | null = null;
  for (const m of text.matchAll(CARD)) {
    try {
      const decoded = decodeAnyRef(m[2]);
      topic = decoded.params.search_terms;
      const c = (decoded.params as { country?: unknown }).country;
      if ((decoded.kind === "detail" || decoded.kind === "trend") && typeof c === "string" && /^[A-Za-z]{2}$/.test(c)) country = c.toUpperCase();
    } catch {
      continue;
    }
    if (m[4]) {
      try {
        topicLabel = JSON.parse('"' + m[4] + '"') as string;
      } catch {
        topicLabel = m[4];
      }
    }
    break;
  }
  if (!topic) return text;

  const names: string[] = [];
  const lines: string[] = [];
  const base = [JSON.stringify(topic), JSON.stringify(topicLabel ?? topic), JSON.stringify(lang)];
  if (!hasNews) {
    names.push("prdNews");
    lines.push("prdNews = LatestNews(" + [...base, ...(country ? [JSON.stringify(country)] : [])].join(", ") + ")");
  }
  if (!hasPulse) {
    names.push("prdPulse");
    lines.push("prdPulse = DiscussionPulse(" + base.join(", ") + ")");
  }

  const rootRe = /^(\s*root\s*=\s*)(Col|Card|Stack)\(\[([^\]]*)\]/m;
  const root = rootRe.exec(text);
  let out: string;
  if (root) {
    const items = root[3].trim();
    out = text.replace(rootRe, root[1] + root[2] + "([" + (items ? items + ", " : "") + names.join(", ") + "]");
  } else {
    // root is something else: wrap it.
    out = text.replace(/^(\s*)root\s*=\s*/m, "$1root = Col([prdNewsRoot, " + names.join(", ") + "])\nprdNewsRoot = ");
  }
  return out.replace(/\s*$/, "") + "\n" + lines.join("\n");
}
