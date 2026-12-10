// Historical replay: feed a day's messages through a FRESH MonitorEngine, in file order,
// with the messages' own `time` values as the clock. No real-time waiting.
// Between messages the clock is stepped in 5-second ticks so time-based rules
// (overdue doses, kettle left on, night out of bed…) fire at the right simulated moment.
// At every step the engine only knows the messages already processed.

import { MonitorEngine, type ReportRecord, type StaffMessage } from "./engine";

export interface ReplaySummary {
  messages: number;
  deviceMessages: number;
  heartbeats: number;
  rejected: number;
  duplicateFalls: number;
  firstTime?: string;
  lastTime?: string;
  alerts: number;
  actions: number;
  byAction: Record<string, number>;
  errors: string[];
}

export interface ReplayResult {
  report: ReportRecord[];
  messages: StaffMessage[];
  summary: ReplaySummary;
}

const STEP = 5000;
/** Don't step through more than 6 h of silence tick by tick; jump in 1-minute steps instead. */
const MAX_FINE_GAP = 6 * 3600_000;

function messageTime(m: unknown): number | undefined {
  if (typeof m !== "object" || m === null) return undefined;
  const t = (m as { time?: unknown }).time;
  if (typeof t !== "string") return undefined;
  const ms = Date.parse(t);
  return Number.isNaN(ms) ? undefined : ms;
}

/**
 * Replay an array of feed messages. Yields to the caller every `chunk` messages
 * (so a browser can update a progress bar); `onProgress(done, total)` is called each time.
 */
export async function runReplay(
  input: unknown,
  onProgress?: (done: number, total: number) => void | Promise<void>,
  chunk = 1000,
): Promise<ReplayResult> {
  if (!Array.isArray(input)) throw new Error("The file must contain one JSON array of feed messages.");
  const engine = new MonitorEngine({ log: false });
  const errors: string[] = [];
  let clock: number | undefined;
  let firstTime: number | undefined;
  let deviceMessages = 0;

  for (let i = 0; i < input.length; i++) {
    const m = input[i];
    const isHeartbeat = typeof m === "object" && m !== null && (m as { type?: unknown }).type === "heartbeat";
    const t = isHeartbeat ? undefined : messageTime(m);

    if (t !== undefined) {
      if (clock === undefined) clock = t;
      // Advance simulated time up to this message, ticking on the way.
      if (t > clock) {
        const gap = t - clock;
        const step = gap > MAX_FINE_GAP ? 60_000 : STEP;
        for (let c = clock + step; c < t; c += step) engine.tick(c);
        clock = t;
      }
      firstTime ??= t;
    }

    const at = clock ?? Date.parse("1970-01-01T00:00:00Z");
    const r = engine.ingest(m, at);
    if (r.kind === "invalid" && errors.length < 20) errors.push(`Message ${i + 1}: ${String(r.result.error)}`);
    if (r.kind !== "invalid" && r.kind !== "heartbeat") deviceMessages++;
    if (clock !== undefined) engine.tick(clock);

    if (onProgress && (i + 1) % chunk === 0) await onProgress(i + 1, input.length);
  }
  if (onProgress) await onProgress(input.length, input.length);

  const report = engine.report();
  const byAction: Record<string, number> = {};
  for (const r of report) if (r.type === "action") byAction[r.action!] = (byAction[r.action!] ?? 0) + 1;
  const s = engine.state;
  return {
    report,
    messages: engine.messages,
    summary: {
      messages: input.length,
      deviceMessages,
      heartbeats: s.counts.heartbeats,
      rejected: s.counts.rejected,
      duplicateFalls: s.counts.duplicates,
      firstTime: firstTime !== undefined ? new Date(firstTime).toISOString() : undefined,
      lastTime: clock !== undefined ? new Date(clock).toISOString() : undefined,
      alerts: report.filter((r) => r.type === "alert").length,
      actions: report.filter((r) => r.type === "action").length,
      byAction,
      errors,
    },
  };
}
