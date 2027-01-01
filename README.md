<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo-light.svg" alt="Codex Daybreak for Paseo" width="420">
  </picture>
</h1>

Adds a Daybreak toggle to the Codex composer and remembers the choice for each chat. See [OVERVIEW.md](OVERVIEW.md) for behavior and compatibility.

![Daybreak enabled in the composer for an offline sync conversation](assets/screenshot-composer.png)

## Setup

Install the plugin on the daemon host:

```sh
paseo plugin add git:maci0/paseo-daybreak
```

On the daemon host, set `agents.providers.codex.command` in Paseo's `config.json` to the array below. Substitute the absolute path to the installed plugin directory, as shown by `paseo plugin ls`.

```json
["/bin/sh", "/absolute/path/to/paseo-daybreak/server/codex.sh"]
```

Run `paseo reload` to apply the configuration. Preserve your previous command so you can restore it before removing the plugin. The launcher needs `codex` and `node` on the daemon’s PATH. It runs the final check with `node --experimental-strip-types`. If Node cannot run the check, Daybreak stays off. Custom launchers should delegate to `server/codex.sh` after setting the account environment.

## Session checks

The plugin reads `auth.json` and `models_cache.json` in the daemon’s effective `CODEX_HOME` (default `~/.codex`). It looks for the [hardware-key authentication method `hwk`](https://www.rfc-editor.org/rfc/rfc8176#section-2) on a current ChatGPT access token for that account and explicit Daybreak availability on at least one model. This local check trusts Codex’s files. It does not verify token signatures or establish that OpenAI accepts the specific key.

The plugin shares eligibility and any excluded model slugs through `paseo-daybreak.eligible` and `paseo-daybreak.unsupportedModels` in agent metadata. These fields guide the controls and cannot authorize a launch. The launcher compares a digest of the account and login against the final environment. On a hardware-key refusal, the plugin blocks that login and stores an empty marker named for the digest in the plugin data directory when the host provides one. Older hosts retain the block in memory. Credentials stay on the daemon.

## Checks

Run `bun install --frozen-lockfile --ignore-scripts`, `bun run typecheck`, `bun test`, and `bun server/self-check.ts`.
