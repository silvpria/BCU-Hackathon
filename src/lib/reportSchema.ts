// Checks a report against the Stage 2 result schema AND the Stage 1 ID tables
// (the schema alone can't tell a resident ID from a wearable ID). Used by tests and the replay page.

import { RESIDENTS, ROOM_DEVICE_IDS, WEARABLE_IDS } from "./config";

const RESIDENT_IDS = RESIDENTS.map((r) => r.id as string);
const LOCATION_IDS = ["A", "B", "C", "corridor", "lounge"];
const DEVICE_IDS = [...ROOM_DEVICE_IDS, ...WEARABLE_IDS];
const TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

export function validateReport(report: unknown): string[] {
  const errors: string[] = [];
  if (!Array.isArray(report)) return ["Report must be a JSON array"];
  let prev = -Infinity;
  report.forEach((r, i) => {
    const at = `Record ${i + 1}`;
    if (typeof r !== "object" || r === null) return errors.push(`${at}: not an object`);
    const o = r as Record<string, unknown>;
    const allowed = ["time", "type", "targetId", "color", "action", "locationId"];
    const extra = Object.keys(o).filter((k) => !allowed.includes(k));
    if (extra.length) errors.push(`${at}: unexpected field(s) ${extra.join(", ")}`);
    if (typeof o.time !== "string" || !TIME_RE.test(o.time)) errors.push(`${at}: time must be UTC ending in Z`);
    else {
      const t = Date.parse(o.time);
      if (t < prev) errors.push(`${at}: out of time order`);
      prev = t;
    }
    if (typeof o.targetId !== "string" || !o.targetId) errors.push(`${at}: targetId required`);
    if (o.type === "alert") {
      if (!["green", "amber", "red"].includes(o.color as string)) errors.push(`${at}: alert needs color green/amber/red`);
      if ("action" in o || "locationId" in o) errors.push(`${at}: alert must not have action or locationId`);
      if (![...RESIDENT_IDS, ...LOCATION_IDS].includes(o.targetId as string)) errors.push(`${at}: alert targetId must be a resident or location ID`);
    } else if (o.type === "action") {
      if ("color" in o) errors.push(`${at}: action must not have color`);
      const a = o.action;
      if (a === "check_on_resident" || a === "remind_resident_to_take_medication") {
        if (!RESIDENT_IDS.includes(o.targetId as string)) errors.push(`${at}: ${a} targetId must be a resident ID`);
      } else if (a === "check_device") {
        if (!DEVICE_IDS.includes(o.targetId as string)) errors.push(`${at}: check_device targetId must be a device ID`);
      } else errors.push(`${at}: unknown action "${String(a)}"`);
      if ("locationId" in o) {
        if (a !== "check_on_resident") errors.push(`${at}: only check_on_resident may have locationId`);
        else if (!LOCATION_IDS.includes(o.locationId as string)) errors.push(`${at}: locationId must be a Stage 1 location ID`);
      }
    } else errors.push(`${at}: type must be alert or action`);
  });
  return errors;
}
