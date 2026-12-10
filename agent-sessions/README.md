# AI agent conversations

| File | Tool / model | What it is |
|---|---|---|
| [`00-session-summary.md`](00-session-summary.md) | Claude (claude.ai) — **Claude Opus 5.5** | A summary of the whole build session, written by the agent at the end: each instruction, what was done, and how it was checked. **This is a summary, not a verbatim transcript.** |
| `01-claude-build-session.md` *(to be added)* | same | The full exported transcript of the same conversation. Add it as described below. |

Session link: https://claude.ai/code/session_014m2Z8CV47B7T2mtwu5vD7w

There was a single conversation, with one agent. No subagents were used.

## How to add the full export

1. In Claude, open the conversation (Settings → Privacy → Export data, or select all and copy the chat).
2. Save it here as `01-claude-build-session.md`.
3. Before committing, search the file for `token`, `password`, `key` and the first few characters of your token, and delete any secret. A registration token appears in a screenshot and in the text around it during the "register the receiving address" step.
