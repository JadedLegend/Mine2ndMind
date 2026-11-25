---
title: Note Agent
status: awaiting-model-and-credentials
date: 2026-11-25
tags: [atlas/agent]
---

# Note Agent

[[Home|Home]] · [[Atlas/Agent Log|Agent Log]] · [[Atlas/Inbox/Inbox|Inbox]]

The Note Agent uses a model you choose, reached through Pi. Other agents bring it their working context through a skill, discuss what the vault already knows, and hand over useful note work. Its lasting memory lives in source-linked vault notes and a short record of changes.

## Current setup

The [caller skill and launcher](../.agents/skills/mine2ndmind-notes/SKILL.md) implement the handoff and [[Atlas/Note Agent Role|keeper role]]. The skill is installed locally. OpenRouter is the intended provider; the exact model and credentials remain unset. No live request has been made. The configured vault is this working copy; configuration and backups live outside Git under the local Mine2ndMind data directory.

## Choose a connection

OpenRouter uses your API key and credits. Pi can read `OPENROUTER_API_KEY` or store a key through its interactive `/login` command. Keep keys out of chats and notes.

For subscription access, Pi's `openai-codex` provider supports ChatGPT sign-in through its own `/login` flow. Existing Codex desktop sign-in is not automatically reused. Available models and billing depend on the selected provider; subscription credentials do not cover arbitrary OpenRouter calls. [Pi connection guidance](https://docs.pi.dev/latest/models).

OpenRouter also documents browser sign-in, which still spends OpenRouter credits. That flow is separate from ChatGPT or Claude subscriptions and is not implemented by this launcher. [OpenRouter authentication](https://openrouter.ai/docs/guides/overview/auth/oauth).

The launcher accepts `status`, `models --search <words>`, `configure --provider <provider> --model <exact-id> --vault <path>`, and `consult --packet <file>`. Run it with Node from the skill's `scripts/note-agent.mjs`. Status and catalog listing make no inference request. Choose the model explicitly before a consultation; there is no fallback to another model.

## How a consultation should work

A project agent brings a compact account of its question, findings, decisions, source locations, and uncertainty. The model consults relevant notes, discusses connections or conflicts, then files or updates what is useful. It returns links to actual changes and leaves open questions visibly open.

Once connected, a request could be:

> Use $mine2ndmind-notes to discuss what we learned here with the note agent, preserve the decisions and their reasons, and connect them to existing project notes.

Each call starts a fresh model conversation. A follow-up packet can include the previous reply; persistent knowledge comes from the notes. Calls stop after five minutes or twelve tool-bearing turns, with automatic retries disabled.

Keep code and full working history in their owning projects. Existing-note updates require the current content hash and preserve a backup; indexes refresh after writes. The host appends an [[Atlas/Agent Log|actual write record]], including partial work after failures. Sources, proposals, decisions, and interpretations retain their distinctions.

The tools read, search, and write Markdown in existing areas, with uncertain destinations filed to `Atlas/Inbox/`. They exclude hidden paths, filesystem links, shell execution, renames, and deletion. The semantic retrieval pilot remains separate. Calls are on demand; linking another repository starts no watcher or schedule.
