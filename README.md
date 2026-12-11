<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo-light.svg" alt="Codex Daybreak for Paseo" width="420">
  </picture>
</h1>

Adds a Daybreak toggle to the Codex composer and remembers the choice for each chat. See [OVERVIEW.md](OVERVIEW.md) for behavior and compatibility.

## Setup

Install the plugin on the daemon host:

```sh
paseo plugin add git:maci0/paseo-daybreak
```

On the daemon host, set `agents.providers.codex.command` in Paseo's `config.json` to the array below. Substitute the absolute path to the installed plugin directory, as shown by `paseo plugin ls`.

```json
["/bin/sh", "/absolute/path/to/paseo-daybreak/server/codex.sh"]
```

Run `paseo reload` to apply the configuration. Preserve your previous command so you can restore it before removing the plugin. The launcher uses Codex from the daemon's PATH. If Codex is outside that PATH or you already use a custom launcher, set up your own launcher that passes `-c daybreak=true` or `-c daybreak=false` from the plugin's `PASEO_DAYBREAK` environment variable.

## Checks

Run `npm ci --ignore-scripts`, `npm run typecheck`, and `bun server/self-check.ts`.
