import contribute from "../index.server";
import { sessionHome } from "./session";
import { DAYBREAK_KEY, ELIGIBLE_KEY, UNSUPPORTED_MODELS_KEY } from "../shared/daybreak";

export async function toggleFixture(implementation = contribute, options = {}) {
  const calls = { refresh: 0, write: 0, reload: 0, reloadOptions: [] };
  const { env } = sessionHome();
  const metadata = { [DAYBREAK_KEY]: true, [ELIGIBLE_KEY]: true, [UNSUPPORTED_MODELS_KEY]: ["other"] };
  const hooks = new Map();
  let toggle;
  implementation({
    addHook(name, handler) { hooks.set(name, handler); },
    handle(_contract, handler) { toggle = handler; },
  });
  const onOpen = () => hooks.get("agent.open.before")({
    request: { agentId: "fixture", provider: "codex", metadata, env },
  }, { paseo: { agents: { ref: () => agent } } });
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
    async reload(reloadOptions) {
      calls.reload++;
      calls.reloadOptions.push(reloadOptions);
      if (options.onReload) {
        const result = await options.onReload(reloadOptions, agent);
        if (result === "skip") return;
      }
      await onOpen();
    },
  };
  await onOpen();
  const paseo = { agents: { ref: () => agent } };
  return {
    calls,
    agent,
    toggle: (value) => toggle({ agentId: "fixture", value }, { paseo }),
    endTurn: (outcome = { kind: "completed" }) =>
      hooks.get("agent.turn.after")(
        { agent: { id: "fixture", provider: "codex", metadata }, outcome },
        { paseo },
      ),
  };
}
