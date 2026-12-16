/**
 * The app's live web layer, all through Monid (see core.ts):
 *
 *   Latest news      crawl4ai /google/news ($0.00012)  -> fallback litescrape /google/news ($0.00015)
 *   Popular videos   sft /free/youtube/search (free)    -> fallback litescrape /youtube/search ($0.00015)
 *   Reddit threads   sft /free/reddit/search (free)     -> fallback litescrape /reddit/search ($0.00015)
 *   X posts          sft /free/x/search (free)
 *   Country news     crawl4ai /google/news with "<topic> <country>" ($0.00012)
 *
 * Results are cached ~1 h per topic (memory here + CDN on the API routes). Everything fails soft:
 * null means "nothing to show" and the panel hides itself.
 */
import { countryName } from "@/lib/geo/countries";

import { cached, monidConfigured, normalizeTopic, runChain, type Endpoint, type Receipt } from "./core";
import { filterRelevant, subredditAboutTopic } from "./relevance";
import { newestFirst, parseNews, parseReddit, parseVideos, parseXPosts, type NewsItem, type RedditThread, type VideoItem, type XPost } from "./parse";

export { monidConfigured, normalizeTopic, type Receipt };
export type { NewsItem, RedditThread, VideoItem, XPost };

const EP = {
  crawl4aiNews: { provider: "crawl4ai", endpoint: "/google/news", priceUsd: 0.00012 },
  litescrapeNews: { provider: "litescrape", endpoint: "/google/news", priceUsd: 0.00015 },
  sftYoutube: { provider: "sft", endpoint: "/free/youtube/search", priceUsd: 0 },
  litescrapeYoutube: { provider: "litescrape", endpoint: "/youtube/search", priceUsd: 0.00015 },
  sftReddit: { provider: "sft", endpoint: "/free/reddit/search", priceUsd: 0 },
  litescrapeReddit: { provider: "litescrape", endpoint: "/reddit/search", priceUsd: 0.00015 },
  sftX: { provider: "sft", endpoint: "/free/x/search", priceUsd: 0, timeoutMs: 45_000 },
} satisfies Record<string, Endpoint>;

/** "fisheries" -> "fisheries research" for video/X searches, so results lean to science, not hobbies. */
function sciencey(topic: string): string {
  return /research|science|study|studies/i.test(topic) ? topic : topic + " research";
}

// ── latest news (+ videos) ───────────────────────────────────────────────────

export type LatestNews = {
  topic: string;
  /** ISO2 when this is a country drill-down (news only). */
  country: string | null;
  news: NewsItem[];
  videos: VideoItem[];
  /** Monid endpoints that produced the data. */
  sources: string[];
  receipts: Receipt[];
  cached: boolean;
};

async function loadNews(topic: string, country: string | null): Promise<LatestNews | null> {
  const q = country ? topic + " " + countryName(country, "en") : topic;
  const newsP = runChain<NewsItem>([
    { ep: EP.crawl4aiNews, input: { query: q, limit: 10, lang: "en-US", country: "US" }, parse: (o) => parseNews(o, 10) },
    { ep: EP.litescrapeNews, input: { q, hl: "en", gl: "US", limit: 10 }, parse: (o) => parseNews(o, 10) },
  ]);
  const videosP = country
    ? Promise.resolve({ items: [] as VideoItem[], receipts: [] as Receipt[] })
    : runChain<VideoItem>([
        { ep: EP.sftYoutube, input: { query: sciencey(topic), limit: 6 }, parse: (o) => parseVideos(o, 6) },
        { ep: EP.litescrapeYoutube, input: { q: sciencey(topic), type: "video" }, parse: (o) => parseVideos(o, 6) },
      ]);
  const [n, v] = await Promise.all([newsP, videosP]);
  // Relevance: keep only items clearly about the topic (drops e.g. a basketball team named after it).
  const relevantNews = filterRelevant(topic, n.items, (i) => [i.title, i.snippet ?? ""]);
  const news = newestFirst(relevantNews).slice(0, country ? 4 : 5);
  const videos = filterRelevant(topic, v.items, (i) => [i.title, i.channel ?? ""]).slice(0, 3);
  if (!news.length && !videos.length) return null;
  const receipts = [...n.receipts, ...v.receipts];
  return { topic, country, news, videos, sources: receipts.filter((r) => r.ok).map((r) => r.endpoint), receipts, cached: false };
}

/** Latest news (+ popular videos) about a topic, or local news for a country drill-down. */
export async function getLatestNews(rawTopic: string, rawCountry?: string | null): Promise<LatestNews | null> {
  if (!monidConfigured()) return null;
  const topic = normalizeTopic(rawTopic);
  const country = rawCountry && /^[A-Za-z]{2}$/.test(rawCountry) ? rawCountry.toUpperCase() : null;
  if (topic.length < 2) return null;
  const r = await cached("news2|" + topic + "|" + (country ?? ""), () => loadNews(topic, country));
  return r.value ? { ...r.value, cached: r.cached } : null;
}

// ── discussion pulse (Reddit + X) ────────────────────────────────────────────

export type DiscussionPulse = {
  topic: string;
  reddit: RedditThread[];
  /** Subreddits by number of matching threads, most first. */
  communities: { name: string; threads: number }[];
  x: XPost[];
  totals: { threads: number; posts: number; xLikes: number; xReposts: number; xViews: number };
  sources: string[];
  receipts: Receipt[];
  cached: boolean;
};

async function loadPulse(topic: string): Promise<DiscussionPulse | null> {
  const redditP = runChain<RedditThread>([
    { ep: EP.sftReddit, input: { query: topic, limit: 10, postedWithin: "this-month" }, parse: (o) => parseReddit(o, 10) },
    { ep: EP.sftReddit, input: { query: topic, limit: 10, postedWithin: "this-year" }, parse: (o) => parseReddit(o, 10) },
    { ep: EP.litescrapeReddit, input: { q: topic, sort: "relevance", time: "month", limit: 10 }, parse: (o) => parseReddit(o, 10) },
  ]);
  const xP = runChain<XPost>([{ ep: EP.sftX, input: { query: sciencey(topic), limit: 10 }, parse: (o) => parseXPosts(o, 10) }]);
  const [r0, x0] = await Promise.all([redditP, xP]);
  // Relevance: threads/posts must be about the topic and not about games, crafts or sports look-alikes.
  const r = { ...r0, items: filterRelevant(topic, r0.items, (t) => [t.title, t.subreddit ? "r/" + t.subreddit : ""]) };
  const x = { ...x0, items: filterRelevant(topic, x0.items, (p) => [p.text]) };
  if (!r.items.length && !x.items.length) return null;
  const counts = new Map<string, number>();
  for (const t of r.items) if (t.subreddit && subredditAboutTopic(topic, t.subreddit)) counts.set(t.subreddit, (counts.get(t.subreddit) ?? 0) + 1);
  const communities = [...counts.entries()].map(([name, threads]) => ({ name, threads })).sort((a, b) => b.threads - a.threads);
  // Most-engaged X posts first.
  const xs = [...x.items].sort((a, b) => (b.likes ?? 0) + 2 * (b.reposts ?? 0) - ((a.likes ?? 0) + 2 * (a.reposts ?? 0)));
  const sum = (f: (p: XPost) => number | null) => xs.reduce((s, p) => s + (f(p) ?? 0), 0);
  const receipts = [...r.receipts, ...x.receipts];
  return {
    topic,
    reddit: r.items.slice(0, 6),
    communities: communities.slice(0, 6),
    x: xs.slice(0, 4),
    totals: { threads: r.items.length, posts: xs.length, xLikes: sum((p) => p.likes), xReposts: sum((p) => p.reposts), xViews: sum((p) => p.views) },
    sources: receipts.filter((rc) => rc.ok).map((rc) => rc.endpoint),
    receipts,
    cached: false,
  };
}

/** Who is talking about the topic right now: Reddit threads and communities, and the most-engaged X posts. */
export async function getDiscussionPulse(rawTopic: string): Promise<DiscussionPulse | null> {
  if (!monidConfigured()) return null;
  const topic = normalizeTopic(rawTopic);
  if (topic.length < 2) return null;
  // A partial result (X timed out) is kept only 10 min so the next visitor gets the full card.
  const r = await cached("pulse2|" + topic, () => loadPulse(topic), (v) => (v.receipts.every((rc) => rc.ok) ? 60 * 60 * 1000 : 10 * 60 * 1000));
  return r.value ? { ...r.value, cached: r.cached } : null;
}
