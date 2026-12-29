import { useEffect } from "react";
import { useComposer, useRpc, type PluginClientContext } from "@getpaseo/plugin/client";
import { Toggle } from "@getpaseo/plugin/client/ui";
import {
  AGENT_KEY, DAYBREAK_KEY, ELIGIBLE_KEY, ERROR_KEY, LOGIN_REQUIRED, PENDING_KEY, UNSUPPORTED_MODELS_KEY,
  enabled, toggleDaybreak,
} from "./shared/daybreak";

function unavailable(metadata: Readonly<Record<string, unknown>>, model: string | null) {
  if (metadata[ELIGIBLE_KEY] !== true) return LOGIN_REQUIRED;
  const unsupported = metadata[UNSUPPORTED_MODELS_KEY];
  const slug = model?.split("/").pop()?.toLowerCase();
  if (slug && Array.isArray(unsupported) && unsupported.some(id => typeof id === "string" && id.toLowerCase() === slug)) {
    return "Daybreak is unavailable for this model.";
  }
}

function Daybreak({ ensureLegacyIds }: { ensureLegacyIds(): void }) {
  const composer = useComposer();
  const toggle = useRpc(toggleDaybreak);
  const id = (composer.agent as typeof composer.agent & { id?: string }).id
    ?? composer.agent.metadata[AGENT_KEY];
  const needsLegacyId = composer.context === "agent"
    && composer.agent.provider === "codex" && typeof id !== "string";
  useEffect(() => {
    if (needsLegacyId) ensureLegacyIds();
  }, [ensureLegacyIds, needsLegacyId]);
  if (composer.agent.provider !== "codex") return null;
  const { metadata, model } = composer.agent;
  const draft = composer.context !== "agent";
  const reason = draft ? undefined : unavailable(metadata, model);
  return (
    <Toggle
      title={draft ? "Use Daybreak if eligible" : reason ? "Daybreak (unavailable)"
        : metadata[PENDING_KEY] === true ? "Daybreak (next turn)"
        : metadata[ERROR_KEY] ? "Daybreak (support not confirmed)" : "Daybreak"}
      icon="Sunrise"
      value={!reason && enabled(metadata)}
      disabled={!!reason || (!draft && typeof id !== "string")}
      onValueChange={async ({ value }) => {
        if (value && reason) throw new Error(reason);
        if (!draft) {
          if (typeof id !== "string") return;
          await toggle({ agentId: id, value });
        } else {
          await composer.setMetadata({ [DAYBREAK_KEY]: value });
        }
      }}
    />
  );
}

export default function contribute(client: PluginClientContext) {
  let lifetime: AbortController | undefined;
  function ensureLegacyIds() {
    if (lifetime) return;
    const controller = new AbortController();
    lifetime = controller;
    void client.paseo.agents.list({ subscribe: {}, signal: controller.signal }).then(({ subscription }) => {
      const register = (agent: { id: string; provider: string; metadata?: Record<string, unknown> }) => {
        if (agent.provider !== "codex" || agent.metadata?.[AGENT_KEY] === agent.id) return;
        void client.paseo.agents.ref(agent.id).setMetadata({ [AGENT_KEY]: agent.id })
          .catch((error) => console.error("Could not initialize Daybreak control", error));
      };
      subscription.subscribe({
        snapshot: ({ entries }) => { for (const { agent } of entries) register(agent); },
        update: (message) => {
          if (message.type === "agent_update" && message.payload.kind === "upsert") register(message.payload.agent);
        },
      });
    }).catch((error) => {
      if (controller.signal.aborted) return;
      lifetime = undefined;
      console.error("Could not observe Codex chats", error);
    });
  }
  const remove = client.addComposerItem({
    id: "daybreak",
    Component: () => <Daybreak ensureLegacyIds={ensureLegacyIds} />,
  });
  const removeCommand = client.addSlashCommand({
    name: "daybreak",
    description: "Turn Daybreak on or off for this Codex chat",
    argumentHint: "[on|off]",
    context: "agent",
    async onSubmit({ agent, args, rpc }) {
      const argument = args.trim().toLowerCase();
      if (argument && argument !== "on" && argument !== "off") throw new Error("Use /daybreak on or /daybreak off.");
      const reason = unavailable(agent.metadata, agent.model);
      const selected = agent.metadata[DAYBREAK_KEY] ?? !reason;
      const value = argument ? argument === "on" : selected !== true;
      if (value && reason) throw new Error(reason);
      await rpc(toggleDaybreak, { agentId: agent.id, value });
    },
  });
  return () => { lifetime?.abort(); remove(); removeCommand(); };
}
