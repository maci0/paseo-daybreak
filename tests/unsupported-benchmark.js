import assert from "node:assert/strict";
import { isDaybreakUnsupported } from "../shared/daybreak";

const count = Number(process.argv[2] ?? 10_000);
const before = process.argv.includes("--before");
const check = before
  ? (message) => /daybreak[^\n]*(?:could not be confirmed|not supported|unsupported|does not support|not compatible)/i.test(message)
  : isDaybreakUnsupported;
const payload = "daybreak ".repeat(count);
for (let sample = 0; sample < 5; sample++) {
  const start = performance.now();
  const unsupported = check(payload);
  const elapsedMs = performance.now() - start;
  assert.equal(unsupported, false);
  console.log(JSON.stringify({ count, before, elapsedMs }));
}
