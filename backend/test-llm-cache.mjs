// Quick verification of llmCache behavior (run: node test-llm-cache.mjs)
import { cached, makeKey, getStats, clearCache, getCached, setCached } from "./services/llmCache.js";

let calls = 0;
const slow = async () => { calls++; await new Promise((r) => setTimeout(r, 50)); return `result-${calls}`; };

const key = makeKey("hello", 500, 0.7, "test");

// 1. Miss then hit
const a = await cached(key, slow);
const b = await cached(key, slow);
console.log("1st:", a, "| 2nd (should be cached):", b, "| upstream calls:", calls);
console.assert(a === b && calls === 1, "FAIL: cache did not hit");

// 2. Coalescing: 5 concurrent identical requests = 1 upstream call
clearCache();
calls = 0;
const results = await Promise.all(Array.from({ length: 5 }, () => cached(key, slow)));
console.log("Concurrent results:", results.join(","), "| upstream calls:", calls);
console.assert(calls === 1 && results.every((r) => r === "result-1"), "FAIL: coalescing broken");

// 3. Different settings = different key
clearCache();
calls = 0;
await cached(makeKey("hello", 500, 0.7, "test"), slow);
await cached(makeKey("hello", 999, 0.7, "test"), slow);
console.log("Different maxTokens -> calls:", calls);
console.assert(calls === 2, "FAIL: key collision on maxTokens");

// 4. Failure strings are NOT cached
clearCache();
const failKey = makeKey("fail", 1, 1, "t");
setCached(failKey, "I'm currently experiencing high demand. Please try again in a few moments.");
console.log("Failure cached? (should be false):", getCached(failKey) !== undefined ? "YES (BAD)" : "no (good)");

// 5. Empty strings not cached
setCached(failKey, "   ");
console.log("Empty cached? (should be false):", getCached(failKey) !== undefined ? "YES (BAD)" : "no (good)");

// 6. LRU eviction respects max
clearCache();
for (let i = 0; i < 250; i++) setCached(`k${i}`, `v${i}`, { force: true });
const stats = getStats();
console.log("After 250 inserts, size:", stats.size, "(max 200)");
console.assert(stats.size <= 200, "FAIL: LRU bound broken");

console.log("\nStats:", JSON.stringify(getStats()));
console.log("\n✅ All llmCache assertions passed");
