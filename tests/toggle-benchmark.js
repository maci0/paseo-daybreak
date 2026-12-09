import assert from "node:assert/strict";
import { toggleFixture } from "./toggle-fixture";

const baseline = process.argv[2];
const implementation = baseline ? (await import(baseline)).default : undefined;
const iterations = 10_000;
for (let sample = 0; sample < 5; sample++) {
  const { calls, toggle } = await toggleFixture(implementation);
  const start = performance.now();
  for (let i = 0; i < iterations; i++) await toggle(true);
  const elapsedMs = performance.now() - start;
  assert.deepEqual(calls, baseline
    ? { refresh: iterations * 2, write: iterations * 2, reload: 0 }
    : { refresh: iterations, write: 0, reload: 0 });
  console.log(JSON.stringify({ elapsedMs, calls }));
}
