// One monitor per server process. Kept on globalThis so every route bundle (and dev
// hot-reloads) share the same state. Needs a long-running Node server (`next start`),
// not serverless functions – see README "Deployment".

import { evaluate, type Alert, type Dashboard } from "./rules";
import { addLog, applyMessage, emptyState, noteMessage, prune, type MonitorState } from "./state";
import { fmtClock } from "./time";
import { parseFeedMessage } from "./validate";

type Listener = (d: Dashboard) => void;

class Monitor {
  state: MonitorState = emptyState();
  private listeners = new Set<Listener>();
  private activeAlerts = new Map<string, Alert>();
  private timer: ReturnType<typeof setInterval>;

  constructor() {
    // Re-evaluate every 2 s so time-based rules (overdue doses, kettle, night) move on
    // even when no message arrives, then push the result to open dashboards.
    this.timer = setInterval(() => this.publish(), 2000);
    this.timer.unref?.();
  }

  ingest(body: unknown): { status: number; result: Record<string, unknown> } {
    const wall = Date.now();
    const s = this.state;
    s.lastMessageAt = wall;
    const parsed = parseFeedMessage(body);
    if (parsed.kind === "heartbeat") {
      s.counts.heartbeats++;
      s.lastHeartbeatAt = wall;
      console.log(`[heartbeat] ${new Date(wall).toISOString()}`);
      noteMessage(s, wall, true, "heartbeat");
      return { status: 200, result: { ok: true, received: "heartbeat" } };
    }
    if (parsed.kind === "invalid") {
      s.counts.rejected++;
      noteMessage(s, wall, false, parsed.error);
      console.warn(`[feed] rejected: ${parsed.error}`);
      this.publish();
      return { status: 400, result: { ok: false, error: parsed.error } };
    }
    const summary = applyMessage(s, parsed.message, wall);
    noteMessage(s, wall, true, summary);
    this.publish();
    return { status: 200, result: { ok: true, received: parsed.message.type } };
  }

  acknowledge(alertId: string, by: string) {
    const s = this.state;
    if (s.acks[alertId]) return false;
    const d = evaluate(s, Date.now());
    const alert = d.alerts.find((a) => a.id === alertId) ?? this.activeAlerts.get(alertId);
    s.acks[alertId] = { at: Date.now(), by };
    if (alert)
      addLog(s, {
        at: d.now,
        level: "info",
        residentId: alert.residentId,
        room: alert.room,
        text: `${by} acknowledged: ${alert.title}${alert.resolveOnAck ? " (resolved)" : ""}`,
      });
    this.publish();
    return true;
  }

  snapshot(): Dashboard {
    return evaluate(this.state, Date.now());
  }

  /** Evaluate, log alerts that started or ended, and notify dashboards. */
  publish() {
    const s = this.state;
    const d = evaluate(s, Date.now());
    const now = new Map(d.alerts.map((a) => [a.id, a]));
    for (const [id, a] of now) {
      const before = this.activeAlerts.get(id);
      if (!before || before.level !== a.level)
        addLog(s, {
          at: d.now,
          level: a.level,
          residentId: a.residentId,
          room: a.room,
          text: `${before ? "Now " + a.level.toUpperCase() + ": " : ""}${a.title} – ${a.detail}`,
        });
    }
    for (const [id, a] of this.activeAlerts)
      if (!now.has(id))
        addLog(s, {
          at: d.now,
          level: "green",
          residentId: a.residentId,
          room: a.room,
          text: `Cleared at ${fmtClock(d.now)}: ${a.title}`,
        });
    this.activeAlerts = now;
    prune(s, d.now);
    const fresh = evaluate(s, Date.now()); // includes the log lines just added
    for (const l of this.listeners) {
      try {
        l(fresh);
      } catch {
        this.listeners.delete(l);
      }
    }
  }

  subscribe(l: Listener) {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  reset() {
    this.state = emptyState();
    this.activeAlerts.clear();
    this.publish();
  }
}

const g = globalThis as unknown as { __careHomeMonitor?: Monitor };
export const monitor: Monitor = (g.__careHomeMonitor ??= new Monitor());
