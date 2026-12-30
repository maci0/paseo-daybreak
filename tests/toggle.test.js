import { expect, test } from "bun:test";
import { DAYBREAK_KEY, PENDING_KEY } from "../shared/daybreak";
import { toggleFixture } from "./toggle-fixture";

test("a settled duplicate Daybreak toggle only refreshes once", async () => {
  const { calls, toggle } = await toggleFixture();
  await toggle(true);
  expect({ refresh: calls.refresh, write: calls.write, reload: calls.reload }).toEqual({
    refresh: 1,
    write: 0,
    reload: 0,
  });
});

test("changed and pending values still use the reconciliation path", async () => {
  const { calls, toggle, agent } = await toggleFixture();
  await toggle(false);
  expect(agent.metadata[DAYBREAK_KEY]).toBe(false);
  expect({ refresh: calls.refresh, write: calls.write, reload: calls.reload }).toEqual({
    refresh: 2,
    write: 2,
    reload: 1,
  });
  expect(calls.reloadOptions).toEqual([{ onlyIfIdle: true }]);
  agent.metadata[PENDING_KEY] = true;
  await toggle(false);
  expect(agent.metadata[PENDING_KEY]).toBeUndefined();
  expect({ refresh: calls.refresh, write: calls.write, reload: calls.reload }).toEqual({
    refresh: 4,
    write: 4,
    reload: 1,
  });
});

test("defers toggle without interrupting when a turn starts before reload executes", async () => {
  let enterReload;
  let releaseReload;
  const reloadEntered = new Promise((resolve) => { enterReload = resolve; });
  const reloadGate = new Promise((resolve) => { releaseReload = resolve; });
  let gated = true;

  const { calls, agent, toggle, endTurn } = await toggleFixture(undefined, {
    async onReload(reloadOptions, currentAgent) {
      if (gated) {
        gated = false;
        enterReload();
        await reloadGate;
      }
      if (reloadOptions?.onlyIfIdle && currentAgent.status === "running") {
        const error = new Error("Cannot reload agent fixture while a turn is running");
        error.code = "agent_busy";
        throw error;
      }
    },
  });

  const pendingToggle = toggle(false);
  await reloadEntered;
  // A turn starts after applyPending saw idle, before reload runs inside the lifecycle lane.
  agent.status = "running";
  releaseReload();

  await pendingToggle;
  expect(agent.metadata[DAYBREAK_KEY]).toBe(false);
  expect(agent.metadata[PENDING_KEY]).toBe(true);
  expect(calls.reload).toBe(1);

  // If a queued turn immediately claims the lane at turn-end, the change still stays pending.
  await endTurn();
  expect(agent.metadata[PENDING_KEY]).toBe(true);
  expect(calls.reload).toBe(1);

  // Once the agent settles idle, turn-end applies the pending change and clears PENDING_KEY.
  agent.status = "idle";
  await endTurn();
  expect(agent.metadata[PENDING_KEY]).toBeUndefined();
  expect(calls.reload).toBe(2);
  expect(calls.reloadOptions).toEqual([{ onlyIfIdle: true }, { onlyIfIdle: true }]);
});

test("falls back to plain reload on older daemons without reloadAgentOnlyIfIdle", async () => {
  const { calls, agent, toggle } = await toggleFixture(undefined, {
    async onReload(reloadOptions) {
      if (reloadOptions?.onlyIfIdle) {
        const error = new Error("Host does not support reloadAgentOnlyIfIdle");
        error.name = "HostFeatureUnsupportedError";
        error.feature = "reloadAgentOnlyIfIdle";
        throw error;
      }
    },
  });

  await toggle(false);
  expect(agent.metadata[DAYBREAK_KEY]).toBe(false);
  expect(agent.metadata[PENDING_KEY]).toBeUndefined();
  expect(calls.reloadOptions).toEqual([{ onlyIfIdle: true }, undefined]);
});
