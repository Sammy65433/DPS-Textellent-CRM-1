// Verify parseLlmJson handles messy LLM output (run: node test-parse-json.mjs)
import { parseLlmJson } from "./controllers/aiController.js";

const cases = [
  ["plain object", '{"a":1}', { a: 1 }],
  ["json fence", '```json\n{"a":1}\n```', { a: 1 }],
  ["bare fence", '```\n{"a":1}\n```', { a: 1 }],
  ["array", '["x","y"]', ["x", "y"]],
  ["array fence", '```json\n[1,2,3]\n```', [1, 2, 3]],
  ["leading prose", 'Here is your JSON:\n{"matchedIds":["1"]}', { matchedIds: ["1"] }],
  ["trailing prose", '{"ok":true}\nHope that helps!', { ok: true }],
  ["both sides", 'Sure! {"subject":"Hi"} — there you go.', { subject: "Hi" }],
  ["trailing comma", '{"a":1,"b":2,}', { a: 1, b: 2 }],
  ["trailing comma arr", '[1,2,3,]', [1, 2, 3]],
  ["single quotes", "{'a':'b'}", { a: "b" }],
  ["empty string", "", null],
  ["whitespace", "   ", null],
  ["null input", null, null],
  ["plain text", "I could not do that.", null],
  ["nested", '{"a":{"b":[1,{"c":2}]}}', { a: { b: [1, { c: 2 }] } }],
];

let pass = 0, fail = 0;
for (const [name, input, expected] of cases) {
  const got = parseLlmJson(input);
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (ok) { pass++; console.log(`  ✅ ${name}`); }
  else { fail++; console.log(`  ❌ ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(expected)}`); }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
