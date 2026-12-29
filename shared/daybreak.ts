import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const DAYBREAK_KEY = "paseo-daybreak.enabled";
export const ELIGIBLE_KEY = "paseo-daybreak.eligible";
export const UNSUPPORTED_MODELS_KEY = "paseo-daybreak.unsupportedModels";
export const LOGIN_REQUIRED = "Daybreak requires a verified hardware-key login. Sign in to Codex with your authorized key and reopen this chat.";
export const AGENT_KEY = "paseo-daybreak.agentId";
export const PENDING_KEY = "paseo-daybreak.pending";
export const ERROR_KEY = "paseo-daybreak.error";

export function isHardwareKeyError(message: string): boolean {
  return /\bdaybreak\b/i.test(message) && /(?:not authenticated|re-authenticate).*hardware (?:security )?keys?\b/i.test(message);
}

export function isDaybreakUnsupported(message: string): boolean {
  const marker = /daybreak/gi;
  const outcome = /could not be confirmed|not supported|unsupported|does not support|not compatible|\n/gi;
  while (marker.exec(message)) {
    outcome.lastIndex = marker.lastIndex;
    const match = outcome.exec(message);
    if (!match) return false;
    if (match[0] !== "\n") return true;
    marker.lastIndex = outcome.lastIndex;
  }
  return false;
}

// Existing chats inherit the enabled setting present when this plugin was installed.
export function enabled(metadata: Readonly<Record<string, unknown>>): boolean {
  return typeof metadata[DAYBREAK_KEY] === "boolean" ? metadata[DAYBREAK_KEY] : true;
}

export const toggleDaybreak = defineRpc({
  name: "daybreak.toggle",
  input: z.object({ agentId: z.string().min(1), value: z.boolean() }),
  output: z.object({}),
});
