import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function credentials(methods: unknown = ["hwk"], claims: Record<string, unknown> = {}) {
  const header = Buffer.from(JSON.stringify({ alg: "RS256" })).toString("base64url");
  const payload = {
    iss: "https://auth.openai.com",
    exp: Math.floor(Date.now() / 1000) + 3600,
    session_id: "session-a",
    "https://api.openai.com/auth": { chatgpt_account_id: "example", amr: methods },
    ...claims,
  };
  return {
    auth_mode: "chatgpt",
    tokens: { account_id: "example", access_token: `${header}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.signature` },
  };
}

export function sessionHome() {
  const home = mkdtempSync(join(tmpdir(), "daybreak-test-"));
  process.once("exit", () => rmSync(home, { recursive: true, force: true }));
  const auth = (data: unknown) => writeFileSync(join(home, "auth.json"), JSON.stringify(data), { mode: 0o600 });
  const models = (data: unknown) => writeFileSync(join(home, "models_cache.json"), JSON.stringify(data));
  auth(credentials());
  models({ models: [
    { slug: "supported", available_access_programs: { cyber: ["standard", "daybreak_blue"], daybreak_availability: "available" } },
    { slug: "other", available_access_programs: { cyber: ["standard"], daybreak_availability: "unavailable_for_model" } },
  ] });
  const env = { CODEX_HOME: home, OPENAI_API_KEY: "", CODEX_API_KEY: "" };
  return { home, env, auth, models };
}
