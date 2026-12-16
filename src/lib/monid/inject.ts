import { decodeAnyRef } from "@/lib/openalex/ref";
import type { Lang } from "@/lib/i18n/languages";

/**
 * Makes sure every research answer ends with the "Latest news" panel (LatestNews, data from Monid),
 * even when the model forgets to add it. The panel loads its own data in the browser and hides
 * itself when Monid is unavailable, so adding it is always safe.
 *
 * The topic comes from the data_ref of the first research card (it stores the English search_terms),
 * so the model can never point the panel at the wrong topic.
 */
const CARD = /\b(WorldMap|RankingChart|TrendChart|CountryDetail|CompareCountries)\(\s*"([A-Za-z0-9_-]+)"(?:\s*,\s*"((?:[^"\\]|\\.)*)")?(?:\s*,\s*"((?:[^"\\]|\\.)*)")?/g;

export function ensureLatestNews(text: string, lang: Lang): string {
  if (!text || /\bLatestNews\s*\(/.test(text)) return text;
  if (!/\broot\s*=/.test(text)) return text;
  let topic: string | null = null;
  let topicLabel: string | null = null;
  for (const m of text.matchAll(CARD)) {
    try {
      topic = decodeAnyRef(m[2]).params.search_terms;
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

  const rootRe = /^(\s*root\s*=\s*)(Col|Card|Stack)\(\[([^\]]*)\]/m;
  const root = rootRe.exec(text);
  let out: string;
  if (root) {
    const items = root[3].trim();
    out = text.replace(rootRe, root[1] + root[2] + "([" + (items ? items + ", " : "") + "prdNews]");
  } else {
    // root is something else: wrap it.
    out = text.replace(/^(\s*)root\s*=\s*/m, "$1root = Col([prdNewsRoot, prdNews])\nprdNewsRoot = ");
  }
  const args = [JSON.stringify(topic), JSON.stringify(topicLabel ?? topic), JSON.stringify(lang)].join(", ");
  return out.replace(/\s*$/, "") + "\nprdNews = LatestNews(" + args + ")";
}
