/**
 * Minimal Monid HTTP client (https://api.monid.ai, Bearer key). Server-only.
 *
 * Monid is "the OpenRouter for agent tools": one key and one balance to discover, inspect and run
 * thousands of data endpoints. We pin two cheap endpoints (chosen with discover + inspect)
 * so the cost per question is predictable:
 *   - crawl4ai /google/news       (Google News search)  $0.00012 per call (fallback: litescrape /google/news, $0.00015)
 *   - sft /free/youtube/search    (YouTube search)      free (fallback: litescrape /youtube/search, $0.00015)
 * Results are cached in memory for ~1 hour per topic, so repeated questions cost nothing.
 *
 * Everything here fails soft: a missing key, a timeout, an error or an empty result returns null,
 * and the "Latest news" panel simply stays hidden.
 */

const MONID_URL = "https://api.monid.ai";
const TTL_MS = 60 * 60 * 1000;
const NEGATIVE_TTL_MS = 5 * 60 * 1000;
const RUN_TIMEOUT_MS = 25_000;

export type NewsItem = { title: string; url: string; source: string | null; date: string | null; snippet: string | null };
export type VideoItem = { title: string; url: string; channel: string | null; views: string | null; published: string | null; thumbnail: string | null };
export type LatestNews = {
  topic: string;
  news: NewsItem[];
  videos: VideoItem[];
  /** Monid endpoints that produced the data, for the "Powered by Monid" label / debugging. */
  sources: string[];
  cached: boolean;
};

type Endpoint = { provider: string; endpoint: string };

// Pinned after discover + inspect (Dec 16, 2026). Fallback only runs when the first returns nothing.
const NEWS_ENDPOINTS: Endpoint[] = [
  { provider: "crawl4ai", endpoint: "/google/news" }, // $0.00012 per call
  { provider: "litescrape", endpoint: "/google/news" }, // $0.00015 per call
];
const VIDEO_ENDPOINTS: Endpoint[] = [
  { provider: "sft", endpoint: "/free/youtube/search" }, // free (shared daily limit)
  { provider: "litescrape", endpoint: "/youtube/search" }, // $0.00015 per call
];

function newsInput(ep: Endpoint, topic: string): Record<string, unknown> {
  if (ep.provider === "crawl4ai") return { query: topic, limit: 10, lang: "en-US", country: "US" };
  return { q: topic, hl: "en", gl: "US", limit: 10 };
}
function videoInput(ep: Endpoint, topic: string): Record<string, unknown> {
  const q = /research|science|study/i.test(topic) ? topic : topic + " research";
  return ep.provider === "sft" ? { query: q, limit: 6 } : { search_query: q };
}

export function monidConfigured(): boolean {
  return !!process.env.MONID_API_KEY;
}

type RunResult = { ok: boolean; output: unknown; status: string };

async function monidFetch(path: string, init: RequestInit, timeoutMs: number): Promise<{ status: number; body: unknown }> {
  const key = process.env.MONID_API_KEY;
  if (!key) throw new Error("MONID_API_KEY missing");
  const res = await fetch(MONID_URL + path, {
    ...init,
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

const TERMINAL = new Set(["COMPLETED", "FAILED", "BLOCKED", "STOPPED", "TIMED_OUT"]);

/** Runs one endpoint; polls async runs (202) until they finish or the time budget is used up. */
async function runEndpoint(ep: Endpoint, input: Record<string, unknown>): Promise<RunResult> {
  const started = Date.now();
  const first = await monidFetch("/v1/run", { method: "POST", body: JSON.stringify({ provider: ep.provider, endpoint: ep.endpoint, input }) }, RUN_TIMEOUT_MS);
  let run = first.body as Record<string, unknown> | null;
  if (first.status === 202 && run && typeof run.runId === "string") {
    const runId = run.runId;
    while (Date.now() - started < RUN_TIMEOUT_MS) {
      await new Promise((r) => setTimeout(r, 1500));
      const poll = await monidFetch("/v1/runs/" + encodeURIComponent(runId), { method: "GET" }, 10_000);
      run = poll.body as Record<string, unknown> | null;
      if (run && TERMINAL.has(String(run.status))) break;
    }
  } else if (first.status >= 400 && first.status !== 404) {
    console.error("[monid] " + ep.provider + ep.endpoint + " HTTP " + first.status + " " + String((run as { message?: string } | null)?.message ?? "").slice(0, 120));
    return { ok: false, output: null, status: "HTTP_" + first.status };
  }
  if (!run) return { ok: false, output: null, status: "EMPTY" };
  const status = String(run.status ?? "");
  const providerStatus = Number((run.providerResponse as { httpStatus?: number } | undefined)?.httpStatus ?? 200);
  if (status !== "COMPLETED" || providerStatus >= 400) {
    console.error("[monid] " + ep.provider + ep.endpoint + " status=" + status + " provider=" + providerStatus);
    return { ok: false, output: null, status };
  }
  const cost = (run.billing as { actualCost?: { value?: number; unit?: string } } | undefined)?.actualCost;
  if (process.env.CHAT_DEBUG) console.log("[monid] " + ep.provider + ep.endpoint + " ok cost=" + JSON.stringify(cost ?? null));
  return { ok: true, output: run.output ?? null, status };
}

// ── tolerant parsing ─────────────────────────────────────────────────────────

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

function str(o: Obj, keys: string[]): string | null {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number") return String(v);
  }
  return null;
}

/** Finds arrays of result-like objects anywhere in the output (providers nest them differently). */
function collectArrays(v: unknown, depth = 0, out: Obj[][] = []): Obj[][] {
  if (depth > 5 || v == null) return out;
  if (Array.isArray(v)) {
    const objs = v.filter(isObj);
    if (objs.length) out.push(objs);
    for (const x of objs) collectArrays(x, depth + 1, out);
    return out;
  }
  if (isObj(v)) {
    // Some outputs are JSON strings.
    for (const x of Object.values(v)) {
      if (typeof x === "string" && /^\s*[\[{]/.test(x)) {
        try { collectArrays(JSON.parse(x), depth + 1, out); } catch { /* not JSON */ }
      } else collectArrays(x, depth + 1, out);
    }
  }
  return out;
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", lsquo: "\u2018", rsquo: "\u2019", ldquo: "\u201c", rdquo: "\u201d", ndash: "\u2013", mdash: "\u2014", hellip: "\u2026" };
export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&([a-z]+);/gi, (m, n: string) => NAMED[n.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}

function hostOf(url: string): string | null {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return null; }
}

function sourceName(o: Obj): string | null {
  const s = o.source;
  if (typeof s === "string" && s.trim()) return s.trim();
  if (isObj(s)) return str(s, ["name", "title"]);
  return str(o, ["source_name", "publisher", "domain", "media"]);
}

export function parseNews(output: unknown, limit = 5): NewsItem[] {
  const arrays = collectArrays(output);
  const items: NewsItem[] = [];
  const seen = new Set<string>();
  // Prefer arrays whose items look like news (title + link).
  for (const arr of arrays) {
    for (const o of arr) {
      const title = str(o, ["title", "headline", "name"]);
      const url = str(o, ["link", "url", "news_url", "article_url"]);
      if (!title || !url || !/^https?:\/\//.test(url) || seen.has(url)) continue;
      if (/youtube\.com|youtu\.be/.test(url)) continue;
      seen.add(url);
      const src = sourceName(o);
      items.push({
        title: decodeEntities(title),
        url,
        source: src ? decodeEntities(src).replace(/\s*\|$/, "") : hostOf(url),
        date: str(o, ["date", "published_at", "published", "published_date", "time", "timestamp", "iso_date", "datetime"]),
        snippet: str(o, ["snippet", "description", "summary"]),
      });
      if (items.length >= limit) return items;
    }
    if (items.length) return items;
  }
  return items;
}

function videoId(o: Obj): string | null {
  const id = str(o, ["video_id", "videoId", "id"]);
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

export function parseVideos(output: unknown, limit = 3): VideoItem[] {
  const items: VideoItem[] = [];
  const seen = new Set<string>();
  for (const arr of collectArrays(output)) {
    for (const o of arr) {
      const title = str(o, ["title", "name"]);
      let url = str(o, ["link", "url", "video_url"]);
      const id = videoId(o);
      if (!url && id) url = "https://www.youtube.com/watch?v=" + id;
      if (!title || !url || !/youtube\.com|youtu\.be/.test(url) || /\/shorts\//.test(url) || seen.has(url)) continue;
      seen.add(url);
      const thumb = o.thumbnail;
      items.push({
        title: decodeEntities(title),
        url,
        channel: typeof o.channel === "string" ? o.channel : isObj(o.channel) ? str(o.channel, ["name", "title"]) : str(o, ["channel_name", "author", "uploader"]),
        views: str(o, ["views", "view_count", "views_count", "viewCount"]),
        published: str(o, ["postedAt", "published_date", "published_time", "published", "published_at", "date", "upload_date"]),
        thumbnail: typeof o.thumbnailUrl === "string" ? o.thumbnailUrl : typeof thumb === "string" ? thumb : isObj(thumb) ? str(thumb, ["static", "url", "src"]) : id ? "https://i.ytimg.com/vi/" + id + "/mqdefault.jpg" : null,
      });
      if (items.length >= limit) return items;
    }
    if (items.length) return items;
  }
  return items;
}

/** Newest first when the dates parse; otherwise keeps the provider's order. */
function newestFirst(items: NewsItem[]): NewsItem[] {
  const t = (d: string | null) => (d ? new Date(d).getTime() : NaN);
  if (!items.every((i) => !Number.isNaN(t(i.date)))) return items;
  return [...items].sort((a, b) => t(b.date) - t(a.date));
}

// ── cache ────────────────────────────────────────────────────────────────────

type Entry = { at: number; value: LatestNews | null };
const g = globalThis as typeof globalThis & { __prdMonidCache?: Map<string, Entry>; __prdMonidInflight?: Map<string, Promise<LatestNews | null>> };
const cache = (g.__prdMonidCache ??= new Map());
const inflight = (g.__prdMonidInflight ??= new Map());

export function normalizeTopic(topic: string): string {
  return topic.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 120);
}

async function fetchLatest(topic: string): Promise<LatestNews | null> {
  const newsP = (async () => {
    for (const ep of NEWS_ENDPOINTS) {
      try {
        const r = await runEndpoint(ep, newsInput(ep, topic));
        if (!r.ok) continue;
        const items = parseNews(r.output, 5);
        if (items.length) return { items: newestFirst(items).slice(0, 5), source: ep.provider + ep.endpoint };
        if (process.env.CHAT_DEBUG) console.log("[monid] news shape: " + JSON.stringify(r.output).slice(0, 1500));
      } catch (e) {
        console.error("[monid] news failed: " + (e instanceof Error ? e.message : String(e)));
      }
    }
    return null;
  })();
  const videosP = (async () => {
    for (const ep of VIDEO_ENDPOINTS) {
      try {
        const r = await runEndpoint(ep, videoInput(ep, topic));
        if (!r.ok) continue;
        const items = parseVideos(r.output, 3);
        if (!items.length && process.env.CHAT_DEBUG) console.log("[monid] video shape: " + JSON.stringify(r.output).slice(0, 1500));
        return { items, source: ep.provider + ep.endpoint };
      } catch (e) {
        console.error("[monid] videos failed: " + (e instanceof Error ? e.message : String(e)));
      }
    }
    return null;
  })();
  const [n, v] = await Promise.all([newsP, videosP]);
  const news = n?.items ?? [];
  const videos = v?.items ?? [];
  if (!news.length && !videos.length) return null;
  const sources = [n?.items.length ? n.source : null, v?.items.length ? v.source : null].filter((s): s is string => !!s);
  return { topic, news, videos, sources, cached: false };
}

/** Latest news + popular videos about a topic via Monid, cached ~1 h. Null = nothing to show (panel hidden). */
export async function getLatestNews(rawTopic: string): Promise<LatestNews | null> {
  if (!monidConfigured()) return null;
  const topic = normalizeTopic(rawTopic);
  if (topic.length < 2) return null;
  const hit = cache.get(topic);
  if (hit && Date.now() - hit.at < (hit.value ? TTL_MS : NEGATIVE_TTL_MS)) return hit.value ? { ...hit.value, cached: true } : null;
  const pending = inflight.get(topic);
  if (pending) return pending;
  const p = fetchLatest(topic)
    .catch((e) => {
      console.error("[monid] latest failed: " + (e instanceof Error ? e.message : String(e)));
      return null;
    })
    .then((value) => {
      if (cache.size > 300) cache.delete(cache.keys().next().value as string);
      cache.set(topic, { at: Date.now(), value });
      inflight.delete(topic);
      return value;
    });
  inflight.set(topic, p);
  return p;
}
