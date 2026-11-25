---
name: mine2ndmind-notes
description: "Consult the user's separately selected Mine2ndMind note model through Pi, discuss project findings against existing knowledge, and hand off source-linked capture and upkeep."
---

# Call the Mine2ndMind Note Agent

This is the doorway from a project agent to a separately selected, paid note model. The calling agent and the note model have different roles: bring useful context, ask or discuss what matters, and let the note agent maintain the knowledge collection through its authorized tools.

## Find the connection

Run `node <this-skill-directory>/scripts/note-agent.mjs status`. The launcher reads local configuration outside the vault, uses Pi's existing authentication, and makes no inference request for status or model listing. The initial provider is OpenRouter; the exact model must be chosen by the user. Use `models --search <words>` to inspect Pi's installed catalog. No fuzzy model fallback is allowed.

If the model, credentials, or vault is missing, identify that specific setup gap. Do not silently substitute yourself for the dedicated model or claim it was consulted. Setup is `configure --provider <provider> --model <exact-id> --vault <absolute-path>`. Configure only the user's selected provider/model and authorized vault. Credentials go through Pi's `/login` or a provider environment variable, never note content, configuration in Git, command-line keys, or chat. `openai-codex` is Pi's ChatGPT subscription route and needs its own Pi sign-in; do not extract tokens from another application.

## Consult the keeper

The keeper's behavior contract is `Atlas/Note Agent Role.md` in the configured vault. Preserve the selected provider/model; do not reconfigure the calling agent's own model.

Bring the project name, the question or requested note work, relevant findings or decisions, source locations, and meaningful uncertainty. Distinguish user decisions from your own interpretation. A short coherent packet is usually more useful than an entire transcript or repository dump. Do not add unrelated private files to the packet.

Pass that packet through stdin or a private temporary UTF-8 file: `node <this-skill-directory>/scripts/note-agent.mjs consult --packet <absolute-packet-path>`. Pass paths as literal arguments with appropriate shell quoting; do not interpolate packet text into a shell command. The launcher calls the configured model, supplies vault-only note tools, preserves prior versions of edited notes outside Git, refreshes area indexes, and records actual writes. It provides no shell or deletion tool. Calls stop after five minutes or twelve tool-bearing turns, with automatic retries disabled.

Let the note agent consult its own vault and ask focused follow-up questions. To continue the discussion, send a follow-up packet containing the relevant previous reply and new context. Each invocation starts a fresh model conversation; durable continuity comes from vault notes and the run record. Keep the exchange directed toward a useful note, an update, a link, or a clearly parked question.

Inspect the actual response and changed files before reporting completion. Return note links and any unresolved point to the project conversation. Remove a temporary packet you created after the handoff. A proposed update is not a completed write. A failed run may have partial edits; inspect its log and current files before another paid attempt. Do not retry indefinitely.

Calling the model is on demand. Linking a repository does not itself start a watcher, schedule, or automatic upload of future chats. Those behaviors need their own requested scope.
