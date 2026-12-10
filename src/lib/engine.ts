// The monitoring engine: one instance per run. It owns the state, applies messages,
// evaluates the rules, and turns changes into staff messages in the Stage 2 result format:
//   - "alert":  a resident's or room's indicator changed colour (first colour, then changes only)
//   - "action": the system asks staff to do something (issued once per alert episode)
// It never reads the real clock – the caller passes the time – so the live feed (server clock)
// and replays (simulated time from the file) run exactly the same code.

import type { ActionType, Alert, Dashboard, Level, LocationId } from "./rules";
import { evaluate } from "./rules";
import { addLog, applyMessage, emptyState, noteMessage, prune, type MonitorState } from "./state";
import { fmtClock, isoUtc } from "./time";
import { parseFeedMessage } from "./validate";
import { RESIDENTS } from "./config";

/** One record exactly as the Stage 2 result schema allows. */
export interface ReportRecord {
  time: string;
  type: "alert" | "action";
  targetId: string;
  color?: Level;
  action?: ActionType;
  locationId?: LocationId;
}

/** A record plus what staff see on the website. */
export interface StaffMessage {
  id: number;
  at: number; // simulated/feed time (ms)
  record: ReportRecord;
  text: string;
  level: Level;
  alertId?: string;
  residentId?: string;
}

const TARGET_LABEL: Record<string, string> = {
  ...Object.fromEntries(RESIDENTS.map((r) => [r.id, r.name])),
  A: "Room A",
  B: "Room B",
  C: "Room C",
};

const ACTION_TEXT: Record<ActionType, string> = {
  check_on_resident: "Go and check on",
  remind_resident_to_take_medication: "Remind to take medication:",
  check_device: "Check device",
};

const LOCATION_TEXT: Record<LocationId, string> = { A: "Room A", B: "Room B", C: "Room C", corridor: "the corridor", lounge: "the lounge" };

export class MonitorEngine {
  state: MonitorState = emptyState();
  messages: StaffMessage[] = [];
  private colours = new Map<string, Level>();
  private activeAlerts = new Map<string, Alert>();
  private issued = new Map<string, Set<string>>(); // alertId → action keys already issued this episode
  private nextId = 1;

  constructor(private opts: { maxMessages?: number; log?: boolean } = {}) {}

  /** Apply one incoming body (any JSON). `clock` is the receiving time in ms. */
  ingest(body: unknown, clock: number): { status: number; result: Record<string, unknown>; kind: string } {
    const s = this.state;
    s.lastMessageAt = clock;
    const parsed = parseFeedMessage(body);
    if (parsed.kind === "heartbeat") {
      s.counts.heartbeats++;
      s.lastHeartbeatAt = clock;
      noteMessage(s, clock, true, "heartbeat");
      return { status: 200, result: { ok: true, received: "heartbeat" }, kind: "heartbeat" };
    }
    if (parsed.kind === "invalid") {
      s.counts.rejected++;
      noteMessage(s, clock, false, parsed.error);
      return { status: 400, result: { ok: false, error: parsed.error }, kind: "invalid" };
    }
    const summary = applyMessage(s, parsed.message, clock);
    noteMessage(s, clock, true, summary);
    return { status: 200, result: { ok: true, received: parsed.message.type }, kind: parsed.message.type };
  }

  acknowledge(alertId: string, by: string, clock: number): boolean {
    const s = this.state;
    if (s.acks[alertId]) return false;
    const alert = this.activeAlerts.get(alertId);
    s.acks[alertId] = { at: clock, by };
    if (alert)
      addLog(s, {
        at: this.lastNow ?? clock,
        level: "info",
        residentId: alert.residentId,
        room: alert.room,
        text: `${by} acknowledged: ${alert.title}${alert.resolveOnAck ? " (resolved)" : ""}`,
      });
    return true;
  }

  private lastNow?: number;

  /** Evaluate the rules at `clock`, record colour changes and new actions. Returns the dashboard. */
  tick(clock: number): Dashboard {
    const s = this.state;
    let d = evaluate(s, clock);
    const now = d.now;
    this.lastNow = now;
    const time = isoUtc(now);

    // Nothing to report until device data has arrived.
    if (s.monitoringSince !== undefined) {
      // 1. Indicator colours: first colour for each target, then only changes.
      for (const [target, level] of Object.entries(d.targets)) {
        if (this.colours.get(target) === level) continue;
        const first = !this.colours.has(target);
        this.colours.set(target, level);
        const cause = d.alerts.find((a) => a.targetId === target && a.level === level);
        this.push({
          at: now,
          level,
          record: { time, type: "alert", targetId: target, color: level },
          text: `${TARGET_LABEL[target] ?? target} ${first ? "is" : "is now"} ${level.toUpperCase()}${cause ? ` – ${cause.title}` : level === "green" ? " – all clear" : ""}`,
          alertId: cause?.id,
          residentId: cause?.residentId ?? (target.startsWith("resident-") ? target : undefined),
        });
      }

      // 2. Actions: once per alert episode (a new episode starts when the alert has cleared and comes back).
      for (const a of d.alerts) {
        if (!a.action) continue;
        const key = `${a.action.action}|${a.action.targetId}`;
        let done = this.issued.get(a.id);
        if (!done) this.issued.set(a.id, (done = new Set()));
        if (done.has(key)) continue;
        done.add(key);
        const rec: ReportRecord = { time, type: "action", targetId: a.action.targetId, action: a.action.action };
        if (a.action.action === "check_on_resident" && a.action.locationId) rec.locationId = a.action.locationId;
        const who = TARGET_LABEL[a.action.targetId] ?? a.action.targetId;
        this.push({
          at: now,
          level: a.level,
          record: rec,
          text: `${ACTION_TEXT[a.action.action]} ${who}${rec.locationId ? ` in ${LOCATION_TEXT[rec.locationId]}` : ""} – ${a.title}`,
          alertId: a.id,
          residentId: a.residentId,
        });
      }
    }

    // 3. Activity log: alerts starting, changing level and clearing.
    const current = new Map(d.alerts.map((a) => [a.id, a]));
    let logged = false;
    if (this.opts.log !== false) {
      for (const [id, a] of current) {
        const before = this.activeAlerts.get(id);
        if (!before || before.level !== a.level) {
          logged = true;
          addLog(s, {
            at: now,
            level: a.level,
            residentId: a.residentId,
            room: a.room,
            text: `${before ? "Now " + a.level.toUpperCase() + ": " : ""}${a.title} – ${a.detail}`,
          });
        }
      }
      for (const [id, a] of this.activeAlerts)
        if (!current.has(id)) {
          logged = true;
          addLog(s, { at: now, level: "green", residentId: a.residentId, room: a.room, text: `Cleared at ${fmtClock(now)}: ${a.title}` });
        }
    }
    for (const id of this.issued.keys()) if (!current.has(id)) this.issued.delete(id);
    this.activeAlerts = current;
    prune(s, now);
    if (logged) d = { ...d, log: s.log.slice(0, 120) };
    return d;
  }

  private push(m: Omit<StaffMessage, "id">) {
    this.messages.push({ ...m, id: this.nextId++ });
    const max = this.opts.maxMessages;
    if (max && this.messages.length > max) this.messages.splice(0, this.messages.length - max);
  }

  /** The report: records only, in time order, exactly the schema's fields. */
  report(): ReportRecord[] {
    return this.messages.map((m) => m.record);
  }
}
