import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import contribute from "../index.server";
import { codexHome, eligibleSession } from "../server/auth.mts";
import {
  DAYBREAK_KEY, ELIGIBLE_KEY, ERROR_KEY, LOGIN_REQUIRED, PENDING_KEY, UNSUPPORTED_MODELS_KEY,
} from "../shared/daybreak";
import { credentials, sessionHome } from "./session";

const refusal = "You’re approved for Daybreak Blue, but this response cannot be shown as this session was not authenticated with one of your authorized hardware keys. Please re-authenticate with your hardware key and try your request again.";

function fixture(files = sessionHome()) {
  const hooks = new Map<string, Function>();
  let toggle: Function;
  contribute({
    dataDir: files.home,
    addHook: (name: string, hook: Function) => hooks.set(name, hook),
    handle: (_: unknown, handler: Function) => { toggle = handler; },
  } as never);
  const metadata: Record<string, unknown> = {};
  const launches: string[] = [];
  const agent = {
    id: "test", provider: "codex", metadata, status: "idle",
    current: () => agent,
    async refresh() {},
    async setMetadata(patch: Record<string, unknown>) { Object.assign(metadata, patch); },
    async reload() { await open(); },
  };
  const context = { paseo: { agents: { ref: () => agent } } };
  const open = async (reason = "resume", purpose = "interactive") => {
    const request = { agentId: agent.id, provider: agent.provider, metadata, env: files.env, reason, purpose };
    const { env } = await hooks.get("agent.open.before")!({ request }, context);
    launches.push(env.PASEO_DAYBREAK);
    return env;
  };
  return {
    ...files, metadata, launches, agent, open,
    create: () => hooks.get("agent.create.before")!({ request: { config: { provider: "codex" }, metadata, env: files.env } }),
    toggle: (value: boolean) => toggle({ agentId: agent.id, value }, context),
    finish: (message?: string) => hooks.get("agent.turn.after")!({
      agent, outcome: message ? { kind: "failed", error: { code: "cyberPolicy", message } } : { kind: "completed" },
    }, context),
  };
}

test("only a current hardware-key login and explicit Daybreak availability qualify", async () => {
  const { home, auth, models } = sessionHome();
  assert.equal(codexHome({ HOME: home }), join(home, ".codex"));
  assert.equal(codexHome({ CODEX_HOME: "relative" }), null);
  assert.equal(codexHome({ CODEX_HOME: home, CODEX_API_KEY: "test" }), null);
  assert.equal(await eligibleSession(join(home, "missing")), null);
  const valid = credentials();
  assert.deepEqual((await eligibleSession(home))?.unsupportedModels, ["other"]);
  for (const bad of [
    null, {}, { ...valid, auth_mode: "apikey" }, { ...valid, OPENAI_API_KEY: "test" },
    credentials(["hwk", false]), credentials("hwk"), credentials(["pwd", "mfa", "pop", "urn:openai:amr:passkey", "webauthn", "fido2", "non-hwk"]),
    credentials(["hwk"], { exp: 0 }), credentials(["hwk"], { nbf: Date.now() }),
    credentials(["hwk"], { iss: "other" }), credentials(["hwk"], { session_id: "" }),
    { ...valid, tokens: { ...valid.tokens, account_id: "unrelated" } },
    { ...valid, tokens: { ...credentials(["pwd"]).tokens, id_token: valid.tokens.access_token } },
    { ...valid, tokens: { ...valid.tokens, access_token: "malformed" } },
    { ...valid, tokens: { ...valid.tokens, access_token: valid.tokens.access_token.replace(/^[^.]+/, "eyJhbGciOiJub25lIn0") } },
  ]) {
    auth(bad);
    assert.equal(await eligibleSession(home), null);
  }
  writeFileSync(join(home, "auth.json"), "{");
  assert.equal(await eligibleSession(home), null);
  auth(valid);
  models({ models: [{ slug: "test", available_access_programs: { cyber: ["daybreak_blue"], daybreak_availability: "enrollment_required" } }] });
  assert.equal(await eligibleSession(home), null);
});

test("unverified sessions ignore saved on, stale eligibility and direct enable requests", async () => {
  const f = fixture();
  f.auth(credentials(["urn:openai:amr:passkey"]));
  Object.assign(f.metadata, { [DAYBREAK_KEY]: true, [ELIGIBLE_KEY]: true, [UNSUPPORTED_MODELS_KEY]: ["old"] });
  const created = await f.create();
  assert.equal(created.metadata[DAYBREAK_KEY], false);
  assert.equal(created.metadata[ELIGIBLE_KEY], false);
  for (const reason of ["create", "resume", "refresh", "import"]) await f.open(reason);
  assert.deepEqual(f.launches, ["false", "false", "false", "false"]);
  assert.equal(f.metadata[ELIGIBLE_KEY], false);
  assert.equal(f.metadata[UNSUPPORTED_MODELS_KEY], null);
  f.metadata[ELIGIBLE_KEY] = true;
  await assert.rejects(f.toggle(true), /hardware-key/);
  assert.equal(f.metadata[PENDING_KEY], undefined);
  await f.toggle(false);
  assert.equal(f.metadata[DAYBREAK_KEY], false);
  assert.equal(f.launches.length, 4);
});

test("an enable queued while running is discarded when the login changes", async () => {
  const f = fixture();
  f.metadata[DAYBREAK_KEY] = false;
  await f.open();
  f.agent.status = "running";
  await f.toggle(true);
  assert.equal(f.metadata[PENDING_KEY], true);
  f.auth(credentials(["hwk"], { session_id: "session-b" }));
  f.agent.status = "idle";
  await f.finish();
  assert.deepEqual(f.launches, ["false"]);
  assert.equal(f.metadata[PENDING_KEY], null);
  assert.equal(f.metadata[DAYBREAK_KEY], false);
  assert.equal(f.metadata[ELIGIBLE_KEY], false);
  await assert.rejects(f.toggle(true), /hardware-key/);
});

test("a hardware-key refusal disables that login until reauthentication", async () => {
  const f = fixture();
  assert.equal((await f.create()).metadata[DAYBREAK_KEY], true);
  await f.open();
  await f.open("import", "history");
  await f.finish("Content blocked by another policy");
  assert.equal(f.metadata[ELIGIBLE_KEY], true);
  await f.finish(refusal);
  assert.equal(f.metadata[ERROR_KEY], LOGIN_REQUIRED);
  assert.equal(f.metadata[DAYBREAK_KEY], false);
  assert.equal(f.metadata[ELIGIBLE_KEY], false);
  assert.deepEqual(f.launches, ["true", "false", "false"]);
  await assert.rejects(f.toggle(true), /hardware-key/);
  f.metadata[DAYBREAK_KEY] = true;
  assert.equal((await f.open()).PASEO_DAYBREAK, "false");
  assert.equal((await fixture(f).open()).PASEO_DAYBREAK, "false");
  f.auth(credentials(["hwk"], { session_id: "session-b" }));
  assert.equal((await f.open()).PASEO_DAYBREAK, "true");
  assert.equal(f.metadata[ELIGIBLE_KEY], true);
});

test("a refusal during reload falls back once and cannot queue another enable", async () => {
  const f = fixture();
  f.metadata[DAYBREAK_KEY] = false;
  await f.open();
  f.agent.reload = async () => {
    if ((await f.open()).PASEO_DAYBREAK === "true") throw new Error(refusal);
  };
  await f.toggle(true);
  assert.deepEqual(f.launches, ["false", "true", "false"]);
  assert.equal(f.metadata[ELIGIBLE_KEY], false);
  assert.equal(f.metadata[PENDING_KEY], null);
  await assert.rejects(f.toggle(true), /hardware-key/);
});

test("launcher rechecks the final account and strips the login binding", async () => {
  const f = fixture();
  const env = await f.open();
  writeFileSync(join(f.home, "codex"), '#!/bin/sh\ntest -z "$PASEO_DAYBREAK_LOGIN" || exit 42\nprintf "%s\\n" "$@"\n', { mode: 0o700 });
  const launch = (patch = {}) => execFileSync("/bin/sh", ["server/codex.sh", "app-server", "arg with spaces"], {
    env: { ...env, PATH: f.home + ":" + process.env.PATH, ...patch }, encoding: "utf8",
  });
  assert.equal(launch(), "-c\ndaybreak=true\napp-server\narg with spaces\n");
  const off = "-c\ndaybreak=false\napp-server\narg with spaces\n";
  assert.equal(launch({ PASEO_DAYBREAK_LOGIN: "" }), off);
  assert.equal(launch({ PASEO_DAYBREAK: "false" }), off);
  assert.equal(launch({ CODEX_HOME: join(f.home, "missing") }), off);
  f.auth(credentials(["hwk"], { session_id: "session-b" }));
  assert.equal(launch(), off);
  f.auth(credentials(["pwd"]));
  assert.equal(launch(), off);
  assert.equal(launch({ PASEO_DAYBREAK: "", PASEO_DAYBREAK_LOGIN: "" }), "app-server\narg with spaces\n");
});

test("a hardware-key refusal takes priority over a concurrent enable", async () => {
  const f = fixture();
  f.metadata[DAYBREAK_KEY] = false;
  await f.open();
  const enabling = f.toggle(true);
  const refusalHandled = f.finish(refusal);
  await Promise.all([assert.rejects(enabling, /hardware-key/), refusalHandled]);
  assert.equal(f.metadata[ELIGIBLE_KEY], false);
  assert.equal(f.metadata[DAYBREAK_KEY], false);
  assert.equal(f.metadata[PENDING_KEY], null);
  assert.deepEqual(f.launches, ["false"]);
});
