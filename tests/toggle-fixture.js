import contribute from "../index.server";
import { DAYBREAK_KEY } from "../shared/daybreak";

export async function toggleFixture(implementation = contribute) {
  const calls = { refresh: 0, write: 0, reload: 0 };
  const metadata = { [DAYBREAK_KEY]: true };
  const hooks = new Map();
  let toggle;
  implementation({
    addHook(name, handler) { hooks.set(name, handler); },
    handle(_contract, handler) { toggle = handler; },
  });
  const onOpen = () => hooks.get("agent.open.before")({
    request: { agentId: "fixture", provider: "codex", metadata, env: {} },
  });
  const agent = {
    metadata,
    status: "idle",
    current: () => ({ provider: "codex", metadata }),
    async refresh() { calls.refresh++; },
    async setMetadata(patch) {
      calls.write++;
      for (const [key, value] of Object.entries(patch)) {
        if (value === null) delete metadata[key];
        else metadata[key] = value;
      }
    },
    async reload() { calls.reload++; await onOpen(); },
  };
  await onOpen();
  return { calls, agent, toggle: (value) => toggle({ agentId: "fixture", value }, {
    paseo: { agents: { ref: () => agent } },
  }) };
}
