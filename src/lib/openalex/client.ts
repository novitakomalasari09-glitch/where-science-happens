/**
 * Minimal OpenAlex fetch wrapper (server only).
 *
 * - Sends OPENALEX_API_KEY as an `Authorization: Bearer` header when set; keyless otherwise.
 *   The key never goes into a URL and is never logged.
 * - In-memory cache keyed by URL, TTL 24 hours, with in-flight de-duplication.
 * - 15 s timeout; one retry on 429 honouring Retry-After (capped at 3 s).
 */

if (typeof window !== "undefined") {
  throw new Error("src/lib/openalex is server-only: it reads OPENALEX_API_KEY.");
}

export const OPENALEX_BASE_URL = "https://api.openalex.org";
const TTL_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 15_000;
const MAX_RETRY_WAIT_MS = 3_000;
const MAX_CACHE_ENTRIES = 300;
const USER_AGENT = "where-science-happens/0.1 (+https://openalex.org)";

export type OpenAlexErrorKind = "timeout" | "rate_limited" | "http" | "network" | "invalid_response";

export class OpenAlexError extends Error {
  readonly kind: OpenAlexErrorKind;
  readonly status?: number;

  constructor(kind: OpenAlexErrorKind, message: string, status?: number) {
    super(message);
    this.name = "OpenAlexError";
    this.kind = kind;
    this.status = status;
  }
}

export type OpenAlexResult<T> = {
  data: T;
  /** ISO time when OpenAlex answered (not when the cache was read). */
  fetchedAt: string;
  /** Public URL of the request; never contains a key. */
  url: string;
  fromCache: boolean;
};

type CacheEntry = { data: unknown; fetchedAt: string; expiresAt: number };

// Kept on globalThis so dev-server hot reloads don't drop it.
const store = globalThis as typeof globalThis & {
  __openalexCache?: Map<string, CacheEntry>;
  __openalexInflight?: Map<string, Promise<CacheEntry>>;
};
const cache = (store.__openalexCache ??= new Map());
const inflight = (store.__openalexInflight ??= new Map());

/** Builds the public URL for a path such as `/works?filter=...`. */
export function openAlexUrl(pathAndQuery: string): string {
  return `${OPENALEX_BASE_URL}${pathAndQuery.startsWith("/") ? "" : "/"}${pathAndQuery}`;
}

export async function openAlexGet<T>(pathAndQuery: string, signal?: AbortSignal): Promise<OpenAlexResult<T>> {
  const url = openAlexUrl(pathAndQuery);
  const now = Date.now();

  const hit = cache.get(url);
  if (hit && hit.expiresAt > now) {
    return { data: hit.data as T, fetchedAt: hit.fetchedAt, url, fromCache: true };
  }
  if (hit) cache.delete(url);

  let pending = inflight.get(url);
  if (!pending) {
    pending = fetchWithRetry(url, signal).finally(() => inflight.delete(url));
    inflight.set(url, pending);
  }
  const entry = await pending;

  cache.set(url, entry);
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
  return { data: entry.data as T, fetchedAt: entry.fetchedAt, url, fromCache: false };
}

async function fetchWithRetry(url: string, signal?: AbortSignal): Promise<CacheEntry> {
  let res = await fetchOnce(url, signal);
  if (res.status === 429) {
    await sleep(retryAfterMs(res.headers.get("retry-after")), signal);
    res = await fetchOnce(url, signal);
  }

  if (res.status === 429) {
    throw new OpenAlexError("rate_limited", "OpenAlex membatasi permintaan (HTTP 429). Coba lagi sebentar lagi.", 429);
  }
  if (!res.ok) {
    const detail = await readErrorDetail(res);
    throw new OpenAlexError("http", `OpenAlex menjawab HTTP ${res.status}${detail ? `: ${detail}` : ""}`, res.status);
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new OpenAlexError("invalid_response", "Jawaban OpenAlex bukan JSON yang valid.", res.status);
  }
  return { data, fetchedAt: new Date().toISOString(), expiresAt: Date.now() + TTL_MS };
}

async function fetchOnce(url: string, signal?: AbortSignal): Promise<Response> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const headers: Record<string, string> = { Accept: "application/json", "User-Agent": USER_AGENT };
  const key = process.env.OPENALEX_API_KEY?.trim();
  if (key) headers.Authorization = `Bearer ${key}`;

  try {
    return await fetch(url, {
      headers,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      cache: "no-store",
    });
  } catch (error) {
    if (timeout.aborted) {
      throw new OpenAlexError("timeout", `OpenAlex tidak menjawab dalam ${TIMEOUT_MS / 1000} detik.`);
    }
    if (signal?.aborted) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    throw new OpenAlexError("network", `Gagal menghubungi OpenAlex (${reason}).`);
  }
}

function retryAfterMs(header: string | null): number {
  if (!header) return 1000;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.min(Math.max(seconds * 1000, 0), MAX_RETRY_WAIT_MS);
  const date = Date.parse(header);
  if (Number.isFinite(date)) return Math.min(Math.max(date - Date.now(), 0), MAX_RETRY_WAIT_MS);
  return 1000;
}

async function readErrorDetail(res: Response): Promise<string> {
  try {
    const text = (await res.text()).slice(0, 500);
    try {
      const json = JSON.parse(text) as { message?: unknown; error?: unknown };
      const msg = json.message ?? json.error;
      if (typeof msg === "string") return msg.slice(0, 200);
    } catch {
      // not JSON
    }
    return text.replace(/\s+/g, " ").trim().slice(0, 200);
  } catch {
    return "";
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}
