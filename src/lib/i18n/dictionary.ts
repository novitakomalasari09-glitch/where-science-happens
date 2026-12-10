/**
 * Every UI string, in English and Indonesian. Server-safe (no React): the tool headlines are built
 * from here too. Read it in components through useI18n() (src/lib/i18n/context.tsx).
 *
 * Numbers arrive already formatted for the locale (see src/lib/format.ts); templates only place them.
 */
import type { Lang } from "./languages";

const en = {
  meta: {
    tagline: "World Research Map",
  },
  lang: {
    groupLabel: "Language",
    en: { short: "EN", long: "English" },
    id: { short: "ID", long: "Bahasa Indonesia" },
  },
  hero: {
    pill: "Generative UI · OpenAlex open data",
    titleLead: "Peta",
    titleAccent: "Riset Dunia",
    tagline: "World Research Map",
    lede: "Ask about any research topic — the answer appears as interactive maps and charts built from OpenAlex data.",
    globeHint: "Drag to spin",
    startersLabel: "Example questions",
    credit: "Made by Novita Komalasari & team",
    dataLabel: "Data:",
    license: "(CC0)",
  },
  starters: {
    map: { label: "Where…", prompt: "Where is renewable energy research done the most?" },
    ranking: { label: "Who leads…", prompt: "Who leads artificial intelligence research?" },
    trend: { label: "How has… changed", prompt: "How has climate change research in Indonesia changed?" },
    compare: { label: "Compare…", prompt: "Compare malaria research in Indonesia, Malaysia and Vietnam" },
  },
  chat: {
    composerPlaceholder: "Ask about research around the world…",
    preparing: "Preparing answer…",
  },
  timeline: {
    fetching: "Fetching OpenAlex data…",
    failed: "Could not fetch OpenAlex data",
    unavailable: "OpenAlex data unavailable",
    done: "OpenAlex data fetched",
    doneTrend: "OpenAlex trend fetched",
    openAccess: "open access",
    worldwide: "worldwide",
    papers: (n: string) => `${n} papers`,
  },
  chart: {
    kickerMap: "Map · OpenAlex",
    kickerRanking: "Ranking · OpenAlex",
    kickerTrend: "Trend · OpenAlex",
    loading: "Fetching data from OpenAlex…",
    loadingLabel: "Loading OpenAlex data",
    errorPrefix: "OpenAlex data could not be loaded:",
    errors: {
      invalid_ref: "the data reference is not valid.",
      timeout: "OpenAlex did not answer in time. Please try again.",
      rate_limited: "OpenAlex is limiting requests right now. Please try again shortly.",
      http: "OpenAlex returned an error.",
      network: "OpenAlex could not be reached.",
      invalid_response: "OpenAlex sent an unexpected answer.",
      unknown: "something went wrong.",
    },
    noData: "No papers match this search.",
    openAccessOnly: "Open access only",
    allAccess: "All access",
    worldwide: "Worldwide",
    papersUnit: "papers",
    stats: {
      totalPapers: "Total papers",
      knownCountry: "Known country",
      knownHint: (n: string) => `${n} papers`,
      countries: "Countries",
      countriesHint: "≥1 paper",
    },
    source: "Source:",
    retrieved: (date: string) => `, retrieved ${date}`,
    viewQuery: "view query",
    notes: {
      countryCoverage:
        "Country data is not available for every paper; counts only include papers whose author country is known.",
      knownShare: (share: string, total: string) => `Known country: ${share} of ${total} papers.`,
      multiCountry: "Papers with authors from several countries are counted once for each country.",
      recentIndexing: "OpenAlex is still indexing recent years, so their counts keep growing.",
      incompleteYear: (year: number) => `${year} is not over yet, so its count is incomplete and is left out of the growth figure.`,
    },
    selectedCountry: "Selected country",
    rank: "Rank",
    rankOf: (rank: number, total: string) => `${rank} of ${total} countries`,
    share: "Share",
    shareOfKnown: (share: string) => `${share} of papers with a known country`,
    details: (name: string) => `View details: ${name}`,
    /** Sent as the user's next message when "View details" is pressed. */
    detailsRequest: (name: string, iso2: string, topic: string, years: string) =>
      `Show research details for ${name} (${iso2}) on ${topic}, ${years}`,
  },
  map: {
    defaultTitle: "Research by country",
    aria: (title: string) => `Map of paper counts per country: ${title}`,
    dragHint: "Drag to move the map",
    tooltip: (count: string, rank: number) => `${count} papers · rank ${rank}`,
    noData: "No data",
    countryAria: (name: string, count: string) => `${name}: ${count} papers`,
    countryNoDataAria: (name: string) => `${name}: no data`,
    controls: "Map controls",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    reset: "Reset map view",
    legendTitle: "Papers (log scale)",
    legendAria: "Colour legend: number of papers, log scale",
    noCountryPapers: "No papers recorded for this country in this search.",
    tapHint: "Tap a country on the map or in the list to see its details.",
    top10: "Top 10 countries",
  },
  ranking: {
    defaultTitle: "Top countries",
    aria: (title: string) => `Bar chart, top 10 countries: ${title}`,
    hint: "Tap a bar to select a country.",
    rowAria: (rank: number, name: string, count: string, share: string) =>
      `${rank}. ${name}: ${count} papers, ${share} of known-country papers`,
    ofKnown: "of known",
    axis: "Papers",
  },
  trend: {
    defaultTitle: "Research over time",
    aria: (title: string) => `Line chart of papers per year: ${title}`,
    stats: {
      total: "Papers in range",
      growth: "Growth",
      growthHint: (from: number, to: number) => `${from} → ${to}, full years`,
      growthNone: "n/a",
      peak: "Peak year",
      peakHint: (count: string) => `${count} papers`,
    },
    incompleteYear: "incomplete year",
    legendSeries: "Papers per year",
    legendIncomplete: (year: number) => `${year}: incomplete year`,
    tooltipPapers: (count: string) => `${count} papers`,
    up: "up",
    down: "down",
  },
  headline: {
    countryNoData: "No papers match this search.",
    countryLead: (name: string, count: string) => `${name} leads with ${count} papers`,
    countryFollowers: (list: string[]) => `, followed by ${list.join(" and ")}`,
    trendNoData: "No papers match this search in this period.",
    trendPlace: (country: string | null) => (country ? `In ${country}` : "Worldwide"),
    trendChange: (place: string, verb: "grew" | "fell" | "flat", pct: string, from: number, to: number, a: string, b: string) =>
      verb === "flat"
        ? `${place}, papers on this topic stayed flat from ${from} to ${to} (${a} papers per year).`
        : `${place}, papers on this topic ${verb === "grew" ? "grew" : "fell"} ${pct} from ${from} to ${to} (${a} → ${b} papers per year).`,
    trendNoGrowth: (place: string, from: number, to: number, total: string) =>
      `${place}, ${total} papers on this topic were published from ${from} to ${to}.`,
    trendPeak: (year: number, count: string) => ` The peak was ${year} with ${count} papers.`,
    trendIncomplete: (year: number) => ` ${year} is still incomplete.`,
  },
};

export type Dictionary = typeof en;

const id: Dictionary = {
  meta: {
    tagline: "World Research Map",
  },
  lang: {
    groupLabel: "Bahasa",
    en: { short: "EN", long: "English" },
    id: { short: "ID", long: "Bahasa Indonesia" },
  },
  hero: {
    pill: "Generative UI · data terbuka OpenAlex",
    titleLead: "Peta",
    titleAccent: "Riset Dunia",
    tagline: "World Research Map",
    lede: "Tanyakan riset apa saja — jawabannya tampil sebagai peta dan grafik interaktif dari data OpenAlex.",
    globeHint: "Seret untuk memutar",
    startersLabel: "Contoh pertanyaan",
    credit: "Made by Novita Komalasari & team",
    dataLabel: "Data:",
    license: "(CC0)",
  },
  starters: {
    map: { label: "Di mana…", prompt: "Di mana riset energi terbarukan paling banyak dilakukan?" },
    ranking: { label: "Siapa memimpin…", prompt: "Siapa yang memimpin riset kecerdasan buatan?" },
    trend: { label: "Bagaimana tren…", prompt: "Bagaimana tren riset perubahan iklim di Indonesia?" },
    compare: { label: "Bandingkan…", prompt: "Bandingkan riset malaria Indonesia, Malaysia, dan Vietnam" },
  },
  chat: {
    composerPlaceholder: "Tanya tentang riset dunia…",
    preparing: "Menyiapkan jawaban…",
  },
  timeline: {
    fetching: "Mengambil data OpenAlex…",
    failed: "Gagal mengambil data OpenAlex",
    unavailable: "Data OpenAlex tidak dapat diambil",
    done: "Data OpenAlex diambil",
    doneTrend: "Tren OpenAlex diambil",
    openAccess: "akses terbuka",
    worldwide: "seluruh dunia",
    papers: (n: string) => `${n} paper`,
  },
  chart: {
    kickerMap: "Peta · OpenAlex",
    kickerRanking: "Peringkat · OpenAlex",
    kickerTrend: "Tren · OpenAlex",
    loading: "Mengambil data dari OpenAlex…",
    loadingLabel: "Memuat data OpenAlex",
    errorPrefix: "Data OpenAlex tidak dapat dimuat:",
    errors: {
      invalid_ref: "referensi data tidak valid.",
      timeout: "OpenAlex tidak menjawab tepat waktu. Silakan coba lagi.",
      rate_limited: "OpenAlex sedang membatasi permintaan. Coba lagi sebentar lagi.",
      http: "OpenAlex mengembalikan galat.",
      network: "OpenAlex tidak dapat dihubungi.",
      invalid_response: "Jawaban OpenAlex tidak terduga.",
      unknown: "terjadi kesalahan.",
    },
    noData: "Tidak ada paper yang cocok untuk pencarian ini.",
    openAccessOnly: "Akses terbuka saja",
    allAccess: "Semua akses",
    worldwide: "Seluruh dunia",
    papersUnit: "paper",
    stats: {
      totalPapers: "Total paper",
      knownCountry: "Negara diketahui",
      knownHint: (n: string) => `${n} paper`,
      countries: "Negara",
      countriesHint: "≥1 paper",
    },
    source: "Sumber:",
    retrieved: (date: string) => `, data diambil ${date}`,
    viewQuery: "lihat kueri",
    notes: {
      countryCoverage:
        "Data negara tidak tersedia untuk semua paper; hitungan hanya mencakup paper dengan negara penulis yang diketahui.",
      knownShare: (share: string, total: string) => `Negara diketahui: ${share} dari ${total} paper.`,
      multiCountry: "Paper dengan penulis dari beberapa negara dihitung untuk setiap negara.",
      recentIndexing: "OpenAlex masih mengindeks tahun-tahun terbaru, jadi angkanya masih bertambah.",
      incompleteYear: (year: number) =>
        `Tahun ${year} belum selesai, jadi angkanya belum lengkap dan tidak dihitung dalam pertumbuhan.`,
    },
    selectedCountry: "Negara terpilih",
    rank: "Peringkat",
    rankOf: (rank: number, total: string) => `${rank} dari ${total} negara`,
    share: "Pangsa",
    shareOfKnown: (share: string) => `${share} dari paper dengan negara diketahui`,
    details: (name: string) => `Lihat detail ${name}`,
    detailsRequest: (name: string, iso2: string, topic: string, years: string) =>
      `Tampilkan detail riset ${name} (${iso2}) untuk topik ${topic}, ${years}`,
  },
  map: {
    defaultTitle: "Peta riset per negara",
    aria: (title: string) => `Peta jumlah paper per negara: ${title}`,
    dragHint: "Seret untuk menggeser peta",
    tooltip: (count: string, rank: number) => `${count} paper · peringkat ${rank}`,
    noData: "Tidak ada data",
    countryAria: (name: string, count: string) => `${name}: ${count} paper`,
    countryNoDataAria: (name: string) => `${name}: tidak ada data`,
    controls: "Kontrol peta",
    zoomIn: "Perbesar peta",
    zoomOut: "Perkecil peta",
    reset: "Kembalikan tampilan peta",
    legendTitle: "Jumlah paper (skala log)",
    legendAria: "Legenda warna: jumlah paper, skala logaritmik",
    noCountryPapers: "Tidak ada paper tercatat untuk negara ini dalam pencarian ini.",
    tapHint: "Ketuk negara di peta atau di daftar untuk melihat detailnya.",
    top10: "10 negara teratas",
  },
  ranking: {
    defaultTitle: "Negara teratas",
    aria: (title: string) => `Diagram batang, 10 negara teratas: ${title}`,
    hint: "Ketuk batang untuk memilih negara.",
    rowAria: (rank: number, name: string, count: string, share: string) =>
      `${rank}. ${name}: ${count} paper, ${share} dari paper dengan negara diketahui`,
    ofKnown: "dari diketahui",
    axis: "Paper",
  },
  trend: {
    defaultTitle: "Riset dari tahun ke tahun",
    aria: (title: string) => `Grafik garis jumlah paper per tahun: ${title}`,
    stats: {
      total: "Paper dalam rentang",
      growth: "Pertumbuhan",
      growthHint: (from: number, to: number) => `${from} → ${to}, tahun penuh`,
      growthNone: "t/a",
      peak: "Tahun puncak",
      peakHint: (count: string) => `${count} paper`,
    },
    incompleteYear: "tahun belum lengkap",
    legendSeries: "Paper per tahun",
    legendIncomplete: (year: number) => `${year}: tahun belum lengkap`,
    tooltipPapers: (count: string) => `${count} paper`,
    up: "naik",
    down: "turun",
  },
  headline: {
    countryNoData: "Tidak ada paper yang cocok untuk pencarian ini.",
    countryLead: (name: string, count: string) => `${name} memimpin dengan ${count} paper`,
    countryFollowers: (list: string[]) => `, diikuti ${list.join(" dan ")}`,
    trendNoData: "Tidak ada paper yang cocok untuk pencarian ini dalam periode tersebut.",
    trendPlace: (country: string | null) => (country ? `Di ${country}` : "Di seluruh dunia"),
    trendChange: (place: string, verb: "grew" | "fell" | "flat", pct: string, from: number, to: number, a: string, b: string) =>
      verb === "flat"
        ? `${place}, jumlah paper tentang topik ini stabil dari ${from} ke ${to} (${a} paper per tahun).`
        : `${place}, jumlah paper tentang topik ini ${verb === "grew" ? "naik" : "turun"} ${pct} dari ${from} ke ${to} (${a} → ${b} paper per tahun).`,
    trendNoGrowth: (place: string, from: number, to: number, total: string) =>
      `${place}, ada ${total} paper tentang topik ini dari ${from} sampai ${to}.`,
    trendPeak: (year: number, count: string) => ` Puncaknya pada ${year} dengan ${count} paper.`,
    trendIncomplete: (year: number) => ` Data ${year} belum lengkap.`,
  },
};

export const dictionary: Record<Lang, Dictionary> = { en, id };

export function getDictionary(lang: Lang): Dictionary {
  return dictionary[lang];
}
