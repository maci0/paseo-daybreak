The Daybreak switch appears beside the Codex composer controls or in the overflow menu on narrow screens. Each chat keeps its own preference across restarts and resumes. New chats default to on only when the plugin can confirm a hardware-key sign-in and find Daybreak in the account’s model cache.

The daemon checks the current Codex login before opening a chat or enabling Daybreak. The launcher checks the final account again. If either check fails, Codex starts with Daybreak off. “Daybreak (unavailable)” means the login is unconfirmed or the selected model is excluded. If Codex rejects the hardware key, sign in again with an [authorized physical key](https://help.openai.com/en/articles/20001734-openai-daybreak-trusted-access-requirements), reopen the chat and use `/daybreak on`. A generic passkey signal alone leaves Daybreak off, even when a physical key was used.

Changing the setting reopens an idle chat. During a turn or tool approval, “Daybreak (next turn)” means the latest choice will apply when the turn ends. Use `/daybreak` to toggle or `/daybreak off` to clear a saved preference even when Daybreak is unavailable.

If a turn or reopen fails because Codex rejects the login or cannot confirm Daybreak support, the plugin saves the choice as off and reopens without Daybreak. For compatibility errors, the control shows “Daybreak (support not confirmed)”. Retry after changing model or server. The plugin never resends failed prompts. Unrelated network and model errors leave the choice unchanged.

Codex 0.169 can reject reopening a chat that has never received a message. Choose Daybreak in the draft or send the first message before switching. The chat retains its saved choice if reopening fails.

Requires Paseo 0.16.1 or later. Configure the daemon to use `/bin/sh` with `server/codex.sh`. Put Codex and Node.js with TypeScript stripping support on the daemon’s PATH. The launcher preserves Codex arguments and account settings. When the plugin is disabled, the launcher uses the normal Codex configuration.
