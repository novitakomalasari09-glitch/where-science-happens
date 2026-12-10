
/**
 * Rule-based answer used when the AI model is unavailable (for example the daily free-model quota of the
 * OpenUI Gateway is used up). It understands the four question kinds of the welcome screen (where / who
 * leads, trend, compare, country profile) in English and Indonesian, reads the real numbers from OpenAlex
 * through the same functions the AI tools use, and returns OpenUI Lang that renders the same cards.
 * It never writes a number of its own: every figure comes from the OpenAlex result.
 */
import { COUNTRIES } from "@/lib/geo/countries";
import type { Lang } from "@/lib/i18n/languages";
import {
  executeResearchByCountry,
  executeResearchCompare,
  executeResearchCountryDetail,
  executeResearchTrend,
} from "@/lib/tools";

type Kind = "map" | "ranking" | "trend" | "compare" | "detail";

const TOPICS: [RegExp, string][] = [
  [/renewable energy|energi terbarukan/i, "renewable energy"],
  [/artificial intelligence|kecerdasan buatan|\bai\b/i, "artificial intelligence"],
  [/machine learning|pembelajaran mesin/i, "machine learning"],
  [/climate change|perubahan iklim/i, "climate change"],
  [/global warming|pemanasan global/i, "global warming"],
  [/malaria/i, "malaria"],
  [/covid|corona/i, "covid-19"],
  [/dengue|demam berdarah/i, "dengue"],
  [/tuberculosis|tuberkulosis|\btb\b/i, "tuberculosis"],
  [/cancer|kanker/i, "cancer"],
  [/diabetes/i, "diabetes"],
  [/solar|surya/i, "solar energy"],
  [/wind energy|energi angin/i, "wind energy"],
  [/electric vehicle|kendaraan listrik/i, "electric vehicle"],
  [/battery|baterai/i, "battery"],
  [/quantum/i, "quantum computing"],
  [/blockchain/i, "blockchain"],
  [/robot/i, "robotics"],
  [/microplastic|mikroplastik/i, "microplastics"],
  [/biodiversit|keanekaragaman hayati/i, "biodiversity"],
  [/deforestation|deforestasi/i, "deforestation"],
  [/sustainab|keberlanjutan/i, "sustainability"],
  [/food security|ketahanan pangan/i, "food security"],
  [/mental health|kesehatan mental/i, "mental health"],
  [/vaccine|vaksin/i, "vaccine"],
  [/obesity|obesitas/i, "obesity"],
  [/stunting/i, "stunting"],
  [/education|pendidikan/i, "education"],
  [/poverty|kemiskinan/i, "poverty"],
];

const ID_WORDS = /\b(di mana|dimana|siapa|bagaimana|bandingkan|riset|penelitian|negara|paling|banyak|yang|dan|tren)\b/i;

const ALIASES: Record<string, string> = {
  usa: "US", "u.s.": "US", "u.s.a.": "US", america: "US", amerika: "US", "united states of america": "US",
  uk: "GB", "u.k.": "GB", britain: "GB", "great britain": "GB", inggris: "GB", england: "GB",
  cina: "CN", tiongkok: "CN", "korea selatan": "KR", "south korea": "KR", "korea utara": "KP",
  jerman: "DE", jepang: "JP", perancis: "FR", prancis: "FR", belanda: "NL", spanyol: "ES",
  mesir: "EG", "arab saudi": "SA", filipina: "PH", kamboja: "KH", "amerika serikat": "US",
};

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

type Hit = { iso2: string; start: number; end: number };

function findCountries(q: string): string[] {
  const lower = q.toLowerCase();
  const names: { name: string; iso2: string }[] = [];
  for (const c of Object.values(COUNTRIES)) {
    names.push({ name: c.en.toLowerCase(), iso2: c.alpha2 });
    if (c.id.toLowerCase() !== c.en.toLowerCase()) names.push({ name: c.id.toLowerCase(), iso2: c.alpha2 });
  }
  for (const [a, iso2] of Object.entries(ALIASES)) names.push({ name: a, iso2 });
  names.sort((a, b) => b.name.length - a.name.length);
  const hits: Hit[] = [];
  for (const { name, iso2 } of names) {
    const re = new RegExp("(^|[^a-z])" + escapeRe(name) + "($|[^a-z])", "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(lower))) {
      const start = m.index + m[1].length;
      const end = start + name.length;
      if (!hits.some((h) => start < h.end && end > h.start)) hits.push({ iso2, start, end });
    }
  }
  hits.sort((a, b) => a.start - b.start);
  const out: string[] = [];
  for (const h of hits) if (!out.includes(h.iso2)) out.push(h.iso2);
  return out;
}

function detectKind(q: string, countries: string[]): Kind {
  const s = q.toLowerCase();
  if (/compar|banding|versus|\bvs\b/.test(s) || countries.length >= 2) return "compare";
  if (/trend|tren|changed|change over|over time|berubah|perkembangan|evolusi|growth|pertumbuhan/.test(s)) return "trend";
  if (countries.length === 1 && /profile|profil|detail|institution|institusi|about .* research/.test(s)) return "detail";
  if (/who leads|which country leads|siapa|memimpin|top countr|leading/.test(s)) return "ranking";
  return "map";
}

function detectTopic(q: string): { en: string; label: string } | null {
  for (const [re, en] of TOPICS) {
    const m = re.exec(q);
    if (m) return { en, label: m[0] };
  }
  return null;
}

export function detectLang(q: string, uiLang: Lang): Lang {
  if (ID_WORDS.test(q)) return "id";
  if (/\b(where|who|how|compare|which|what)\b/i.test(q)) return "en";
  return uiLang;
}

const q = (s: string) => JSON.stringify(s);

export type FallbackAnswer = { lang: string; kind: Kind };

/** Returns OpenUI Lang for the question, or null when the topic cannot be recognised. */
export async function buildFallbackAnswer(question: string, uiLang: Lang): Promise<FallbackAnswer | null> {
  const lang = detectLang(question, uiLang);
  const countries = findCountries(question);
  const topic = detectTopic(question);
  if (!topic) return null;
  const kind = detectKind(question, countries);
  const id = lang === "id";

  if (kind === "compare" && countries.length >= 2) {
    const r = await executeResearchCompare({ countries: countries.slice(0, 4), search_terms: topic.en, language: lang });
    if (!r.data_ref) return null;
    const title = id ? "Perbandingan riset " + topic.label : "Comparison of " + topic.label + " research";
    return { kind, lang: langProgram(title, r.headline, "chart = CompareCountries(" + [q(r.data_ref), q(title), q(topic.label), q(lang)].join(", ") + ")") };
  }
  if (kind === "trend") {
    const r = await executeResearchTrend({ search_terms: topic.en, country: countries[0], language: lang });
    if (!r.data_ref) return null;
    const title = id ? "Tren riset " + topic.label : "Trend of " + topic.label + " research";
    return { kind, lang: langProgram(title, r.headline, "chart = TrendChart(" + [q(r.data_ref), q(title), q(topic.label), q(lang)].join(", ") + ")") };
  }
  if (kind === "detail" && countries.length === 1) {
    const r = await executeResearchCountryDetail({ country: countries[0], search_terms: topic.en, language: lang });
    if (!r.data_ref) return null;
    const title = id ? "Profil riset " + topic.label : topic.label + " research profile";
    return { kind, lang: langProgram(title, r.headline, "card = CountryDetail(" + [q(r.data_ref), q(title), q(topic.label), q(lang)].join(", ") + ")") };
  }
  const r = await executeResearchByCountry({ search_terms: topic.en, language: lang });
  if (!r.data_ref) return null;
  if (kind === "ranking") {
    const title = id ? "Negara teratas dalam riset " + topic.label : "Top countries in " + topic.label + " research";
    return { kind, lang: langProgram(title, r.headline, "chart = RankingChart(" + [q(r.data_ref), q(title), q(topic.label), q(lang)].join(", ") + ")") };
  }
  const title = id ? "Riset " + topic.label + " per negara" : topic.label[0].toUpperCase() + topic.label.slice(1) + " research by country";
  return { kind: "map", lang: langProgram(title, r.headline, "map = WorldMap(" + [q(r.data_ref), q(title), q(topic.label), q(lang)].join(", ") + ")") };
}

function langProgram(title: string, headline: string | null, componentLine: string): string {
  const lines = ["root = Col([title" + (headline ? ", intro" : "") + ", " + componentLine.split(" = ")[0] + "])", "title = Title(" + q(title) + ")"];
  if (headline) lines.push("intro = Text(" + q(headline) + ", " + q("sm") + ")");
  lines.push(componentLine);
  return lines.join("\n");
}
