/**
 * Contact search engine — Rust/WASM accelerated with a JS fallback.
 *
 * The WASM binary (built from ../wasm-search via `npm run build:wasm`) does the
 * per-keystroke string scanning. If it hasn't been built yet or fails to load,
 * we transparently fall back to an equivalent JS implementation, so search
 * always works — just faster once the WASM is present.
 *
 * Both paths return the SAME set of matching indices, so callers are
 * agnostic to which engine ran.
 */

// Loaded asynchronously; null until (attempted) init completes.
let wasmMod = null;
let initPromise = null;

// Built by `npm run build:wasm` into public/wasm/ (Vite copies public/ verbatim
// to dist/, so the files are servable in production). The path is a runtime
// variable + @vite-ignore so Vite doesn't try to resolve/bundle it at build time
// (the package doesn't exist until Rust/wasm-pack has been run).
const WASM_PKG = "/wasm/search_wasm.js";

/** Kick off WASM loading once. Safe to call repeatedly. */
export function initSearchEngine() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      const mod = await import(/* @vite-ignore */ WASM_PKG);
      // wasm-pack `--target web` default-exports an init function.
      if (typeof mod.default === "function") await mod.default();
      wasmMod = mod;
      console.info("[search] Rust/WASM engine loaded");
    } catch (err) {
      // Expected until `npm run build:wasm` has produced the package.
      console.info("[search] WASM unavailable, using JS fallback:", err?.message || err);
      wasmMod = null;
    }
  })();
  return initPromise;
}

/** True once the WASM engine is ready (call after awaiting initSearchEngine). */
export function isWasmReady() {
  return Boolean(wasmMod && typeof wasmMod.search_contacts === "function");
}

/** Project a contact down to only the fields we search (smaller JSON payload). */
function projectContacts(contacts) {
  return contacts.map((c) => ({
    firstName: c.firstName || "",
    lastName: c.lastName || "",
    phone: c.phone || "",
    email: c.email || "",
    tags: c.tags || "",
    notes: c.notes || "",
  }));
}

/** Pure-JS fallback — mirrors the original ContactsPage filter semantics. */
function jsSearchIndices(query, contacts) {
  const search = query.toLowerCase().trim();
  const out = [];
  for (let i = 0; i < contacts.length; i++) {
    if (!search) {
      out.push(i);
      continue;
    }
    const c = contacts[i];
    const fullName = `${c.firstName || ""} ${c.lastName || ""}`.toLowerCase();
    const phone = (c.phone || "").toLowerCase();
    const email = (c.email || "").toLowerCase();
    const tags = (c.tags || "").toLowerCase();
    const notes = (c.notes || "").toLowerCase();
    if (
      fullName.includes(search) ||
      phone.includes(search) ||
      email.includes(search) ||
      tags.includes(search) ||
      notes.includes(search)
    ) {
      out.push(i);
    }
  }
  return out;
}

/**
 * Return a Set of indices into `contacts` matching `query`.
 * Empty/whitespace query → all indices.
 *
 * @param {string} query
 * @param {Array<object>} contacts
 * @returns {Set<number>}
 */
export function searchContactIndices(query, contacts) {
  if (!Array.isArray(contacts)) return new Set();
  const q = typeof query === "string" ? query : "";

  // Empty search matches everything — skip serialization entirely.
  if (!q.trim()) {
    return new Set(contacts.map((_, i) => i));
  }

  if (isWasmReady()) {
    try {
      const payload = JSON.stringify(projectContacts(contacts));
      const json = wasmMod.search_contacts(q, payload);
      const indices = JSON.parse(json);
      return new Set(indices);
    } catch (err) {
      console.warn("[search] WASM search failed, falling back to JS:", err?.message || err);
    }
  }

  return new Set(jsSearchIndices(q, contacts));
}
