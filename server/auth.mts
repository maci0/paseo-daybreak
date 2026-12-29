import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

export function codexHome(env: NodeJS.ProcessEnv): string | null {
  if (env.CODEX_API_KEY || env.OPENAI_API_KEY) return null;
  const home = env.CODEX_HOME || join(env.HOME || homedir(), ".codex");
  return isAbsolute(home) ? home : null;
}

// Read the active access token only. A generic passkey, MFA or an old ID token
// cannot establish possession of a hardware-secured key (RFC 8176, section 2).
function hardwareLogin(raw: string): string | null {
  const auth = JSON.parse(raw);
  if (auth?.auth_mode !== "chatgpt" || auth.OPENAI_API_KEY) return null;
  const token = auth.tokens?.access_token;
  if (typeof token !== "string" || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return null;
  const [header, payload] = token.split(".");
  const { alg } = JSON.parse(Buffer.from(header, "base64url").toString("utf8"));
  if (alg !== "RS256") return null;
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  const account = claims["https://api.openai.com/auth"];
  const now = Date.now() / 1000;
  if (
    claims.iss !== "https://auth.openai.com" ||
    !Number.isFinite(claims.exp) || claims.exp <= now ||
    (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > now)) ||
    typeof claims.session_id !== "string" || !claims.session_id.trim() ||
    typeof auth.tokens.account_id !== "string" || !auth.tokens.account_id.trim() ||
    account?.chatgpt_account_id !== auth.tokens.account_id
  ) return null;
  const methods = account.amr ?? claims.amr;
  if (!Array.isArray(methods) || !methods.every(method => typeof method === "string") || !methods.includes("hwk")) return null;

  // Bind the launch to this login across access-token refreshes without passing credentials.
  return createHash("sha256").update(JSON.stringify([auth.tokens.account_id, claims.session_id])).digest("hex");
}

export async function eligibleSession(home: string | null) {
  if (!home) return null;
  try {
    const login = hardwareLogin(await readFile(join(home, "auth.json"), "utf8"));
    if (!login) return null;
    const { models } = JSON.parse(await readFile(join(home, "models_cache.json"), "utf8"));
    if (!Array.isArray(models)) return null;
    const unsupportedModels: string[] = [];
    let available = false;
    for (const model of models) {
      if (typeof model?.slug !== "string" || !model.slug) continue;
      const programs = model.available_access_programs;
      if (programs?.daybreak_availability === "unavailable_for_model") unsupportedModels.push(model.slug);
      if (programs?.daybreak_availability === "available" && Array.isArray(programs.cyber)
        && (programs.cyber.includes("daybreak_blue") || programs.cyber.includes("daybreak_red"))) {
        available = true;
      }
    }
    return available ? { login, unsupportedModels } : null;
  } catch {
    // Missing or unreadable credentials and model data leave ordinary Codex available.
    return null;
  }
}
