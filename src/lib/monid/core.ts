/**
 * Monid core: HTTP calls (https://api.monid.ai, Bearer key), pinned endpoint chains, call receipts,
 * a spending guard and a small per-topic cache. Server-only.
 *
 * Monid is "the OpenRouter for agent tools": one key and one balance to discover, inspect and run
 * thousands of data endpoints. We picked our endpoints with POST /v1/discover + /v1/inspect and pin
 * them here (free first, cheapest paid as fallback), so every question has a predictable cost.
 * Each run also carries maxCost, so Monid refuses anything pricier than expected.
 */

const MONID_URL = "https://api.monid.ai";
const RUN_TIMEOUT_MS = 25_000;
/** Monid refuses a run whose price is above this (USD). */
const MAX_COST_USD = 0.002;

export type Endpoint = { provider: string; endpoint: string; priceUsd: number; timeoutMs?: number };

/** What one Monid call did: shown on the cards ("Monid receipt") and logged. */
export type Receipt = { endpoint: string; priceUsd: number; ms: number; ok: boolean; items: number };

export function monidConfigured(): boolean {
  return !!process.env.MONID_API_KEY;
}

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

// ── spending guard ──────────────────────────────────────────────────────────
// Paid endpoints are skipped (free ones still run) when this instance has spent its daily cap or
// the workspace balance is below a floor. Defaults: $0.10 per day per instance, $0.40 floor.

type Guard = { day: string; spent: number; balance: number | null; balanceAt: number };
const gg = globalThis as typeof globalThis & { __prdMonidGuard?: Guard };
const guard = (gg.__prdMonidGuard ??= { day: "", spent: 0, balance: null, balanceAt: 0 });

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

async function walletBalance(): Promise<number | null> {
  if (Date.now() - guard.balanceAt < 10 * 60 * 1000) return guard.balance;
  guard.balanceAt = Date.now();
  try {
    const r = await monidFetch("/v1/wallet/balance", { method: "GET" }, 5_000);
    const v = (r.body as { balance?: { value?: number } } | null)?.balance?.value;
    guard.balance = typeof v === "number" ? v : guard.balance;
  } catch {
    /* keep the last known value */
  }
  return guard.balance;
}

async function paidAllowed(price: number): Promise<boolean> {
  if (price <= 0) return true;
  if (guard.day !== today()) {
    guard.day = today();
    guard.spent = 0;
  }
  const cap = Number(process.env.MONID_DAILY_CAP_USD || 0.1);
  if (guard.spent + price > cap) return false;
  const floor = Number(process.env.MONID_MIN_BALANCE_USD || 0.4);
  const bal = await walletBalance();
  return bal === null || bal >= floor;
}

// ── runs ────────────────────────────────────────────────────────────────────

const TERMINAL = new Set(["COMPLETED", "FAILED", "BLOCKED", "STOPPED", "TIMED_OUT"]);

/** Runs one endpoint; polls async runs (202) until they finish or the time budget is used up. Null = failed or empty. */
async function runEndpoint(ep: Endpoint, input: Record<string, unknown>): Promise<unknown | null> {
  const started = Date.now();
  const budget = ep.timeoutMs ?? RUN_TIMEOUT_MS;
  const first = await monidFetch(
    "/v1/run",
    { method: "POST", body: JSON.stringify({ provider: ep.provider, endpoint: ep.endpoint, input, maxCost: MAX_COST_USD }) },
    budget,
  );
  let run = first.body as Record<string, unknown> | null;
  if (first.status === 202 && run && typeof run.runId === "string") {
    const runId = run.runId;
    while (Date.now() - started < budget) {
      await new Promise((r) => setTimeout(r, 1500));
      const poll = await monidFetch("/v1/runs/" + encodeURIComponent(runId), { method: "GET" }, 10_000);
      run = poll.body as Record<string, unknown> | null;
      if (run && TERMINAL.has(String(run.status))) break;
    }
  } else if (first.status >= 400 && first.status !== 404) {
    console.error("[monid] " + ep.provider + ep.endpoint + " HTTP " + first.status + " " + String((run as { message?: string } | null)?.message ?? "").slice(0, 120));
    return null;
  }
  if (!run) return null;
  const status = String(run.status ?? "");
  const providerStatus = Number((run.providerResponse as { httpStatus?: number } | undefined)?.httpStatus ?? 200);
  if (status !== "COMPLETED" || providerStatus >= 400) {
    if (providerStatus !== 404) console.error("[monid] " + ep.provider + ep.endpoint + " status=" + status + " provider=" + providerStatus);
    return null;
  }
  return run.output ?? null;
}

export type Step<T> = { ep: Endpoint; input: Record<string, unknown>; parse: (output: unknown) => T[] };

/**
 * Tries a pinned chain of endpoints in order (free first) and returns the first non-empty result,
 * with one receipt per endpoint actually called.
 */
export async function runChain<T>(steps: Step<T>[]): Promise<{ items: T[]; receipts: Receipt[] }> {
  const receipts: Receipt[] = [];
  for (const s of steps) {
    if (!(await paidAllowed(s.ep.priceUsd))) continue;
    const t0 = Date.now();
    let items: T[] = [];
    try {
      const out = await runEndpoint(s.ep, s.input);
      items = out == null ? [] : s.parse(out);
    } catch (e) {
      console.error("[monid] " + s.ep.provider + s.ep.endpoint + " failed: " + (e instanceof Error ? e.message : String(e)));
    }
    // Monid bills failed provider calls at 0; count the price only for successful paid calls.
    if (items.length && s.ep.priceUsd > 0) guard.spent += s.ep.priceUsd;
    receipts.push({ endpoint: s.ep.provider + s.ep.endpoint, priceUsd: items.length ? s.ep.priceUsd : 0, ms: Date.now() - t0, ok: items.length > 0, items: items.length });
    if (process.env.CHAT_DEBUG) console.log("[monid] " + s.ep.provider + s.ep.endpoint + " items=" + items.length + " ms=" + (Date.now() - t0));
    if (items.length) return { items, receipts };
  }
  return { items: [], receipts };
}

// ── cache ───────────────────────────────────────────────────────────────────

type Entry<V> = { at: number; ttl: number; value: V | null };
const gc = globalThis as typeof globalThis & { __prdMonidCache2?: Map<string, Entry<unknown>>; __prdMonidInflight2?: Map<string, Promise<unknown>> };
const cache = (gc.__prdMonidCache2 ??= new Map());
const inflight = (gc.__prdMonidInflight2 ??= new Map());

/** Per-key cache (~1 h for hits, 5 min for misses; ttlMs may depend on the value) with in-flight de-duplication. */
export async function cached<V>(
  key: string,
  load: () => Promise<V | null>,
  ttlMs: number | ((value: V) => number) = 60 * 60 * 1000,
): Promise<{ value: V | null; cached: boolean }> {
  const hit = cache.get(key) as Entry<V> | undefined;
  if (hit && Date.now() - hit.at < hit.ttl) return { value: hit.value, cached: true };
  const pending = inflight.get(key) as Promise<V | null> | undefined;
  if (pending) return { value: await pending, cached: false };
  const p = load()
    .catch((e) => {
      console.error("[monid] " + key + " failed: " + (e instanceof Error ? e.message : String(e)));
      return null;
    })
    .then((value) => {
      if (cache.size > 400) cache.delete(cache.keys().next().value as string);
      cache.set(key, { at: Date.now(), ttl: value == null ? 5 * 60 * 1000 : typeof ttlMs === "function" ? ttlMs(value) : ttlMs, value });
      inflight.delete(key);
      return value;
    });
  inflight.set(key, p);
  return { value: await p, cached: false };
}

export function normalizeTopic(topic: string): string {
  return topic.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 120);
}

/** Waits for a promise up to ms; returns undefined on timeout (the work keeps running and fills the cache). */
export async function within<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const t = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), ms);
  });
  try {
    return await Promise.race([p, t]);
  } finally {
    clearTimeout(timer);
  }
}
