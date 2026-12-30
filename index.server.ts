import { access, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
import { codexHome, eligibleSession } from "./server/auth.mts";
import {
  DAYBREAK_KEY, ELIGIBLE_KEY, ERROR_KEY, LOGIN_REQUIRED, PENDING_KEY, UNSUPPORTED_MODELS_KEY,
  enabled, isDaybreakUnsupported, isHardwareKeyError, toggleDaybreak,
} from "./shared/daybreak";

type Session = Awaited<ReturnType<typeof eligibleSession>>;

function isAgentBusyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "agent_busy";
}

function isReloadOnlyIfIdleUnsupported(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as { name?: unknown; feature?: unknown };
  return (
    candidate.feature === "reloadAgentOnlyIfIdle" ||
    (candidate.name === "HostFeatureUnsupportedError" &&
      (candidate.feature === undefined || candidate.feature === "reloadAgentOnlyIfIdle"))
  );
}

async function reloadOnlyIfIdle(agent: ReturnType<PluginHandlerContext["paseo"]["agents"]["ref"]>): Promise<void> {
  const reload = agent.reload.bind(agent) as (options?: { onlyIfIdle?: boolean }) => Promise<unknown>;
  try {
    await reload({ onlyIfIdle: true });
  } catch (error) {
    if (!isReloadOnlyIfIdleUnsupported(error)) throw error;
    await agent.reload();
  }
}

function eligibility(session: Session) {
  return {
    [ELIGIBLE_KEY]: session !== null,
    [UNSUPPORTED_MODELS_KEY]: session?.unsupportedModels.length ? session.unsupportedModels : null,
  };
}

export default function contribute(server: PluginServerContext) {
  const changing = new Map<string, Promise<void>>();
  const applied = new Map<string, { home: string | null; login?: string; value: boolean }>();
  const rejected = new Set<string>();
  // Older hosts lack a plugin data directory. Keep the denial in memory there.
  const { dataDir } = server as PluginServerContext & { dataDir?: string };

  async function change(agentId: string, run: () => Promise<void>) {
    const previous = changing.get(agentId);
    const next = previous ? previous.then(run, run) : run();
    changing.set(agentId, next);
    try {
      await next;
    } finally {
      if (changing.get(agentId) === next) changing.delete(agentId);
    }
  }

  async function check(home: string | null) {
    const session = await eligibleSession(home);
    if (!session) return null;
    if (dataDir) {
      try {
        await access(join(dataDir, "denied-" + session.login));
        return null;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") return null;
      }
    }
    return rejected.has(session.login) ? null : session;
  }

  async function stillEligible(agentId: string) {
    const live = applied.get(agentId);
    if (!live?.login) return false;
    const session = await check(live.home);
    return session?.login === live.login && applied.get(agentId) === live;
  }

  async function fallback(agentId: string, message: string) {
    if (isHardwareKeyError(message)) {
      const login = applied.get(agentId)?.login;
      if (login && !rejected.has(login)) {
        rejected.add(login);
        if (dataDir) {
          await writeFile(join(dataDir, "denied-" + login), "", { flag: "wx", mode: 0o600 })
            .catch(() => console.error("Could not persist Daybreak login refusal"));
        }
      }
      return { ...eligibility(null), [DAYBREAK_KEY]: false, [ERROR_KEY]: LOGIN_REQUIRED };
    }
    if (isDaybreakUnsupported(message)) return { [DAYBREAK_KEY]: false, [ERROR_KEY]: message };
    return null;
  }

  async function applyPending(agentId: string, paseo: PluginHandlerContext["paseo"]) {
    const agent = paseo.agents.ref(agentId);
    await agent.refresh();
    if (agent.metadata?.[PENDING_KEY] !== true || agent.status === "running" || agent.status === "initializing") return;
    let value = enabled(agent.metadata);
    if (value && !(await stillEligible(agentId))) {
      await agent.setMetadata({ ...eligibility(null), [DAYBREAK_KEY]: false, [ERROR_KEY]: LOGIN_REQUIRED });
      value = false;
    }
    if (applied.get(agentId)?.value !== value) {
      try {
        await reloadOnlyIfIdle(agent);
      } catch (error) {
        if (isAgentBusyError(error)) return;
        const patch = value && error instanceof Error && await fallback(agentId, error.message);
        if (patch) {
          await agent.setMetadata(patch);
          try {
            await reloadOnlyIfIdle(agent);
          } catch (retryError) {
            if (isAgentBusyError(retryError)) return;
            throw retryError;
          }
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
    const session = await check(codexHome({ ...process.env, ...request.env }));
    return {
      ...request,
      metadata: {
        ...request.metadata, ...eligibility(session),
        [DAYBREAK_KEY]: !!session && enabled(request.metadata ?? {}),
      },
    };
  });

  server.addHook("agent.open.before", async ({ request }, { paseo }) => {
    if (request.provider !== "codex") return;
    const home = codexHome({ ...process.env, ...request.env });
    const session = request.purpose === "history" ? null : await check(home);
    const login = enabled(request.metadata) ? session?.login : undefined;
    if (request.purpose !== "history") {
      applied.set(request.agentId, { home, login: session?.login, value: !!login });
      const patch = eligibility(session);
      if (request.metadata[ELIGIBLE_KEY] !== patch[ELIGIBLE_KEY] ||
          JSON.stringify(request.metadata[UNSUPPORTED_MODELS_KEY] ?? null) !== JSON.stringify(patch[UNSUPPORTED_MODELS_KEY])) {
        // Paseo holds the agent lock until this hook returns.
        void paseo.agents.ref(request.agentId).setMetadata(patch)
          .catch(() => console.error("Could not update Daybreak eligibility"));
      }
    }
    return {
      ...request,
      env: { ...request.env, PASEO_DAYBREAK: String(!!login), PASEO_DAYBREAK_LOGIN: login ?? "" },
    };
  });

  server.handle(toggleDaybreak, async ({ agentId, value }, { paseo }) => {
    if (changing.has(agentId)) throw new Error("Daybreak is already changing for this chat.");
    await change(agentId, async () => {
      const agent = paseo.agents.ref(agentId);
      await agent.refresh();
      const current = agent.current();
      if (current?.provider !== "codex") throw new Error("Daybreak requires Codex.");
      const metadata = current.metadata;
      if (value && !(await stillEligible(agentId))) {
        await agent.setMetadata(eligibility(null));
        throw new Error(LOGIN_REQUIRED);
      }
      if (
        metadata?.[DAYBREAK_KEY] === value &&
        metadata[PENDING_KEY] == null &&
        metadata[ERROR_KEY] == null &&
        applied.get(agentId)?.value === value
      ) return;
      await agent.setMetadata({ [DAYBREAK_KEY]: value, [PENDING_KEY]: true, [ERROR_KEY]: null });
      // Running turns keep their process. The turn-end hook applies the latest saved choice.
      await applyPending(agentId, paseo);
    });
    return {};
  });

  server.addHook("agent.turn.after", async ({ agent, outcome }, { paseo }) => {
    if (agent.provider !== "codex") return;
    // Revoke the login immediately, then apply the fallback after any concurrent toggle.
    const patch = outcome.kind === "failed" && await fallback(agent.id, outcome.error.message);
    if (!patch && agent.metadata[PENDING_KEY] !== true) return;
    await change(agent.id, async () => {
      if (patch) await paseo.agents.ref(agent.id).setMetadata({ ...patch, [PENDING_KEY]: true });
      await applyPending(agent.id, paseo);
    });
  });

  server.addHook("agent.close.after", async ({ agent }) => { applied.delete(agent.id); });

  return () => {};
}
