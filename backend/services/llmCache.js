/**
 * In-memory LLM response cache + request de-duplication.
 *
 * Why: every AI endpoint in the CRM hits Groq. Identical requests (same prompt,
 * same settings) are common — re-generating an AI summary or re-running the same
 * "suggest replies" call costs seconds and rate-limit quota. This cache:
 *
 *   - Serves repeated identical requests instantly (TTL-based).
 *   - Coalesces concurrent identical requests into ONE upstream call.
 *   - LRU-bounded so memory never grows unbounded.
 *   - Skips caching "soft failures" (fallback messages) and empty responses.
 *
 * Tuning via env:
 *   LLM_CACHE_TTL_MS     TTL in ms (default 10 min; 0 disables caching)
 *   LLM_CACHE_MAX_ENTRIES max entries (default 200)
 *   LLM_CACHE_DISABLED   "true" to turn off entirely
 */

const DEFAULT_TTL_MS = 10 * 60 * 1000;
const DEFAULT_MAX_ENTRIES = 200;

const store = new Map(); // key -> { value, expires, hits }
const inflight = new Map(); // key -> Promise
const stats = { hits: 0, misses: 0, coalesced: 0, evicted: 0, sets: 0 };

function ttlMs() {
  if (process.env.LLM_CACHE_DISABLED === "true") return 0;
  const raw = Number(process.env.LLM_CACHE_TTL_MS);
  return Number.isFinite(raw) && raw >= 0 ? raw : DEFAULT_TTL_MS;
}

function maxEntries() {
  const raw = Number(process.env.LLM_CACHE_MAX_ENTRIES);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_MAX_ENTRIES;
}

/** Simple, fast, stable key from a prompt + settings. */
export function makeKey(prompt, maxTokens, temperature, extra = "") {
  return `${maxTokens}|${temperature}|${extra}|${prompt}`;
}

function evictIfNeeded() {
  const max = maxEntries();
  // Map preserves insertion order; oldest inserted = first key (LRU-ish: re-insert on hit).
  while (store.size > max) {
    const oldest = store.keys().next().value;
    store.delete(oldest);
    stats.evicted += 1;
  }
}

/** Get a cached value if present and fresh. Refreshes recency on hit. */
export function getCached(key) {
  if (ttlMs() === 0) return undefined;
  const entry = store.get(key);
  if (!entry) {
    stats.misses += 1;
    return undefined;
  }
  if (entry.expires && entry.expires < Date.now()) {
    store.delete(key);
    stats.misses += 1;
    return undefined;
  }
  // Re-insert to mark as recently used (LRU).
  store.delete(key);
  entry.hits += 1;
  store.set(key, entry);
  stats.hits += 1;
  return entry.value;
}

/** Store a value. Pass `force:false` to skip obvious non-cacheable responses. */
export function setCached(key, value, { force = false } = {}) {
  if (ttlMs() === 0) return false;
  if (!force && !isCacheable(value)) return false;
  const ttl = ttlMs();
  store.set(key, { value, expires: ttl > 0 ? Date.now() + ttl : 0, hits: 0 });
  stats.sets += 1;
  evictIfNeeded();
  return true;
}

/** Don't cache empty text or known fallback/error strings. */
function isCacheable(value) {
  if (value == null) return false;
  if (typeof value === "string") {
    const v = value.trim();
    if (!v) return false;
    if (/high demand|try again in a few moments|temporarily unavailable/i.test(v)) {
      return false;
    }
  }
  return true;
}

/**
 * Run `fn` with caching + request coalescing.
 * - Cache hit  -> resolves immediately from memory.
 * - In-flight  -> joins the existing promise (one upstream call).
 * - Otherwise  -> runs fn(), caches result, resolves.
 *
 * @param {string} key
 * @param {() => Promise<any>} fn
 * @param {{ force?: boolean }} [opts]
 */
export async function cached(key, fn, { force = false } = {}) {
  const hit = getCached(key);
  if (hit !== undefined) return hit;

  if (inflight.has(key)) {
    stats.coalesced += 1;
    return inflight.get(key);
  }

  const promise = (async () => {
    try {
      const value = await fn();
      setCached(key, value, { force });
      return value;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, promise);
  return promise;
}

export function getStats() {
  return { ...stats, size: store.size, ttlMs: ttlMs(), maxEntries: maxEntries() };
}

export function clearCache() {
  store.clear();
  inflight.clear();
}

// Periodically purge expired entries so memory doesn't linger.
setInterval(() => {
  if (store.size === 0) return;
  const now = Date.now();
  for (const [key, entry] of store) {
    if (entry.expires && entry.expires < now) store.delete(key);
  }
}, 60 * 1000).unref?.();
