// Builds a synthetic full day of feed messages (for testing replay), in the brief's format.
//   npx tsx scripts/make-test-day.ts 2026-12-11 > test-data/synthetic-day.json
const day = process.argv[2] ?? "2026-12-11";
const iso = (ms: number) => new Date(ms).toISOString().replace(".000Z", "Z");
const at = (hm: string) => Date.parse(`${day}T${hm}:00Z`);
type P = { x: number; y: number };
const spot: Record<string, P> = {
  Abed: { x: 40, y: 70 }, Achair: { x: 160, y: 92 }, Bbed: { x: 365, y: 70 }, Bchair: { x: 241, y: 92 }, Cbed: { x: 445, y: 70 }, Cchair: { x: 558, y: 50 },
  Ckettle: { x: 555, y: 80 }, sofa: { x: 110, y: 258 }, table: { x: 520, y: 260 }, corridor: { x: 300, y: 158 }, exit: { x: 588, y: 160 },
};
// Where each resident is, by local time (HH:MM → place). Daniel misses his 12:30 dose; Priya leaves her kettle on;
// Alice gets up at night for 30 min; Daniel has a fall in the corridor at 16:00.
const plan: Record<string, [string, string][]> = {
  "wearable-01": [["00:00", "Abed"], ["02:00", "corridor"], ["02:30", "Abed"], ["07:30", "Achair"], ["09:00", "sofa"], ["12:00", "table"], ["14:00", "sofa"], ["21:30", "Abed"]],
  "wearable-02": [["00:00", "Bbed"], ["08:00", "Bchair"], ["10:00", "sofa"], ["13:30", "Bbed"], ["14:15", "Bchair"], ["15:55", "corridor"], ["16:10", "sofa"], ["22:00", "Bbed"]],
  "wearable-03": [["00:00", "Cbed"], ["06:45", "Cchair"], ["10:00", "Ckettle"], ["10:02", "table"], ["11:00", "Cchair"], ["14:00", "Cbed"], ["14:40", "table"], ["21:00", "Cbed"]],
};
const where = (w: string, t: number) => {
  let s = plan[w][0][1];
  for (const [hm, p] of plan[w]) if (at(hm) <= t) s = p;
  return spot[s];
};
const dev: Record<string, string> = {};
for (const r of ["A", "B", "C"]) Object.assign(dev, { [`${r}-door`]: "closed", [`${r}-pillbox`]: "closed", [`${r}-kettle`]: "idle", [`${r}-bed`]: "occupied" });
const changes: [string, string, string][] = [
  ["02:00", "A-bed", "unoccupied"], ["02:30", "A-bed", "occupied"], ["07:30", "A-bed", "unoccupied"], ["07:48", "A-pillbox", "open"], ["07:49", "A-pillbox", "closed"],
  ["08:00", "B-bed", "unoccupied"], ["09:05", "B-pillbox", "open"], ["09:06", "B-pillbox", "closed"], ["06:45", "C-bed", "unoccupied"], ["08:02", "C-pillbox", "open"], ["08:03", "C-pillbox", "closed"],
  ["10:00", "C-kettle", "heating"], ["10:14", "C-kettle", "idle"], ["13:02", "A-pillbox", "open"], ["13:03", "A-pillbox", "closed"], ["13:30", "B-bed", "occupied"], ["14:15", "B-bed", "unoccupied"],
  ["14:00", "C-bed", "occupied"], ["14:40", "C-bed", "unoccupied"], ["19:00", "B-pillbox", "open"], ["19:01", "B-pillbox", "closed"], ["19:31", "A-pillbox", "open"], ["19:32", "A-pillbox", "closed"],
  ["20:05", "C-pillbox", "open"], ["20:06", "C-pillbox", "closed"], ["21:00", "C-bed", "occupied"], ["21:30", "A-bed", "occupied"], ["22:00", "B-bed", "occupied"],
];
const msgs: object[] = [];
const ev = changes.map(([hm, id, st]) => [at(hm), id, st] as const).sort((a, b) => a[0] - b[0]);
let e = 0;
for (let t = at("00:00"); t < at("00:00") + 86400_000; t += 5000) {
  while (e < ev.length && ev[e][0] <= t) {
    const [ct, id, st] = ev[e++];
    dev[id] = st;
    msgs.push({ type: "state_change", time: iso(ct), deviceId: id, state: st });
  }
  if (t === at("16:00")) {
    const f = { type: "fall_detected", time: iso(t), deviceId: "wearable-02", occurredAt: iso(t), position: { x: 300, y: 158 } };
    msgs.push(f, { ...f, time: iso(t + 5000) });
  }
  msgs.push({
    type: "state_snapshot",
    time: iso(t),
    devices: [...["wearable-01", "wearable-02", "wearable-03"].map((w) => ({ deviceId: w, position: where(w, t) })), ...Object.entries(dev).map(([deviceId, state]) => ({ deviceId, state }))],
  });
}
process.stdout.write(JSON.stringify(msgs));
