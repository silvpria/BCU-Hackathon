#!/usr/bin/env node
// Feed simulator for testing the receiver without the live competition feed.
// Sends messages in the brief's exact format: a state_snapshot every 5 s, state_change on
// every device change, fall_detected twice (5 s apart), and heartbeats every 30 s.
//
//   node scripts/simulate.mjs                               # → http://localhost:3000/api/feed, real time
//   node scripts/simulate.mjs --url https://<site>/api/feed --start 2026-12-10T08:50:00Z --speed 20
//
// --start  feed clock start (UTC). Default: now.
// --speed  how many feed seconds pass per real second (default 1). Snapshots still go every 5 feed-seconds.
// --minutes  stop after this many feed minutes (default 60).

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
const URL_ = args.url ?? "http://localhost:3000/api/feed";
const SPEED = Number(args.speed ?? 1);
const START = args.start ? Date.parse(args.start) : Date.now();
const MINUTES = Number(args.minutes ?? 60);

const iso = (ms) => new Date(Math.round(ms / 1000) * 1000).toISOString().replace(".000Z", "Z");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function post(msg) {
  try {
    const r = await fetch(URL_, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(msg) });
    const text = await r.text();
    console.log(`${r.status} ${msg.type}${msg.deviceId ? " " + msg.deviceId : ""}${msg.state ? " → " + msg.state : ""}  ${r.ok ? "" : text}`);
  } catch (e) {
    console.error(`POST failed: ${e.message}`);
  }
}

// Places residents walk between.
const SPOTS = {
  Abed: { x: 40, y: 70 }, Achair: { x: 160, y: 92 }, Akettle: { x: 160, y: 80 },
  Bbed: { x: 365, y: 70 }, Bchair: { x: 241, y: 92 }, Bkettle: { x: 240, y: 85 },
  Cbed: { x: 445, y: 70 }, Cchair: { x: 558, y: 50 }, Ckettle: { x: 555, y: 80 },
  sofa: { x: 110, y: 258 }, table: { x: 520, y: 260 }, tv: { x: 105, y: 290 },
  corridorA: { x: 100, y: 155 }, corridorB: { x: 300, y: 158 }, exit: { x: 588, y: 160 }, outside: { x: 640, y: 160 },
};

const people = {
  "wearable-01": { pos: { ...SPOTS.sofa }, target: SPOTS.sofa },
  "wearable-02": { pos: { ...SPOTS.Bchair }, target: SPOTS.Bchair },
  "wearable-03": { pos: { ...SPOTS.table }, target: SPOTS.table },
};
const devices = {};
for (const r of ["A", "B", "C"]) Object.assign(devices, { [`${r}-door`]: "closed", [`${r}-pillbox`]: "closed", [`${r}-kettle`]: "idle", [`${r}-bed`]: "unoccupied" });

// Scenario, in feed minutes from the start. Designed to show every colour quickly.
const scenario = [
  [0.2, () => set("B-kettle", "heating")],
  [1.5, () => set("B-kettle", "idle")],
  [2, () => goto("wearable-01", "corridorA")],
  [3, () => fall("wearable-01")],
  [4, () => goto("wearable-03", "Ckettle")],
  [4.5, () => set("C-door", "open")],
  [5, () => set("C-kettle", "heating")],
  [6, () => goto("wearable-03", "table")],
  [7, () => set("C-door", "closed")],
  [9, () => post({ type: "state_change", time: iso(feedNow()), deviceId: "C-kettle", state: "boiling" })], // invalid on purpose
  [14, () => set("C-kettle", "idle")],
  [16, () => goto("wearable-02", "exit")],
  [20, () => goto("wearable-02", "outside")],
  [23, () => goto("wearable-02", "corridorB")],
  [25, () => goto("wearable-02", "Bchair")],
  [26, () => set("A-pillbox", "open")], // unexpected opening for Alice (no dose due)
  [26.3, () => set("A-pillbox", "closed")],
  [28, () => goto("wearable-01", "Abed")],
  [29, () => set("A-bed", "occupied")],
];

let startReal = Date.now();
const feedNow = () => START + (Date.now() - startReal) * SPEED;

function set(id, state) {
  devices[id] = state;
  return post({ type: "state_change", time: iso(feedNow()), deviceId: id, state });
}
function goto(w, spot) {
  people[w].target = SPOTS[spot];
}
async function fall(w) {
  const occurredAt = iso(feedNow());
  const position = { x: Math.round(people[w].pos.x), y: Math.round(people[w].pos.y) };
  await post({ type: "fall_detected", time: occurredAt, deviceId: w, occurredAt, position });
  await sleep(5000 / SPEED);
  await post({ type: "fall_detected", time: iso(feedNow()), deviceId: w, occurredAt, position });
}

function step() {
  for (const p of Object.values(people)) {
    const dx = p.target.x - p.pos.x, dy = p.target.y - p.pos.y;
    const dist = Math.hypot(dx, dy);
    const stride = 30; // units per snapshot
    if (dist <= stride) p.pos = { ...p.target };
    else p.pos = { x: p.pos.x + (dx / dist) * stride, y: p.pos.y + (dy / dist) * stride };
  }
}

async function main() {
  console.log(`Simulating → ${URL_}  start ${iso(START)}  speed ×${SPEED}`);
  startReal = Date.now();
  let nextSnap = 0, nextBeat = 0, i = 0;
  while ((feedNow() - START) / 60000 < MINUTES) {
    const elapsedMin = (feedNow() - START) / 60000;
    while (i < scenario.length && scenario[i][0] <= elapsedMin) scenario[i++][1]();
    if (feedNow() >= START + nextSnap) {
      step();
      await post({
        type: "state_snapshot",
        time: iso(feedNow()),
        devices: [
          ...Object.entries(people).map(([deviceId, p]) => ({ deviceId, position: { x: Math.round(p.pos.x), y: Math.round(p.pos.y) } })),
          ...Object.entries(devices).map(([deviceId, state]) => ({ deviceId, state })),
        ],
      });
      nextSnap += 5000;
    }
    if (Date.now() - startReal >= nextBeat) {
      await post({ type: "heartbeat", time: iso(Date.now()) });
      nextBeat += 30000;
    }
    await sleep(Math.max(20, 1000 / SPEED / 2));
  }
}
main();
