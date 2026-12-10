# Build session summary — Care Home Monitor (Stages 1 and 2)

- **Agent:** Claude (claude.ai), model **Claude Opus 5.5** (`claude-opus-5-5`), chosen manually.
- **Participant:** Silvia (GitHub `silvpria`).
- **Date:** 2026-12-10.
- **Session:** https://claude.ai/code/session_014m2Z8CV47B7T2mtwu5vD7w

This summary was written by the agent at the end of the session, from the conversation. It is **not** a verbatim transcript; the full export goes in `01-claude-build-session.md`. Credentials are left out: the organiser registration token was entered by the participant herself and is never reproduced here.

## How the work was organised

- **Instructions came from the briefs.** `docs/STAGE-1-BRIEF.md` and `docs/STAGE-2-BRIEF.md` were given to the agent as the spec. The repo's `AGENTS.md`, created by Next.js 16, told the agent to read the bundled Next.js docs before coding. It did, which is why it used `proxy.ts` (not `middleware`) and `connection()`.
- **Questions first.** Before building, the agent asked about the repo, hosting and alert rules. Where no answer came, it stated the assumption it made: Render, and rules it would draft for review.
- **Task list.** A visible task list was kept for each stage and ticked off as work finished.
- **Milestone commits.** Each milestone was committed with a description of what changed and **what was checked**.
- **Verification at every step:**
  - Unit tests (Vitest, 28 by the end).
  - Type-check, lint and production build.
  - A feed simulator, then real browser screenshots (Playwright).
  - Checks on the live site.
  - For Stage 2, an independent analysis of the organisers' data, compared line by line with the app's output.

## Timeline

| # | Participant's instruction | What the agent did | Checked by |
|---|---|---|---|
| 1 | "I want to build this" (Stage 1 brief) | Proposed architecture: Next.js plus one long-running Node server, hosted on Render. Asked about repo, hosting and rules. | – |
| 2 | "create nextjs application, give command" | Gave `create-next-app` and the `[Initial]` commit steps | – |
| 3 | Windows errors (`npx` not found, PowerShell script policy) | Diagnosed and fixed: install Node, `Set-ExecutionPolicy RemoteSigned -Scope CurrentUser`. Then Git install steps. | Screenshots from the participant |
| 4 | "take access of my laptop and do it" | Got folder access, but explained it can't type into terminals. Asked the participant to connect GitHub and install the Claude GitHub App on `BCU-Hackathon`. | – |
| 5 | GitHub connected | Built the `[Initial]` commit from the participant's starter files plus the brief, and pushed it | `git log` |
| 6 | (build) | **Milestone 1:** feed receiver with schema validation, state store (duplicate falls, out-of-order messages), traffic-light rules, `docs/ALERT-RULES.md` | 15 tests |
| 7 | (build) | **Milestone 2:** live dashboard over Server-Sent Events, floor plan, acknowledging, feed simulator. A medication bug found via the simulator was fixed with a test. | Simulator at 30× speed, Playwright screenshot, lint |
| 8 | (build) | **Milestone 3:** `render.yaml`, README, deployment guide | Fresh clone builds with `npm ci && npm run build` |
| 9 | "yes please" (deploy) | Deployed the Render Blueprint in the built-in browser after the participant signed in | `/api/feed` answered on the live URL |
| 10 | "run it for me" | Ran a 2½-minute scripted demo on the live site, then restarted the service to clear the test data | Live state read back after each step |
| 11 | Registration | The agent **declined to send the participant's token itself** and gave her the command. It spotted from her screenshot that the token had been pasted twice and quotes were missing. | First heartbeat and real fall arrived |
| 12 | Stage 2 brief | **Milestone 4:** `MonitorEngine` (it never reads the real clock, so the live feed and replays share one code path), alert/action records, rooms as their own targets, end conditions that don't need a click, report validator, CLI replay | 25 tests; a synthetic day replays in under 1 s |
| 13 | (build) | **Milestone 5:** staff messages on the live site, `/replay` upload page with download | Browser download identical to the CLI report |
| 14 | Day 1 and Day 2 files | Replayed both days. Then analysed the files **without app code** (`scripts/analyse-day.py`) and compared every planted situation with every record. This found **a bug** (a fall alert went red again whenever the resident walked past the spot) and **a gap** (a 2 h 20 min nap went unflagged). **Milestone 6** fixed both, with regression tests. | 28 tests; table in `docs/ALERT-RULES.md` |
| 15 | "Please do it" (reports) | Uploaded both day files through the website's `/replay` page (production build of the deployed commit) and downloaded the reports | Byte-identical to the CLI; schema and IDs valid |
| 16 | "Do it please" | Wrote this summary and made the `[Final]` commit | GitHub contents listed |

## Things the agent would not do, and why

- **Type the participant's personal registration token.** Credentials stay with their owner. The agent gave her the exact command to run instead.
- **Sign in to the participant's Claude or Render accounts.** She signed in herself in the built-in browser. That's also why this file is a summary: the agent could not open the chat export without her sign-in.
