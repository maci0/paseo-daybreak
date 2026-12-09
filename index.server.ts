import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
import { DAYBREAK_KEY, PENDING_KEY, ERROR_KEY, enabled, isDaybreakUnsupported, toggleDaybreak } from "./shared/daybreak";

export default function contribute(server: PluginServerContext) {
  const changing = new Set<string>();
  const applied = new Map<string, boolean>();

  async function applyPending(agentId: string, paseo: PluginHandlerContext["paseo"]) {
    const agent = paseo.agents.ref(agentId);
    await agent.refresh();
    if (agent.metadata?.[PENDING_KEY] !== true || agent.status === "running" || agent.status === "initializing") return;
    if (applied.get(agentId) !== enabled(agent.metadata)) {
      try {
        await agent.reload();
      } catch (error) {
        if (error instanceof Error && isDaybreakUnsupported(error.message) && enabled(agent.metadata ?? {})) {
          await agent.setMetadata({ [DAYBREAK_KEY]: false, [ERROR_KEY]: error.message });
          await agent.reload();
        } else {
          if (error instanceof Error && error.message.includes("thread/items/list is not supported yet")) {
            throw new Error("Daybreak was saved, but this Codex version cannot reopen an empty chat. Send its first message, then retry the toggle.");
          }
          throw error;
        }
      }
    }
    await agent.setMetadata({ [PENDING_KEY]: null });
  }

  server.addHook("agent.create.before", async ({ request }) => {
    if (request.config.provider !== "codex") return request;
    return { ...request, metadata: { ...request.metadata, [DAYBREAK_KEY]: enabled(request.metadata ?? {}) } };
  });

  server.addHook("agent.open.before", async ({ request }) => {
    if (request.provider !== "codex") return;
    const value = enabled(request.metadata);
    applied.set(request.agentId, value);
    return {
      ...request,
      env: { ...request.env, PASEO_DAYBREAK: String(value) },
    };
  });

  server.handle(toggleDaybreak, async ({ agentId, value }, { paseo }) => {
    if (changing.has(agentId)) throw new Error("Daybreak is already changing for this chat.");
    changing.add(agentId);
    try {
      const agent = paseo.agents.ref(agentId);
      await agent.refresh();
      const current = agent.current();
      if (current?.provider !== "codex") throw new Error("Daybreak requires Codex.");
      const metadata = current.metadata;
      if (
        metadata?.[DAYBREAK_KEY] === value &&
        metadata[PENDING_KEY] == null &&
        metadata[ERROR_KEY] == null &&
        applied.get(agentId) === value
      ) return {};
      await agent.setMetadata({ [DAYBREAK_KEY]: value, [PENDING_KEY]: true, [ERROR_KEY]: null });
      // Running turns keep their process; the turn-end hook applies the latest saved choice.
      await applyPending(agentId, paseo);
      return {};
    } finally {
      changing.delete(agentId);
    }
  });

  server.addHook("agent.turn.after", async ({ agent, outcome }, { paseo }) => {
    if (agent.provider !== "codex" || changing.has(agent.id)) return;
    const unsupported = outcome.kind === "failed" && isDaybreakUnsupported(outcome.error.message);
    if (!unsupported && agent.metadata[PENDING_KEY] !== true) return;
    changing.add(agent.id);
    try {
      if (unsupported) {
        await paseo.agents.ref(agent.id).setMetadata({
          [DAYBREAK_KEY]: false, [PENDING_KEY]: true,
          [ERROR_KEY]: outcome.kind === "failed" ? outcome.error.message : null,
        });
      }
      await applyPending(agent.id, paseo);
    } finally {
      changing.delete(agent.id);
    }
  });

  server.addHook("agent.close.after", async ({ agent }) => { applied.delete(agent.id); });

  return () => {};
}
