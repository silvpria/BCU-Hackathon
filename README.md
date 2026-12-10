# Care Home Monitor — BCU Coding Hackathon 2026, Stage 1

A live monitoring website for a small care home. It receives the IoT device feed (wearables, doors, beds, kettles and pillboxes), works out what needs attention, and shows staff a green / amber / red traffic light for each resident, with a live floor plan and an activity log.

**Public website:** `https://<your-service>.onrender.com` ← *replace with the Render URL after deploying*
**Feed receiving address (registered with the organisers):** `https://<your-service>.onrender.com/api/feed`

![Dashboard running against the feed simulator](docs/screenshots/dashboard-simulated.png)

## What it does

- **Receives the feed** at `POST /api/feed` (a `POST` to the site root works too). Every message is checked against the brief's JSON Schema. Invalid messages get `400` with the reason, and are counted on the dashboard. Heartbeats get `200` and are logged.
- **Traffic lights per resident**, covering possible falls, medication windows, being out of bed at night, leaving the building or standing by the exit, being in another resident's room, a kettle left on, not up in the morning, sensor mismatches, and stale data. The full rule table is in **[docs/ALERT-RULES.md](docs/ALERT-RULES.md)**.
- **Needs-attention list** with red alerts first. Staff can acknowledge an alert: events like falls and missed doses are resolved; ongoing situations are only marked as seen, so they can't be hidden while still happening.
- **Live floor plan** drawn from the brief's coordinates. It shows each resident's position and status colour, door/bed/kettle/pillbox states, and where a fall was reported.
- **Medication timeline** for each resident (on time, early, late, overdue, missed, or before monitoring started).
- **Feed health:** the whole screen turns amber/red if device data stops arriving, so staff know when not to trust it.
- **Accessible:** every colour also has an icon and a word. There's an optional sound for new red alerts.

## Tools and models used

| Tool | Used for |
|---|---|
| **Claude** (claude.ai, with its coding tools) — model **Claude Opus 5.5** (`claude-opus-5-5`) | Planning, writing the code, rules, tests, simulator, README and deployment config; pushing commits to GitHub |
| Visual Studio Code, PowerShell, Git for Windows | Local project setup, `create-next-app`, the `[Initial]` commit |
| Next.js 16.5.1, React 19, TypeScript, Tailwind CSS 4 | The web app |
| Vitest | Unit tests for the rules |
| Playwright (Chromium) | Screenshots used to check the dashboard visually |
| Render (free web service) | Hosting |

The model was selected manually; no tool picked models automatically.

## Key decisions

1. **Rules run on the feed's own clock, converted to UK time, and never blame residents for doses that were due before monitoring began.** Rules: [docs/ALERT-RULES.md](docs/ALERT-RULES.md). Code: [`src/lib/rules.ts`](src/lib/rules.ts). Introduced in commit `[Milestone 1]` (`7c067a5`). The edge case was found by running the simulator, and fixed with a test in `[Milestone 2]` (`8c313b4`). See the test *"doesn't credit a much later opening to a dose we never saw being due"* in [`tests/rules.test.ts`](tests/rules.test.ts).
2. **Duplicate fall reports count as one fall, and older messages can't overwrite newer ones.** The two `fall_detected` copies share `deviceId` + `occurredAt`. A snapshot sent before a `state_change` but arriving after it is ignored per device. See [`src/lib/state.ts`](src/lib/state.ts) and the tests *"treats the two copies of one report as one fall"* and *"ignores a snapshot that is older than a state change"*.
3. **One always-on Node server (Render) instead of serverless (e.g. Vercel).** The feed posts every 5 s and the rules need memory of what happened earlier (when the bed was left, which doses were taken). With serverless, each request could hit a fresh instance with empty memory. Render runs `next start` as one long-lived process, and the 5-second feed also keeps the free service awake. See [`src/lib/store.ts`](src/lib/store.ts) and [`render.yaml`](render.yaml).

The full AI conversation is in [`agent-sessions/`](agent-sessions/).

## Run it locally

Requires Node.js 20.9 or newer.

```bash
npm ci
npm run dev                 # http://localhost:3000
node scripts/simulate.mjs   # in a second terminal: sends a test scenario to localhost
npm test                    # rule tests
```

Simulator options: `--url <receiver>`, `--start 2026-12-10T08:50:00Z` (feed clock), `--speed 30` (30× faster), `--minutes 40`.

## Deploy (Render, from GitHub)

The deployment configuration is [`render.yaml`](render.yaml). It builds with `npm ci && npm run build` and runs `npm start` on Node 22.

1. Sign in at [render.com](https://render.com) with GitHub.
2. **New → Blueprint**, choose this repository, then **Apply**. Render reads `render.yaml` and creates the `care-home-monitor` web service.
3. Wait for the first deploy to finish. Open the `https://….onrender.com` URL and check that `/api/feed` returns `{"ok":true,…}`.
4. Register `https://….onrender.com/api/feed` as your receiving address (below).
5. Every push to `main` redeploys automatically.

Without the Blueprint: **New → Web Service**, pick the repo, Runtime **Node**, Build `npm ci && npm run build`, Start `npm start`, and add the environment variable `NODE_VERSION=22`.

**Any other Node host** (e.g. Azure App Service, Linux, Node 22): run `npm ci && npm run build`, then `npm start`. The app listens on `$PORT`. Run exactly **one** instance, because state is kept in memory.

### Register the receiving address

Run this yourself in PowerShell, using the email and personal token the organisers sent you. Never commit the token.

```powershell
$body = @{ email = "you@mail.bcu.ac.uk"; token = "YOUR-TOKEN"; endpoint1 = "https://<your-service>.onrender.com/api/feed"; endpoint2 = "" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "https://bcu-coding-hackthon-2026.azurewebsites.net/api/teams" -ContentType "application/json" -Body $body
```

Once heartbeats arrive, the feed button in the dashboard header shows the heartbeat count.

## Project layout

```
src/lib/config.ts      residents, routines, device IDs, alert thresholds
src/lib/layout.ts      floor plan, areas, furniture, position → place
src/lib/validate.ts    JSON Schema checks for feed messages
src/lib/state.ts       applies messages to the monitoring state
src/lib/rules.ts       traffic-light rules → dashboard data
src/lib/store.ts       one shared monitor per server; live updates
src/app/api/feed       receiving address (POST)
src/app/api/stream     live updates to the browser (Server-Sent Events)
src/app/api/state      current dashboard as JSON
src/app/api/ack        acknowledge an alert
src/components/        dashboard UI, resident cards, floor plan
scripts/simulate.mjs   feed simulator
tests/                 rule tests
docs/                  brief, alert rules, screenshots
agent-sessions/        exported AI conversations
```

## Limitations

- State is held in memory, so a restart or redeploy clears it. Doses due before the restart then show "before monitoring started" instead of being flagged.
- The receiver doesn't authenticate senders, because the feed provides no credentials. Anyone who knows the URL could post fake data.
- Alerts support staff; they don't replace scheduled checks.
