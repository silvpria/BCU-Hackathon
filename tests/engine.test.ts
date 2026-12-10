import { describe, expect, it } from "vitest";
import { MonitorEngine } from "../src/lib/engine";
import { runReplay } from "../src/lib/replay";
import { validateReport } from "../src/lib/reportSchema";

// A small synthetic day built from the brief's message format. December → UK time = UTC.
const day = "2026-12-11";
const iso = (ms: number) => new Date(ms).toISOString().replace(".000Z", "Z");
const at = (hhmmss: string) => Date.parse(`${day}T${hhmmss}Z`);

type Pos = { x: number; y: number };
function buildDay(opts: {
  from: string;
  to: string;
  pos?: (t: number) => Partial<Record<"wearable-01" | "wearable-02" | "wearable-03", Pos>>;
  events?: [string, object][];
}) {
  const msgs: object[] = [];
  const dev: Record<string, string> = {};
  for (const r of ["A", "B", "C"]) Object.assign(dev, { [`${r}-door`]: "closed", [`${r}-pillbox`]: "closed", [`${r}-kettle`]: "idle", [`${r}-bed`]: "unoccupied" });
  const events = (opts.events ?? []).map(([t, m]) => [at(t), m] as [number, Record<string, unknown>]).sort((a, b) => a[0] - b[0]);
  let e = 0;
  for (let t = at(opts.from); t <= at(opts.to); t += 5000) {
    while (e < events.length && events[e][0] <= t) {
      const [et, m] = events[e++];
      const msg = { ...m, time: iso(et) } as Record<string, unknown>;
      if (msg.type === "state_change") dev[msg.deviceId as string] = msg.state as string;
      if (msg.type === "fall_detected") msg.occurredAt ??= iso(et);
      msgs.push(msg);
    }
    const p = { "wearable-01": { x: 110, y: 258 }, "wearable-02": { x: 241, y: 92 }, "wearable-03": { x: 520, y: 260 }, ...opts.pos?.(t) };
    msgs.push({
      type: "state_snapshot",
      time: iso(t),
      devices: [...Object.entries(p).map(([deviceId, position]) => ({ deviceId, position })), ...Object.entries(dev).map(([deviceId, state]) => ({ deviceId, state }))],
    });
    if ((t / 1000) % 30 === 0) msgs.push({ type: "heartbeat" });
  }
  return msgs;
}

describe("replay report", () => {
  it("records first colours, then only changes, and is schema-valid", async () => {
    const { report } = await runReplay(buildDay({ from: "10:00:00", to: "10:05:00" }));
    expect(validateReport(report)).toEqual([]);
    // 3 residents + 3 rooms, all green, recorded once at the start – then nothing else.
    expect(report).toHaveLength(6);
    expect(report.every((r) => r.type === "alert" && r.color === "green" && r.time === "2026-12-11T10:00:00Z")).toBe(true);
  });

  it("a fall (sent twice) gives one red alert and one check_on_resident with the fall's location", async () => {
    const fall = { type: "fall_detected", deviceId: "wearable-01", occurredAt: "2026-12-11T10:01:00Z", position: { x: 110, y: 150 } };
    const msgs = buildDay({
      from: "10:00:00",
      to: "10:03:00",
      events: [
        ["10:01:00", fall],
        ["10:01:05", fall],
      ],
    });
    const { report, summary } = await runReplay(msgs);
    expect(summary.duplicateFalls).toBe(1);
    const alice = report.filter((r) => r.targetId === "resident-01");
    expect(alice).toContainEqual({ time: "2026-12-11T10:01:00Z", type: "alert", targetId: "resident-01", color: "red" });
    const actions = report.filter((r) => r.type === "action");
    expect(actions).toEqual([{ time: "2026-12-11T10:01:00Z", type: "action", targetId: "resident-01", action: "check_on_resident", locationId: "corridor" }]);
  });

  it("after a fall, walking back past the same spot later does not turn the alert red again", async () => {
    // Found replaying the organisers' Day 2 file: Priya was sent to the corridor every 45 min after one fall.
    const fall = { type: "fall_detected", deviceId: "wearable-01", occurredAt: "2026-12-11T10:01:00Z", position: { x: 110, y: 150 } };
    const corridor = { x: 110, y: 150 };
    const sofa = { x: 110, y: 258 };
    const posAt = (t: number) => {
      const m = (t - Date.parse("2026-12-11T10:00:00Z")) / 60000;
      // At the fall spot until 10:03, on the sofa, then walks back through the same spot at 10:50 and 11:30.
      return { "wearable-01": m < 3 || (m >= 50 && m < 51) || (m >= 90 && m < 91) ? corridor : sofa };
    };
    const { report } = await runReplay(buildDay({ from: "10:00:00", to: "11:45:00", pos: posAt, events: [["10:01:00", fall], ["10:01:05", fall]] }));
    const alice = report.filter((r) => r.targetId === "resident-01").map((r) => `${r.time.slice(11, 16)} ${r.type} ${r.color ?? r.action}`);
    expect(alice).toEqual(["10:00 alert green", "10:01 alert red", "10:01 action check_on_resident", "10:06 alert amber", "10:31 alert green"]);
  });

  it("a fall where the resident doesn't move stays red", async () => {
    const fall = { type: "fall_detected", deviceId: "wearable-01", occurredAt: "2026-12-11T10:01:00Z", position: { x: 110, y: 258 } };
    const { report } = await runReplay(buildDay({ from: "10:00:00", to: "11:00:00", events: [["10:01:00", fall]] }));
    expect(report.filter((r) => r.targetId === "resident-01").map((r) => r.color ?? r.action)).toEqual(["green", "red", "check_on_resident"]);
  });

  it("a nap much longer than usual → amber + check_on_resident in their room; a normal nap → nothing", async () => {
    // Organisers' Day 2: Daniel in bed 13:30–15:50 (usual nap 13:30–14:15).
    const inRoom = () => ({ "wearable-02": { x: 365, y: 70 } });
    const bedEvents = (until: string): [string, object][] => [
      ["13:30:00", { type: "state_change", deviceId: "B-bed", state: "occupied" }],
      [until, { type: "state_change", deviceId: "B-bed", state: "unoccupied" }],
    ];
    const long = await runReplay(buildDay({ from: "13:00:00", to: "16:00:00", pos: inRoom, events: [...bedEvents("15:50:00"), ["12:31:00", { type: "state_change", deviceId: "B-pillbox", state: "open" }]] }));
    expect(long.report.filter((r) => r.targetId === "resident-02").map((r) => `${r.time.slice(11, 16)} ${r.color ?? r.action} ${r.locationId ?? ""}`.trim())).toEqual([
      "13:00 green",
      "14:45 amber",
      "14:45 check_on_resident B",
      "15:50 green",
    ]);
    const normal = await runReplay(buildDay({ from: "13:00:00", to: "16:00:00", pos: inRoom, events: bedEvents("14:15:00") }));
    expect(normal.report.filter((r) => r.targetId === "resident-02")).toHaveLength(1);
  });

  it("medication: remind at +15 min (amber), check_on_resident at +60 min (red)", async () => {
    // Daniel's 12:30 dose; never taken.
    const { report } = await runReplay(buildDay({ from: "12:00:00", to: "13:35:00" }));
    expect(validateReport(report)).toEqual([]);
    const daniel = report.filter((r) => r.targetId === "resident-02");
    expect(daniel).toEqual([
      { time: "2026-12-11T12:00:00Z", type: "alert", targetId: "resident-02", color: "green" },
      { time: "2026-12-11T12:45:05Z", type: "alert", targetId: "resident-02", color: "amber" },
      { time: "2026-12-11T12:45:05Z", type: "action", targetId: "resident-02", action: "remind_resident_to_take_medication" },
      { time: "2026-12-11T13:30:05Z", type: "alert", targetId: "resident-02", color: "red" },
      { time: "2026-12-11T13:30:05Z", type: "action", targetId: "resident-02", action: "check_on_resident", locationId: "B" },
    ]);
  });

  it("medication taken in the window → no alert or action", async () => {
    const { report } = await runReplay(
      buildDay({ from: "12:00:00", to: "13:35:00", events: [["12:33:00", { type: "state_change", deviceId: "B-pillbox", state: "open" }], ["12:33:20", { type: "state_change", deviceId: "B-pillbox", state: "closed" }]] }),
    );
    expect(report.filter((r) => r.targetId === "resident-02")).toHaveLength(1); // just the initial green
    // Alice's 13:00 dose is in this window too and is NOT taken, so she (correctly) gets a reminder.
    expect(report.filter((r) => r.type === "action").map((r) => r.targetId)).toEqual(["resident-01"]);
  });

  it("kettle left on: room C amber at 5 min, red at 10, one check_device; green when it stops", async () => {
    const { report } = await runReplay(
      buildDay({
        from: "15:00:00",
        to: "15:20:00",
        pos: () => ({ "wearable-03": { x: 555, y: 80 } }),
        events: [["15:01:00", { type: "state_change", deviceId: "C-kettle", state: "heating" }], ["15:15:00", { type: "state_change", deviceId: "C-kettle", state: "idle" }]],
      }),
    );
    const roomC = report.filter((r) => r.targetId === "C" || r.targetId === "C-kettle");
    expect(roomC.map((r) => `${r.time.slice(11, 19)} ${r.type} ${r.color ?? r.action}`)).toEqual([
      "15:00:00 alert green",
      "15:06:00 alert amber",
      "15:06:00 action check_device",
      "15:11:00 alert red",
      "15:15:00 alert green",
    ]);
  });

  it("each replay starts from fresh state, separate from any other engine", async () => {
    const msgs = buildDay({ from: "12:00:00", to: "13:35:00" });
    const a = await runReplay(msgs);
    const b = await runReplay(msgs);
    expect(b.report).toEqual(a.report);
    const live = new MonitorEngine();
    live.tick(Date.now());
    expect(live.report()).toEqual([]);
  });

  it("an empty day gives []", async () => {
    expect((await runReplay([])).report).toEqual([]);
    expect((await runReplay([{ type: "heartbeat" }])).report).toEqual([]);
  });

  it("rejects a file that isn't an array", async () => {
    await expect(runReplay({ type: "state_snapshot" })).rejects.toThrow(/array/);
  });
});

describe("report validator", () => {
  it("catches wrong ID kinds and forbidden fields", () => {
    expect(validateReport([{ time: "2026-12-11T08:00:00Z", type: "alert", targetId: "Alice Morgan", color: "red" }])).toHaveLength(1);
    expect(validateReport([{ time: "2026-12-11T08:00:00Z", type: "action", targetId: "wearable-01", action: "check_on_resident" }])).toHaveLength(1);
    expect(validateReport([{ time: "2026-12-11T08:00:00Z", type: "action", targetId: "C-kettle", action: "check_device", locationId: "C" }])).toHaveLength(1);
    expect(validateReport([{ time: "2026-12-11T08:00:00Z", type: "action", targetId: "C-kettle", action: "check_device" }])).toEqual([]);
  });
});
