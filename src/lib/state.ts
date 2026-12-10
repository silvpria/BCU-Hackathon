// The monitoring state built up from feed messages, and how each message updates it.
// Pure functions over a plain object, so the rules and tests can use it without a server.

import { RESIDENT_BY_WEARABLE, THRESHOLDS, type ResidentId, type RoomId } from "./config";

const FALL_MOVED_AWAY = THRESHOLDS.fallMovedAway;
import type { Position } from "./layout";
import type { FeedMessage } from "./validate";

export interface DeviceReading {
  state: string;
  /** Feed time when the device entered this state (or when we first saw it). */
  since: number;
  /** True if `since` is when we first saw the state, so the real start may be earlier. */
  sinceIsFirstSeen: boolean;
  /** Feed time of the newest message applied to this device. */
  updatedAt: number;
}

export interface WearableReading {
  position: Position;
  updatedAt: number;
}

export interface FallReport {
  id: string;
  deviceId: string;
  residentId: ResidentId;
  occurredAt: number;
  position: Position;
  firstReceivedAt: number; // wall clock
  copies: number;
  /** Feed time when the wearable was first seen well away from the fall position (sticky). */
  movedAwayAt?: number;
}

export interface LogEntry {
  id: number;
  at: number; // feed time
  level: "info" | "green" | "amber" | "red";
  residentId?: ResidentId;
  room?: RoomId;
  text: string;
}

export interface Ack {
  at: number; // wall clock
  by: string;
}

export interface MonitorState {
  /** Feed time of the first device message, so we don't blame residents for doses before we were watching. */
  monitoringSince?: number;
  /** Newest feed `time` seen, and the wall-clock moment we received it. */
  feedTime?: number;
  feedTimeReceivedAt?: number;
  lastMessageAt?: number; // wall clock, any message including heartbeats
  lastDeviceMessageAt?: number; // wall clock
  lastHeartbeatAt?: number; // wall clock
  counts: { snapshots: number; changes: number; falls: number; heartbeats: number; rejected: number; duplicates: number };
  devices: Record<string, DeviceReading>;
  wearables: Record<string, WearableReading>;
  falls: FallReport[];
  /** Feed times at which each room's pillbox was seen to open. */
  pillboxOpenings: Record<RoomId, number[]>;
  acks: Record<string, Ack>;
  log: LogEntry[];
  recentMessages: { at: number; ok: boolean; summary: string }[];
  nextLogId: number;
}

export const emptyState = (): MonitorState => ({
  counts: { snapshots: 0, changes: 0, falls: 0, heartbeats: 0, rejected: 0, duplicates: 0 },
  devices: {},
  wearables: {},
  falls: [],
  pillboxOpenings: { A: [], B: [], C: [] },
  acks: {},
  log: [],
  recentMessages: [],
  nextLogId: 1,
});

const LOG_LIMIT = 400;
const RECENT_LIMIT = 40;

export function addLog(s: MonitorState, e: Omit<LogEntry, "id">) {
  s.log.unshift({ ...e, id: s.nextLogId++ });
  if (s.log.length > LOG_LIMIT) s.log.length = LOG_LIMIT;
}

export function noteMessage(s: MonitorState, wall: number, ok: boolean, summary: string) {
  s.recentMessages.unshift({ at: wall, ok, summary });
  if (s.recentMessages.length > RECENT_LIMIT) s.recentMessages.length = RECENT_LIMIT;
}

const DEVICE_WORDS: Record<string, Record<string, string>> = {
  door: { open: "door opened", closed: "door closed" },
  pillbox: { open: "pillbox opened", closed: "pillbox closed" },
  kettle: { heating: "kettle switched on", idle: "kettle stopped heating" },
  bed: { occupied: "bed now occupied", unoccupied: "bed now empty" },
};

/** Apply one room-device reading. Older readings than what we already have are ignored. */
function applyRoomDevice(s: MonitorState, deviceId: string, state: string, t: number, fromChange: boolean) {
  const prev = s.devices[deviceId];
  if (prev && t < prev.updatedAt) return; // out of order — keep the newer reading
  const room = deviceId[0] as RoomId;
  const kind = deviceId.slice(2);
  if (!prev) {
    s.devices[deviceId] = { state, since: t, sinceIsFirstSeen: !fromChange, updatedAt: t };
    if (fromChange && kind === "pillbox" && state === "open") s.pillboxOpenings[room].push(t);
    return;
  }
  prev.updatedAt = t;
  if (prev.state === state) return;
  prev.state = state;
  prev.since = t;
  prev.sinceIsFirstSeen = false;
  if (kind === "pillbox" && state === "open") s.pillboxOpenings[room].push(t);
  addLog(s, {
    at: t,
    level: "info",
    room,
    text: `Room ${room}: ${DEVICE_WORDS[kind]?.[state] ?? `${kind} ${state}`}`,
  });
}

/** Update the state with one validated message. `wall` is the server clock when it arrived. */
export function applyMessage(s: MonitorState, m: FeedMessage, wall: number): string {
  const t = Date.parse(m.time);
  if (s.feedTime === undefined || t >= s.feedTime) {
    s.feedTime = t;
    s.feedTimeReceivedAt = wall;
  }
  s.monitoringSince ??= t;
  s.lastDeviceMessageAt = wall;

  switch (m.type) {
    case "state_snapshot": {
      s.counts.snapshots++;
      for (const d of m.devices) {
        if ("position" in d) {
          const prev = s.wearables[d.deviceId];
          if (!prev || t >= prev.updatedAt) {
            s.wearables[d.deviceId] = { position: d.position, updatedAt: t };
            // Once a resident has walked away from where a fall was reported, remember it –
            // walking back past the same spot later must not turn the alert red again.
            for (const f of s.falls)
              if (f.deviceId === d.deviceId && f.movedAwayAt === undefined && t > f.occurredAt &&
                  Math.hypot(d.position.x - f.position.x, d.position.y - f.position.y) > FALL_MOVED_AWAY)
                f.movedAwayAt = t;
          }
        } else {
          applyRoomDevice(s, d.deviceId, d.state, t, false);
        }
      }
      return `snapshot (${m.devices.length} readings)`;
    }
    case "state_change": {
      s.counts.changes++;
      applyRoomDevice(s, m.deviceId, m.state, t, true);
      return `${m.deviceId} → ${m.state}`;
    }
    case "fall_detected": {
      const occurredAt = Date.parse(m.occurredAt);
      const id = `fall:${m.deviceId}:${m.occurredAt}`;
      const existing = s.falls.find((f) => f.id === id);
      if (existing) {
        // Second copy of the same report: same deviceId + occurredAt. Not a new fall.
        existing.copies++;
        s.counts.duplicates++;
        return `fall_detected ${m.deviceId} (repeat copy, ignored)`;
      }
      s.counts.falls++;
      const resident = RESIDENT_BY_WEARABLE[m.deviceId];
      s.falls.unshift({
        id,
        deviceId: m.deviceId,
        residentId: resident.id,
        occurredAt,
        position: m.position,
        firstReceivedAt: wall,
        copies: 1,
      });
      s.monitoringSince = Math.min(s.monitoringSince, occurredAt);
      return `fall_detected ${m.deviceId}`;
    }
  }
}

/** Drop data older than ~2 days so memory stays flat on a long-running server. */
export function prune(s: MonitorState, now: number) {
  const cutoff = now - 2 * 24 * 3600_000;
  for (const r of ["A", "B", "C"] as RoomId[])
    s.pillboxOpenings[r] = s.pillboxOpenings[r].filter((t) => t >= cutoff);
  s.falls = s.falls.filter((f) => f.occurredAt >= cutoff || !s.acks[f.id]);
}
