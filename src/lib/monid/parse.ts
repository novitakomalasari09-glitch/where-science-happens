/** Tolerant parsers for Monid endpoint outputs (providers nest results differently). */

export type NewsItem = { title: string; url: string; source: string | null; date: string | null; snippet: string | null };
export type VideoItem = { title: string; url: string; channel: string | null; views: string | null; published: string | null; thumbnail: string | null };
export type RedditThread = { title: string; url: string; subreddit: string | null; likes: number | null; comments: number | null };
export type XPost = { text: string; url: string; author: string | null; handle: string | null; likes: number | null; reposts: number | null; views: number | null; postedAt: string | null };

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
export function newestFirst(items: NewsItem[]): NewsItem[] {
  const t = (d: string | null) => (d ? new Date(d).getTime() : NaN);
  if (!items.every((i) => !Number.isNaN(t(i.date)))) return items;
  return [...items].sort((a, b) => t(b.date) - t(a.date));
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function parseReddit(output: unknown, limit = 10): RedditThread[] {
  const items: RedditThread[] = [];
  const seen = new Set<string>();
  for (const arr of collectArrays(output)) {
    for (const o of arr) {
      const title = str(o, ["title"]);
      let url = str(o, ["url", "permalink", "link"]);
      if (url && url.startsWith("/r/")) url = "https://www.reddit.com" + url;
      if (!title || !url || !/reddit\.com|redd\.it/.test(url) || seen.has(url)) continue;
      seen.add(url);
      const sub = str(o, ["subreddit", "subreddit_name", "community"]);
      items.push({
        title: decodeEntities(title),
        url,
        subreddit: sub ? sub.replace(/^r\//, "") : (/reddit\.com\/r\/([^/]+)/.exec(url)?.[1] ?? null),
        likes: num(o.likes) ?? num(o.score) ?? num(o.ups),
        comments: num(o.comments) ?? num(o.num_comments),
      });
      if (items.length >= limit) return items;
    }
    if (items.length) return items;
  }
  return items;
}

export function parseXPosts(output: unknown, limit = 10): XPost[] {
  const items: XPost[] = [];
  const seen = new Set<string>();
  for (const arr of collectArrays(output)) {
    for (const o of arr) {
      const text = str(o, ["text", "full_text", "content"]);
      const url = str(o, ["url", "link"]);
      if (!text || !url || !/(x|twitter)\.com\//.test(url) || seen.has(url)) continue;
      seen.add(url);
      const a = isObj(o.author) ? o.author : null;
      items.push({
        text: decodeEntities(text).replace(/\s*https:\/\/t\.co\/\S+/g, "").trim(),
        url,
        author: a ? str(a, ["displayName", "name"]) : str(o, ["author_name"]),
        handle: a ? str(a, ["handle", "username"]) : str(o, ["username", "handle"]),
        likes: num(o.likes),
        reposts: num(o.reposts) ?? num(o.retweets),
        views: num(o.views),
        postedAt: str(o, ["postedAt", "created_at", "date"]),
      });
      if (items.length >= limit) return items;
    }
    if (items.length) return items;
  }
  return items;
}
