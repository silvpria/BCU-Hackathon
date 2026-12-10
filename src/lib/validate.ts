// Validates one feed message against the JSON Schema in the brief.
// Hand-written (no dependency) so the error messages are readable on the dashboard.

import { ROOM_DEVICE_STATES, WEARABLE_IDS, type RoomDeviceKind } from "./config";
import type { Position } from "./layout";

export type FeedMessage =
  | {
      type: "state_snapshot";
      time: string;
      devices: ({ deviceId: string; position: Position } | { deviceId: string; state: string })[];
    }
  | { type: "state_change"; time: string; deviceId: string; state: string }
  | { type: "fall_detected"; time: string; deviceId: string; occurredAt: string; position: Position };

export type ParseResult =
  | { kind: "heartbeat"; raw: unknown }
  | { kind: "message"; message: FeedMessage }
  | { kind: "invalid"; error: string };

const UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function checkKeys(o: Record<string, unknown>, allowed: string[], where: string) {
  const extra = Object.keys(o).filter((k) => !allowed.includes(k));
  if (extra.length) throw new Error(`${where}: unexpected field(s) ${extra.join(", ")}`);
  const missing = allowed.filter((k) => !(k in o));
  if (missing.length) throw new Error(`${where}: missing field(s) ${missing.join(", ")}`);
}

function checkTime(v: unknown, where: string) {
  if (typeof v !== "string" || !UTC_RE.test(v) || Number.isNaN(Date.parse(v)))
    throw new Error(`${where}: must be a UTC date-time ending in Z`);
}

function checkPosition(v: unknown, where: string) {
  if (!isObj(v)) throw new Error(`${where}: position must be an object`);
  checkKeys(v, ["x", "y"], where);
  if (typeof v.x !== "number" || typeof v.y !== "number" || !Number.isFinite(v.x) || !Number.isFinite(v.y))
    throw new Error(`${where}: x and y must be numbers`);
}

function checkWearable(v: unknown, where: string) {
  if (!WEARABLE_IDS.includes(v as never)) throw new Error(`${where}: unknown wearable "${String(v)}"`);
}

/** Room devices are "<A|B|C>-<kind>" with a kind-specific set of states. IDs are case-sensitive. */
export function checkRoomDevice(deviceId: unknown, state: unknown, where: string) {
  if (typeof deviceId !== "string") throw new Error(`${where}: deviceId must be a string`);
  const m = /^([ABC])-(door|pillbox|kettle|bed)$/.exec(deviceId);
  if (!m) throw new Error(`${where}: unknown room device "${deviceId}"`);
  const allowed = ROOM_DEVICE_STATES[m[2] as RoomDeviceKind];
  if (typeof state !== "string" || !allowed.includes(state))
    throw new Error(`${where}: "${String(state)}" is not a valid state for ${deviceId} (${allowed.join(" / ")})`);
}

export function parseFeedMessage(body: unknown): ParseResult {
  if (!isObj(body)) return { kind: "invalid", error: "Body must be a JSON object" };
  if (body.type === "heartbeat") return { kind: "heartbeat", raw: body };
  try {
    switch (body.type) {
      case "state_snapshot": {
        checkKeys(body, ["type", "time", "devices"], "state_snapshot");
        checkTime(body.time, "state_snapshot.time");
        if (!Array.isArray(body.devices)) throw new Error("state_snapshot.devices must be an array");
        body.devices.forEach((d, i) => {
          const where = `devices[${i}]`;
          if (!isObj(d)) throw new Error(`${where}: must be an object`);
          if ("position" in d) {
            checkKeys(d, ["deviceId", "position"], where);
            checkWearable(d.deviceId, where);
            checkPosition(d.position, `${where}.position`);
          } else {
            checkKeys(d, ["deviceId", "state"], where);
            checkRoomDevice(d.deviceId, d.state, where);
          }
        });
        return { kind: "message", message: body as FeedMessage };
      }
      case "state_change": {
        checkKeys(body, ["type", "time", "deviceId", "state"], "state_change");
        checkTime(body.time, "state_change.time");
        checkRoomDevice(body.deviceId, body.state, "state_change");
        return { kind: "message", message: body as FeedMessage };
      }
      case "fall_detected": {
        checkKeys(body, ["type", "time", "deviceId", "occurredAt", "position"], "fall_detected");
        checkTime(body.time, "fall_detected.time");
        checkTime(body.occurredAt, "fall_detected.occurredAt");
        checkWearable(body.deviceId, "fall_detected.deviceId");
        checkPosition(body.position, "fall_detected.position");
        return { kind: "message", message: body as FeedMessage };
      }
      default:
        return { kind: "invalid", error: `Unknown message type "${String(body.type)}"` };
    }
  } catch (e) {
    return { kind: "invalid", error: (e as Error).message };
  }
}
