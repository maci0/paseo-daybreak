/// <reference types="node" />
import assert from "node:assert/strict";
import { sessionHome } from "../tests/session";
import contribute from "../index.server";
import { DAYBREAK_KEY, ELIGIBLE_KEY, UNSUPPORTED_MODELS_KEY, PENDING_KEY, ERROR_KEY, enabled, isDaybreakUnsupported } from "../shared/daybreak";

const hooks = new Map<string, Function>();
let toggle: Function;
contribute({
  addHook: (name: string, handler: Function) => hooks.set(name, handler),
  handle: (_contract: unknown, handler: Function) => { toggle = handler; },
} as never);

const { env } = sessionHome();
assert.equal(enabled({}), true);
assert.equal(enabled({ [DAYBREAK_KEY]: false }), false);
for (const value of [false, true]) {
  const persisted = JSON.parse(JSON.stringify({ [DAYBREAK_KEY]: value, [ELIGIBLE_KEY]: true, [UNSUPPORTED_MODELS_KEY]: ["other"] }));
  for (const reason of ["create", "resume", "refresh", "import"]) {
    const result = await hooks.get("agent.open.before")!({ request: {
      provider: "codex", metadata: persisted, reason, env: { ...env, OTHER: "kept" },
    } }, {});
    assert.deepEqual(result.env, { ...env, OTHER: "kept", PASEO_DAYBREAK: String(value), PASEO_DAYBREAK_LOGIN: result.env.PASEO_DAYBREAK_LOGIN });
    assert.equal(!!result.env.PASEO_DAYBREAK_LOGIN, value);
  }
}
assert.equal(await hooks.get("agent.open.before")!({ request: { provider: "claude" } }, {}), undefined);
let status = "running";
const calls: string[] = [];
let metadata: Record<string, unknown> = { [DAYBREAK_KEY]: false };
const agent = {
  refresh: async () => {}, current: () => ({ provider: "codex" }), get status() { return status; },
  get metadata() { return metadata; },
  setMetadata: async (patch: Record<string, unknown>) => { metadata = { ...metadata, ...patch }; calls.push(JSON.stringify(patch)); },
  reload: async () => { calls.push("reload"); await open(); },
};
const context = { paseo: { agents: { ref: () => agent } } };
const open = () => hooks.get("agent.open.before")!({ request: { agentId: "test", provider: "codex", metadata, env } }, context);
await open();
await toggle!({ agentId: "test", value: false }, context);
assert.equal(metadata[DAYBREAK_KEY], false);
assert.equal(metadata[PENDING_KEY], true);
assert.equal(calls.includes("reload"), false);
await toggle!({ agentId: "test", value: true }, context);
assert.equal(metadata[DAYBREAK_KEY], true);
assert.equal(calls.includes("reload"), false);
status = "idle";
await hooks.get("agent.turn.after")!({ agent: { id: "test", provider: "codex", metadata }, outcome: { kind: "completed" } }, context);
assert.equal(calls.filter((call) => call === "reload").length, 1);
assert.equal(metadata[PENDING_KEY], null);
await toggle!({ agentId: "test", value: false }, context);
assert.equal(metadata[DAYBREAK_KEY], false);
assert.equal(metadata[PENDING_KEY], null);
assert.equal(calls.filter((call) => call === "reload").length, 2);
agent.reload = async () => { throw new Error("thread/items/list is not supported yet"); };
await assert.rejects(() => toggle!({ agentId: "test", value: true }, context), /Daybreak was saved/);
assert.equal(metadata[DAYBREAK_KEY], true);
assert.equal(metadata[PENDING_KEY], true);
console.log("Daybreak persistence, resume, queued off/on, idle apply, and reopen failure checks passed.");

const supportError = "Daybreak support for model gpt-6.2-sol could not be confirmed by the connected server. Use /daybreak to turn it off, or choose a compatible model and server.";
assert.equal(isDaybreakUnsupported(supportError), true);
assert.equal(isDaybreakUnsupported("Daybreak is not supported by this server"), true);
assert.equal(isDaybreakUnsupported("Network connection timed out"), false);
agent.reload = async () => { calls.push("reload"); };
metadata = { [DAYBREAK_KEY]: true };
await open();
await hooks.get("agent.turn.after")!({ agent: { id: "test", provider: "codex", metadata }, outcome: { kind: "failed", error: { message: "Network connection timed out" } } }, context);
assert.equal(metadata[DAYBREAK_KEY], true);
await hooks.get("agent.turn.after")!({ agent: { id: "test", provider: "codex", metadata }, outcome: { kind: "failed", error: { message: supportError } } }, context);
assert.equal(metadata[DAYBREAK_KEY], false);
assert.equal(metadata[ERROR_KEY], supportError);
assert.equal(metadata[PENDING_KEY], null);
await toggle!({ agentId: "test", value: true }, context);
assert.equal(metadata[DAYBREAK_KEY], true);
assert.equal(metadata[ERROR_KEY], null);
agent.reload = async () => {
  if (metadata[DAYBREAK_KEY] === true) throw new Error(supportError);
  calls.push("fallback reload");
};
await hooks.get("agent.close.after")!({ agent: { id: "test" } });
metadata = { [DAYBREAK_KEY]: false };
await open();
await toggle!({ agentId: "test", value: true }, context);
assert.equal(metadata[DAYBREAK_KEY], false);
assert.equal(metadata[ERROR_KEY], supportError);
assert.equal(metadata[PENDING_KEY], null);
assert.equal(calls.at(-2), "fallback reload");
console.log("Unsupported-model fallback, ordinary-error isolation, manual retry, and failed-open recovery checks passed.");
