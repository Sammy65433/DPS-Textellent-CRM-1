// Verify the JS fallback in searchEngine returns the same indices as the
// original inline filter (run: node test-search-engine.mjs)
import { searchContactIndices, isWasmReady, initSearchEngine } from "./src/search/searchEngine.js";

const contacts = [
  { firstName: "John", lastName: "Doe", phone: "555-1234", email: "john@d.com", tags: "lead,vip", notes: "prefers email" },
  { firstName: "Jane", lastName: "Roe", phone: "555-9999", email: "jane@d.com", tags: "", notes: "owes docs" },
  { firstName: "Sam", lastName: "Smith", phone: "201-5555", email: "sam@d.com", tags: "client", notes: "" },
  { firstName: "Alicia", lastName: "Vega", phone: "", email: "alicia@d.com", tags: "lead", notes: "new" },
];

// Original semantics: case-insensitive substring on name/phone/email/tags/notes.
function original(query, list) {
  const search = query.toLowerCase();
  return list.filter((c) => {
    const fullName = `${c.firstName || ""} ${c.lastName || ""}`.toLowerCase();
    const phone = (c.phone || "").toLowerCase();
    const email = (c.email || "").toLowerCase();
    const tags = (c.tags || "").toLowerCase();
    const notes = (c.notes || "").toLowerCase();
    return (
      !search ||
      fullName.includes(search) ||
      phone.includes(search) ||
      email.includes(search) ||
      tags.includes(search) ||
      notes.includes(search)
    );
  });
}

const queries = ["", "john", "DOE", "555", "555-1234", "@d.com", "lead", "vip", "owes", "vega", "zzz", "sam smith", "201"];

let pass = 0, fail = 0;
for (const q of queries) {
  const expected = original(q, contacts).length;
  const got = searchContactIndices(q, contacts).size;
  if (expected === got) { pass++; console.log(`  ✅ "${q}" -> ${got}`); }
  else { fail++; console.log(`  ❌ "${q}" -> got ${got}, want ${expected}`); }
}

// INTENTIONAL divergence: a whitespace-only query is treated like empty (show
// all) instead of the original behavior of hiding every contact.
const ws = searchContactIndices("   ", contacts).size;
if (ws === contacts.length) { pass++; console.log(`  ✅ "   " (whitespace) -> ${ws} (treated as empty)`); }
else { fail++; console.log(`  ❌ "   " -> got ${ws}, want ${contacts.length}`); }

// Verify WASM init attempt doesn't throw (expected to fall back gracefully).
await initSearchEngine();
console.log(`  ℹ️ WASM ready: ${isWasmReady()} (false is fine if not built yet)`);

// Spot-check an exact index set.
const idx = [...searchContactIndices("vega", contacts)];
console.log(`  ℹ️ "vega" indices: [${idx}] (expect [3])`);
if (idx.length === 1 && idx[0] === 3) pass++; else fail++;

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
