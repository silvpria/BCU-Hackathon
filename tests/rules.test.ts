import { describe, expect, it } from "vitest";
import { locate } from "../src/lib/layout";
import { evaluate } from "../src/lib/rules";
import { applyMessage, emptyState, type MonitorState } from "../src/lib/state";
import { parseFeedMessage, type FeedMessage } from "../src/lib/validate";

// December, so UK local time == UTC (no BST offset).
const T = (hhmmss: string, day = "2026-12-10") => `${day}T${hhmmss}Z`;

type Pos = { x: number; y: number };
function snapshot(time: string, opts: { pos?: Partial<Record<1 | 2 | 3, Pos>>; dev?: Record<string, string> } = {}): FeedMessage {
  const pos = { 1: { x: 100, y: 250 }, 2: { x: 300, y: 250 }, 3: { x: 500, y: 250 }, ...opts.pos };
  const dev: Record<string, string> = {};
  for (const r of ["A", "B", "C"]) {
    dev[`${r}-door`] = "closed";
    dev[`${r}-pillbox`] = "closed";
    dev[`${r}-kettle`] = "idle";
    dev[`${r}-bed`] = "unoccupied";
  }
  Object.assign(dev, opts.dev);
  return {
    type: "state_snapshot",
    time,
    devices: [
      { deviceId: "wearable-01", position: pos[1] },
      { deviceId: "wearable-02", position: pos[2] },
      { deviceId: "wearable-03", position: pos[3] },
      ...Object.entries(dev).map(([deviceId, state]) => ({ deviceId, state })),
    ],
  };
}

function run(msgs: FeedMessage[], atTime: string): { s: MonitorState; d: ReturnType<typeof evaluate> } {
  const s = emptyState();
  // Pretend each message arrived exactly at its feed time, and we evaluate at `atTime`.
  for (const m of msgs) {
    const wall = Date.parse(m.time);
    s.lastMessageAt = wall;
    applyMessage(s, m, wall);
  }
  // Snapshots keep arriving every 5 s in reality; keep wearables fresh unless a test says otherwise.
  for (const w of Object.values(s.wearables)) w.updatedAt = Date.parse(atTime);
  return { s, d: evaluate(s, Date.parse(atTime)) };
}
const resident = (d: ReturnType<typeof evaluate>, id: string) => d.residents.find((r) => r.id === id)!;
const ids = (d: ReturnType<typeof evaluate>, id: string) => resident(d, id).alerts.map((a) => a.id.split(":")[0]);

describe("validation", () => {
  it("accepts the brief's examples", () => {
    expect(parseFeedMessage(snapshot(T("10:00:05"))).kind).toBe("message");
    expect(parseFeedMessage({ type: "state_change", time: T("10:00:07"), deviceId: "B-door", state: "open" }).kind).toBe("message");
    expect(
      parseFeedMessage({ type: "fall_detected", time: T("10:00:08"), deviceId: "wearable-01", occurredAt: T("10:00:08"), position: { x: 115, y: 150 } }).kind,
    ).toBe("message");
    expect(parseFeedMessage({ type: "heartbeat" }).kind).toBe("heartbeat");
  });
  it("rejects wrong states, wrong case, extra fields and non-UTC times", () => {
    expect(parseFeedMessage({ type: "state_change", time: T("10:00:07"), deviceId: "B-kettle", state: "open" }).kind).toBe("invalid");
    expect(parseFeedMessage({ type: "state_change", time: T("10:00:07"), deviceId: "b-door", state: "open" }).kind).toBe("invalid");
    expect(parseFeedMessage({ type: "state_change", time: T("10:00:07"), deviceId: "B-door", state: "open", x: 1 }).kind).toBe("invalid");
    expect(parseFeedMessage({ type: "state_change", time: "2026-12-10T10:00:07+01:00", deviceId: "B-door", state: "open" }).kind).toBe("invalid");
    expect(parseFeedMessage({ type: "fall_detected", time: T("10:00:08"), deviceId: "resident-01", occurredAt: T("10:00:08"), position: { x: 1, y: 1 } }).kind).toBe("invalid");
  });
});

describe("layout", () => {
  it("maps positions to areas", () => {
    expect(locate({ x: 100, y: 150 }).area).toBe("corridor");
    expect(locate({ x: 350, y: 60 }).area).toBe("B");
    expect(locate({ x: 480, y: 245 }).area).toBe("lounge");
    expect(locate({ x: 30, y: 60 }).near).toBe("bed");
    expect(locate({ x: 590, y: 160 }).atExit).toBe(true);
    expect(locate({ x: 620, y: 160 }).area).toBe("outside");
  });
});

describe("falls", () => {
  it("treats the two copies of one report as one fall, red until acknowledged", () => {
    const fall = (time: string): FeedMessage => ({ type: "fall_detected", time, deviceId: "wearable-01", occurredAt: T("10:00:08"), position: { x: 115, y: 150 } });
    const { s, d } = run([snapshot(T("10:00:05")), fall(T("10:00:08")), fall(T("10:00:13"))], T("10:00:15"));
    expect(s.falls).toHaveLength(1);
    expect(s.counts.duplicates).toBe(1);
    expect(resident(d, "resident-01").level).toBe("red");
    expect(resident(d, "resident-01").alerts[0].detail).toContain("Corridor");
    s.acks[s.falls[0].id] = { at: 0, by: "Test" };
    expect(resident(evaluate(s, Date.parse(T("10:00:20"))), "resident-01").level).toBe("green");
  });
});

describe("ordering", () => {
  it("ignores a snapshot that is older than a state change already applied", () => {
    const { s } = run(
      [snapshot(T("10:00:00")), { type: "state_change", time: T("10:00:07"), deviceId: "B-door", state: "open" }, snapshot(T("10:00:05"))],
      T("10:00:08"),
    );
    expect(s.devices["B-door"].state).toBe("open");
  });
});

describe("medication", () => {
  // Alice: 07:45, 13:00, 19:30. Monitoring starts 06:00.
  const start = snapshot(T("06:00:00"));
  const open = (time: string): FeedMessage => ({ type: "state_change", time, deviceId: "A-pillbox", state: "open" });
  const status = (d: ReturnType<typeof evaluate>, i = 0) => resident(d, "resident-01").doses[i].status;

  it("on time inside ±15 min is green", () => {
    const { d } = run([start, open(T("07:50:00"))], T("08:00:00"));
    expect(status(d)).toBe("taken");
    expect(resident(d, "resident-01").level).toBe("green");
  });
  it("amber when overdue, red when missed after 1 hour", () => {
    expect(status(run([start], T("08:10:00")).d)).toBe("overdue");
    expect(resident(run([start], T("08:10:00")).d, "resident-01").level).toBe("amber");
    expect(status(run([start], T("08:46:00")).d)).toBe("missed");
    expect(resident(run([start], T("08:46:00")).d, "resident-01").level).toBe("red");
  });
  it("taken late (between +15 and +60) is recorded amber but raises no active alert", () => {
    const { d } = run([start, open(T("08:20:00"))], T("08:30:00"));
    expect(status(d)).toBe("taken-late");
    expect(resident(d, "resident-01").level).toBe("green");
  });
  it("flags a pillbox opening when no dose is due", () => {
    const { d } = run([start, open(T("10:30:00"))], T("10:35:00"));
    expect(ids(d, "resident-01")).toContain("med-unexpected");
  });
  it("doesn't credit a much later opening to a dose we never saw being due", () => {
    const { d } = run([snapshot(T("08:50:00")), open(T("09:16:00"))], T("09:20:00"));
    expect(status(d)).toBe("unknown");
    expect(ids(d, "resident-01")).toContain("med-unexpected");
  });
  it("doesn't blame a dose whose window opened before monitoring started", () => {
    const { d } = run([snapshot(T("09:00:00"))], T("09:10:00"));
    expect(status(d)).toBe("unknown");
    expect(resident(d, "resident-01").level).toBe("green");
  });
});

describe("night and location", () => {
  it("Alice out of bed at night: amber, then red after 20 min", () => {
    // Alice's night: 22:30 → 07:00. She's in bed, then gets up at 02:00.
    const base = [
      snapshot(T("01:00:00"), { pos: { 1: { x: 40, y: 70 } }, dev: { "A-bed": "occupied" } }),
      { type: "state_change", time: T("02:00:00"), deviceId: "A-bed", state: "unoccupied" } as FeedMessage,
    ];
    expect(resident(run(base, T("02:05:00")).d, "resident-01").level).toBe("amber");
    expect(resident(run(base, T("02:25:00")).d, "resident-01").level).toBe("red");
  });
  it("leaving the building is red; being by the exit in the day is amber", () => {
    expect(resident(run([snapshot(T("11:00:00"), { pos: { 2: { x: 640, y: 160 } } })], T("11:00:01")).d, "resident-02").level).toBe("red");
    expect(resident(run([snapshot(T("11:00:00"), { pos: { 2: { x: 590, y: 160 } } })], T("11:00:01")).d, "resident-02").level).toBe("amber");
  });
  it("Daniel's usual nap is not an alert", () => {
    const { d } = run([snapshot(T("13:40:00"), { pos: { 2: { x: 360, y: 70 } }, dev: { "B-bed": "occupied" } })], T("13:50:00"));
    expect(resident(d, "resident-02").level).toBe("green");
    expect(resident(d, "resident-02").activity).toMatch(/nap/);
  });
  it("kettle heating for 10+ minutes turns the ROOM indicator red, not the resident", () => {
    const { d } = run(
      [snapshot(T("15:00:00"), { pos: { 3: { x: 550, y: 90 } } }), { type: "state_change", time: T("15:01:00"), deviceId: "C-kettle", state: "heating" }],
      T("15:12:00"),
    );
    expect(resident(d, "resident-03").roomLevel).toBe("red");
    expect(resident(d, "resident-03").level).toBe("green");
    expect(d.targets.C).toBe("red");
  });
  it("still in bed an hour after usual rising time is amber", () => {
    const { d } = run([snapshot(T("06:00:00"), { pos: { 3: { x: 440, y: 70 } }, dev: { "C-bed": "occupied" } })], T("07:50:00"));
    expect(ids(d, "resident-03")).toContain("not-up");
  });
});
