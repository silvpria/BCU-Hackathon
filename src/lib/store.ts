// The live monitor: one MonitorEngine per server process, driven by the server clock.
// Kept on globalThis so every route bundle (and dev hot-reloads) share it.
// It runs UNATTENDED: a timer evaluates the rules every 2 s whether or not anyone has the
// website open, so staff messages are generated as soon as a situation arises.
// Needs a long-running Node server (`next start`), not serverless functions – see README.

import { MonitorEngine, type StaffMessage } from "./engine";
import type { Dashboard } from "./rules";

export type LiveDashboard = Dashboard & { messages: StaffMessage[] };
type Listener = (d: LiveDashboard) => void;

class LiveMonitor {
  engine = new MonitorEngine({ maxMessages: 2000 });
  private listeners = new Set<Listener>();
  private last?: LiveDashboard;
  private lastLoggedId = 0;

  constructor() {
    const timer = setInterval(() => this.publish(), 2000);
    timer.unref?.();
  }

  get state() {
    return this.engine.state;
  }

  ingest(body: unknown) {
    const r = this.engine.ingest(body, Date.now());
    if (r.kind === "heartbeat") console.log(`[heartbeat] ${new Date().toISOString()}`);
    else if (r.kind === "invalid") console.warn(`[feed] rejected: ${String(r.result.error)}`);
    if (r.kind !== "heartbeat") this.publish();
    return { status: r.status, result: r.result };
  }

  acknowledge(alertId: string, by: string) {
    const changed = this.engine.acknowledge(alertId, by, Date.now());
    this.publish();
    return changed;
  }

  snapshot(): LiveDashboard {
    return this.last ?? this.publish();
  }

  /** Evaluate now (records staff messages), then push to any open dashboards. */
  publish(): LiveDashboard {
    const d = this.engine.tick(Date.now());
    // Staff messages also go to the server log, so they exist even with no browser open.
    for (const m of this.engine.messages) {
      if (m.id <= this.lastLoggedId) continue;
      this.lastLoggedId = m.id;
      console.log(`[staff-message] ${JSON.stringify(m.record)} ${m.text}`);
    }
    const live: LiveDashboard = { ...d, messages: this.engine.messages.slice(-150).reverse() };
    this.last = live;
    for (const l of this.listeners) {
      try {
        l(live);
      } catch {
        this.listeners.delete(l);
      }
    }
    return live;
  }

  subscribe(l: Listener) {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}

const g = globalThis as unknown as { __careHomeLiveMonitor?: LiveMonitor };
export const monitor: LiveMonitor = (g.__careHomeLiveMonitor ??= new LiveMonitor());
