/**
 * Display-time language for topics and card titles that the model wrote in the question's language.
 * When the user flips the EN/ID toggle, already-generated cards are re-labelled:
 *  - a known topic ("renewable energy" / "energi terbarukan") is shown in the UI language;
 *  - a card/answer title built from a known pattern is rebuilt in the UI language.
 * Titles or topics we cannot recognise are left exactly as the model wrote them.
 */
import { COUNTRIES } from "@/lib/geo/countries";
import type { Lang } from "./languages";

/** [English, Indonesian] */
export const TOPIC_PAIRS: [string, string][] = [
  ["renewable energy", "energi terbarukan"],
  ["artificial intelligence", "kecerdasan buatan"],
  ["machine learning", "pembelajaran mesin"],
  ["deep learning", "pembelajaran mendalam"],
  ["climate change", "perubahan iklim"],
  ["global warming", "pemanasan global"],
  ["malaria", "malaria"],
  ["covid-19", "covid-19"],
  ["dengue", "demam berdarah"],
  ["tuberculosis", "tuberkulosis"],
  ["cancer", "kanker"],
  ["diabetes", "diabetes"],
  ["solar energy", "energi surya"],
  ["wind energy", "energi angin"],
  ["electric vehicle", "kendaraan listrik"],
  ["battery", "baterai"],
  ["quantum computing", "komputasi kuantum"],
  ["blockchain", "blockchain"],
  ["robotics", "robotika"],
  ["microplastics", "mikroplastik"],
  ["microplastic", "mikroplastik"],
  ["biodiversity", "keanekaragaman hayati"],
  ["deforestation", "deforestasi"],
  ["sustainability", "keberlanjutan"],
  ["food security", "ketahanan pangan"],
  ["mental health", "kesehatan mental"],
  ["vaccine", "vaksin"],
  ["obesity", "obesitas"],
  ["stunting", "stunting"],
  ["education", "pendidikan"],
  ["poverty", "kemiskinan"],
];

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Known topic in the requested language, or the original text when the topic is not in the list. */
export function localizeTopic(topic: string | null | undefined, lang: Lang): string {
  const raw = (topic ?? "").trim();
  if (!raw) return raw;
  const n = norm(raw);
  for (const [en, id] of TOPIC_PAIRS) {
    if (n === en || n === id) return lang === "id" ? id : en;
  }
  return raw;
}

function cap(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

type Kind = "map" | "ranking" | "trend" | "detail" | "compare";

// Patterns are matched against a title whose topic has been replaced by "{t}".
const PATTERNS: Record<Kind, RegExp[]> = {
  map: [
    /^\{t\} research by country$/,
    /^where \{t\} research happens$/,
    /^where \{t\} research is done( the most)?$/,
    /^riset \{t\} per negara$/,
    /^peta riset \{t\}( per negara)?$/,
    /^di mana riset \{t\}( dilakukan)?( paling banyak)?$/,
  ],
  ranking: [
    /^top countries in \{t\} research$/,
    /^who leads \{t\} research\??$/,
    /^leading countries in \{t\} research$/,
    /^negara teratas dalam riset \{t\}$/,
    /^siapa (yang )?memimpin riset \{t\}\??$/,
    /^negara teratas riset \{t\}$/,
  ],
  trend: [
    /^trend of \{t\} research$/,
    /^\{t\} research over time$/,
    /^tren riset \{t\}$/,
    /^perkembangan riset \{t\}$/,
    /^riset \{t\} dari tahun ke tahun$/,
  ],
  detail: [
    /^\{t\} research profile$/,
    /^profil riset \{t\}$/,
  ],
  compare: [
    /^comparison of \{t\} research$/,
    /^\{t\} research compared$/,
    /^perbandingan riset \{t\}$/,
  ],
};

function build(kind: Kind, topic: string, lang: Lang): string {
  if (lang === "id") {
    switch (kind) {
      case "map": return "Riset " + topic + " per negara";
      case "ranking": return "Negara teratas dalam riset " + topic;
      case "trend": return "Tren riset " + topic;
      case "detail": return "Profil riset " + topic;
      case "compare": return "Perbandingan riset " + topic;
    }
  }
  switch (kind) {
    case "map": return cap(topic) + " research by country";
    case "ranking": return "Top countries in " + topic + " research";
    case "trend": return "Trend of " + topic + " research";
    case "detail": return cap(topic) + " research profile";
    case "compare": return "Comparison of " + topic + " research";
  }
}

/**
 * Rebuild a model-written title in the UI language when it follows a known pattern and its topic is
 * a known topic. Otherwise return the title unchanged.
 */
export function localizeTitle(
  kind: Kind,
  title: string | null | undefined,
  topic: string | null | undefined,
  lang: Lang,
  fallback: string,
): string {
  const raw = (title ?? "").trim();
  if (!raw) return fallback;
  const candidates = [topic, ...TOPIC_PAIRS.flat()].filter((x): x is string => !!x && !!x.trim());
  const lower = raw.toLowerCase();
  for (const cand of candidates) {
    const c = norm(cand);
    const idx = lower.indexOf(c);
    if (idx < 0) continue;
    const pair = TOPIC_PAIRS.find(([en, id]) => en === c || id === c);
    if (!pair) continue;
    const masked = norm(lower.slice(0, idx) + "{t}" + lower.slice(idx + c.length));
    if (PATTERNS[kind].some((re) => re.test(masked))) {
      return build(kind, lang === "id" ? pair[1] : pair[0], lang);
    }
  }
  return raw;
}

// ── Assistant headline sentence ("China leads with 52,656 papers, followed by …") ──

const normName = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
const NAME_TO_ISO = new Map<string, string>();
for (const c of Object.values(COUNTRIES)) {
  NAME_TO_ISO.set(normName(c.en), c.alpha2);
  NAME_TO_ISO.set(normName(c.id), c.alpha2);
}

function swapNumber(s: string, lang: Lang): string {
  // en "52,656" -> id "52.656"; en "35.4%" -> id "35,4%"; and the reverse.
  if (lang === "id") return s.replace(/(\d),(?=\d{3}\b)/g, "$1.").replace(/(\d)\.(?=\d{1,2}%)/g, "$1,");
  return s.replace(/(\d)\.(?=\d{3}\b)/g, "$1,").replace(/(\d),(?=\d{1,2}%)/g, "$1.");
}

function localName(name: string, lang: Lang): string | null {
  const iso = NAME_TO_ISO.get(normName(name));
  return iso ? COUNTRIES[iso][lang] : null;
}

/**
 * Rewrite the well-known headline "X leads with N papers, followed by Y (N) and Z (N)." (English or
 * Indonesian) into the UI language, with localised country names and number formats.
 * Any other sentence is returned unchanged.
 */
export function localizeHeadline(text: string, lang: Lang): string {
  const raw = text.trim();
  const m =
    /^(.+?) leads with ([\d.,]+) papers(?:, followed by (.+))?\.$/.exec(raw) ||
    /^(.+?) memimpin dengan ([\d.,]+) paper(?:, diikuti (.+))?\.$/.exec(raw);
  if (!m) return localizeTrendHeadline(text, lang);
  const lead = localName(m[1], lang);
  if (!lead) return text;
  const parts: string[] = [];
  if (m[3]) {
    for (const piece of m[3].split(/ and | dan /)) {
      const f = /^(.+?) \(([\d.,]+)\)$/.exec(piece.trim());
      if (!f) return text;
      const n = localName(f[1], lang);
      if (!n) return text;
      parts.push(n + " (" + swapNumber(f[2], lang) + ")");
    }
  }
  const count = swapNumber(m[2], lang);
  if (lang === "id") {
    return lead + " memimpin dengan " + count + " paper" + (parts.length ? ", diikuti " + parts.join(" dan ") : "") + ".";
  }
  return lead + " leads with " + count + " papers" + (parts.length ? ", followed by " + parts.join(" and ") : "") + ".";
}

const SMALL_BASE = 50;

function parseCount(s: string): number {
  return Number(s.replace(/[.,](?=\d{3}\b)/g, ""));
}

/** Place in a trend sentence ("In Indonesia" / "Di Indonesia" / "Worldwide") in the UI language. */
function localPlace(place: string, lang: Lang): string {
  const p = place.trim();
  if (/^(worldwide|di seluruh dunia)$/i.test(p)) return lang === "id" ? "Di seluruh dunia" : "Worldwide";
  const name = p.replace(/^(in|di)\s+/i, "");
  const iso = NAME_TO_ISO.get(normName(name));
  if (!iso) return p;
  return (lang === "id" ? "Di " : "In ") + COUNTRIES[iso][lang];
}

function localizeTrendTail(tail: string, lang: Lang): string {
  let out = tail;
  const peak = /\s*(?:The peak was|Puncaknya pada) (\d{4}) (?:with|dengan) ([\d.,]+) papers?\./.exec(out);
  if (peak) {
    const rep = lang === "id"
      ? " Puncaknya pada " + peak[1] + " dengan " + swapNumber(peak[2], "id") + " paper."
      : " The peak was " + peak[1] + " with " + swapNumber(peak[2], "en") + " papers.";
    out = out.replace(peak[0], rep);
  }
  const inc = /\s*(?:(\d{4}) is still incomplete\.|Data (\d{4}) belum lengkap\.)/.exec(out);
  if (inc) {
    const y = inc[1] || inc[2];
    out = out.replace(inc[0], lang === "id" ? " Data " + y + " belum lengkap." : " " + y + " is still incomplete.");
  }
  return out;
}

/**
 * Trend headline, e.g. "Di Indonesia, jumlah paper tentang topik ini naik 61.184,2% dari 2011 ke 2025
 * (19 → 11.644 paper per tahun)." Rewrite into the UI language. When the first year is a tiny base
 * (fewer than 50 papers) the huge percentage is dropped and the sentence leads with the counts.
 */
function localizeTrendHeadline(text: string, lang: Lang): string {
  const raw = text.trim();
  const m =
    /^(.+?), papers on this topic (grew|fell) ([\d.,]+%) from (\d{4}) to (\d{4}) \(([\d.,]+) → ([\d.,]+) papers per year\)\.(.*)$/.exec(raw) ||
    /^(.+?), jumlah paper tentang topik ini (naik|turun) ([\d.,]+%) dari (\d{4}) ke (\d{4}) \(([\d.,]+) → ([\d.,]+) paper per tahun\)\.(.*)$/.exec(raw);
  if (!m) return text;
  const place = localPlace(m[1], lang);
  const grew = m[2] === "grew" || m[2] === "naik";
  const a = swapNumber(m[6], lang);
  const b = swapNumber(m[7], lang);
  const pct = swapNumber(m[3], lang);
  const tiny = parseCount(m[6]) < SMALL_BASE;
  let main: string;
  if (lang === "id") {
    main = tiny
      ? place + ", jumlah paper tentang topik ini " + (grew ? "naik" : "turun") + " dari " + a + " paper pada " + m[4] + " menjadi " + b + " paper pada " + m[5] + " (basis awal kecil)."
      : place + ", jumlah paper tentang topik ini " + (grew ? "naik" : "turun") + " " + pct + " dari " + m[4] + " ke " + m[5] + " (" + a + " → " + b + " paper per tahun).";
  } else {
    main = tiny
      ? place + ", papers on this topic " + (grew ? "grew" : "fell") + " from " + a + " in " + m[4] + " to " + b + " in " + m[5] + " (small starting base)."
      : place + ", papers on this topic " + (grew ? "grew" : "fell") + " " + pct + " from " + m[4] + " to " + m[5] + " (" + a + " → " + b + " papers per year).";
  }
  return main + localizeTrendTail(m[8], lang);
}

/** Title outside the cards (the answer heading): try every card kind's title patterns. */
export function localizeAnyTitle(text: string, lang: Lang): string {
  for (const kind of ["map", "ranking", "trend", "detail", "compare"] as Kind[]) {
    const out = localizeTitle(kind, text, null, lang, text);
    if (out !== text.trim()) return out;
  }
  return text;
}

// ── OpenAlex fields of science (country detail "Top fields") ──

const FIELD_ID: Record<string, string> = {
  "Agricultural and Biological Sciences": "Ilmu Pertanian dan Biologi",
  "Arts and Humanities": "Seni dan Humaniora",
  "Biochemistry, Genetics and Molecular Biology": "Biokimia, Genetika, dan Biologi Molekuler",
  "Business, Management and Accounting": "Bisnis, Manajemen, dan Akuntansi",
  "Chemical Engineering": "Teknik Kimia",
  Chemistry: "Kimia",
  "Computer Science": "Ilmu Komputer",
  "Decision Sciences": "Ilmu Keputusan",
  "Earth and Planetary Sciences": "Ilmu Bumi dan Planet",
  "Economics, Econometrics and Finance": "Ekonomi, Ekonometrika, dan Keuangan",
  Energy: "Energi",
  Engineering: "Teknik",
  "Environmental Science": "Ilmu Lingkungan",
  "Immunology and Microbiology": "Imunologi dan Mikrobiologi",
  "Materials Science": "Ilmu Material",
  Mathematics: "Matematika",
  Medicine: "Kedokteran",
  Neuroscience: "Ilmu Saraf",
  Nursing: "Keperawatan",
  "Pharmacology, Toxicology and Pharmaceutics": "Farmakologi, Toksikologi, dan Farmasi",
  "Physics and Astronomy": "Fisika dan Astronomi",
  Psychology: "Psikologi",
  "Social Sciences": "Ilmu Sosial",
  Veterinary: "Kedokteran Hewan",
  Dentistry: "Kedokteran Gigi",
  "Health Professions": "Profesi Kesehatan",
};

/** OpenAlex field name in the UI language (OpenAlex only gives English names). */
export function localizeField(name: string, lang: Lang): string {
  if (lang !== "id") return name;
  return FIELD_ID[name.trim()] ?? name;
}
