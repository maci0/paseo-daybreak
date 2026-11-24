Adds a Sunrise icon labeled Daybreak beside the Codex composer controls. Each chat keeps its own on/off choice across Paseo restarts and session resumes. New chats start with Daybreak on. On narrow screens, the control appears in the composer overflow menu.

Changing the setting reopens an idle Codex session with the saved choice. During a running turn or a tool approval, the toggle saves the latest choice and shows “Daybreak (next turn)”. The session reopens once the turn ends; toggling again replaces the queued choice. The plugin stores its choice in agent metadata and supplies it at every session open.

If a failed turn or session reopen reports that Daybreak support cannot be confirmed or is unsupported, the plugin saves Daybreak as off and reopens without it. The control shows “Daybreak (support not confirmed)”. Failed prompts are not resent. Unrelated network and model errors do not disable Daybreak. Use `/daybreak off` to recover manually, `/daybreak on` to retry after changing model or server, or `/daybreak` to toggle. A local on setting does not prove server compatibility.

Codex 0.169 can reject reopening a chat that has never received a message. Choose Daybreak in the draft before creating the chat, or send its first message before switching. A failed reopen still retains the saved choice.

Requires Paseo 0.16.1 or later and Codex on the daemon's PATH`/usr/bin/codex`. The daemon's Codex command must use this plugin's `server/codex.sh` launcher through `/bin/sh`. The launcher leaves Codex arguments and account environment intact. If the plugin is disabled, the launcher falls back to normal Codex configuration.
