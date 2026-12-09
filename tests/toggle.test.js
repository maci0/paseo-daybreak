import { expect, test } from "bun:test";
import { DAYBREAK_KEY, PENDING_KEY } from "../shared/daybreak";
import { toggleFixture } from "./toggle-fixture";

test("a settled duplicate Daybreak toggle only refreshes once", async () => {
  const { calls, toggle } = await toggleFixture();
  await toggle(true);
  expect(calls).toEqual({ refresh: 1, write: 0, reload: 0 });
});

test("changed and pending values still use the reconciliation path", async () => {
  const { calls, toggle, agent } = await toggleFixture();
  await toggle(false);
  expect(agent.metadata[DAYBREAK_KEY]).toBe(false);
  expect(calls).toEqual({ refresh: 2, write: 2, reload: 1 });
  agent.metadata[PENDING_KEY] = true;
  await toggle(false);
  expect(agent.metadata[PENDING_KEY]).toBeUndefined();
  expect(calls).toEqual({ refresh: 4, write: 4, reload: 1 });
});
