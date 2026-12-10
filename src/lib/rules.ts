// Traffic-light rules. Turns MonitorState into what staff see, and into the
// alert/action messages the engine records. Same code for the live feed and replays.
// Every rule is listed, with its reasoning, in docs/ALERT-RULES.md.

import { RESIDENTS, THRESHOLDS as T, type Resident, type ResidentId, type RoomId } from "./config";
import { describeLocation, locate, type AreaId, type Located, type Position } from "./layout";
import type { MonitorState } from "./state";
import { addDays, fmtClock, fmtDuration, hhmmToMinutes, localToUtc, toLocal } from "./time";

export type Level = "green" | "amber" | "red";
export const LEVEL_RANK: Record<Level, number> = { green: 0, amber: 1, red: 2 };
const worst = (levels: Level[]): Level =>
  levels.reduce<Level>((a, b) => (LEVEL_RANK[b] > LEVEL_RANK[a] ? b : a), "green");

export type AlertCategory = "fall" | "medication" | "night" | "location" | "kettle" | "sensor" | "routine" | "feed";

export type ActionType = "check_on_resident" | "remind_resident_to_take_medication" | "check_device";
/** Stage 1 location IDs usable in an action. */
export type LocationId = "A" | "B" | "C" | "corridor" | "lounge";

export interface ActionSpec {
  action: ActionType;
  /** Resident ID for check_on_resident / remind…, device ID for check_device. */
  targetId: string;
  locationId?: LocationId;
}

export interface Alert {
  id: string;
  level: Exclude<Level, "green">;
  category: AlertCategory;
  /** Which indicator this alert colours: a resident ID or a room location ID. Absent = whole-system (feed). */
  targetId?: ResidentId | RoomId;
  residentId?: ResidentId;
  room?: RoomId;
  title: string;
  detail: string;
  since: number;
  /** If true, acknowledging resolves it (an event staff have dealt with). Otherwise ack only marks it as seen. */
  resolveOnAck: boolean;
  /** What the system asks staff to do. Issued once per alert episode, the first time it is attached. */
  action?: ActionSpec;
  acknowledged?: { at: number; by: string };
}

export type DoseStatus =
  | "upcoming"
  | "due"
  | "overdue"
  | "missed"
  | "taken"
  | "taken-early"
  | "taken-late"
  | "taken-after-limit"
  | "unknown";

export interface DoseView {
  time: string;
  scheduledAt: number;
  status: DoseStatus;
  level: Level | "grey";
  takenAt?: number;
  label: string;
}

export interface ResidentView {
  id: ResidentId;
  name: string;
  room: RoomId;
  /** Colour of the resident's own indicator (person-related alerts). */
  level: Level;
  /** Colour of their room's indicator (device-related alerts in the room). */
  roomLevel: Level;
  noData: boolean;
  position?: Position;
  location?: Located;
  locationText: string;
  activity: string;
  isNight: boolean;
  alerts: Alert[];
  roomAlerts: Alert[];
  doses: DoseView[];
  devices: Record<"door" | "pillbox" | "kettle" | "bed", { state?: string; since?: number }>;
  napNote: string;
}

export interface FeedHealth {
  level: Level | "grey";
  text: string;
  lastMessageAgoSec?: number;
  lastHeartbeatAgoSec?: number;
}

export interface Dashboard {
  now: number;
  localTime: string;
  overall: Level;
  feed: FeedHealth;
  residents: ResidentView[];
  /** Colour of every indicator (resident IDs and room IDs) that has data. */
  targets: Record<string, Level>;
  alerts: Alert[];
  falls: { id: string; residentId: ResidentId; occurredAt: number; position: Position; locationText: string; acknowledged: boolean }[];
  log: MonitorState["log"];
  recentMessages: MonitorState["recentMessages"];
  counts: MonitorState["counts"];
  monitoringSince?: number;
}

/** Current care-home time: the feed's clock, moved on by however long it's been since the last message. */
export function feedNow(s: MonitorState, wall: number): number {
  if (s.feedTime === undefined || s.feedTimeReceivedAt === undefined) return wall;
  return s.feedTime + Math.max(0, wall - s.feedTimeReceivedAt);
}

/** Stage 1 location ID for "go here". Outside the building → corridor, where the outside door is. */
export function toLocationId(area: AreaId | undefined): LocationId | undefined {
  if (!area) return undefined;
  return area === "outside" ? "corridor" : area;
}

/** Night for this resident: usual bedtime + 1 h until usual rising − 30 min (local time). */
export function nightWindow(r: Resident, now: number): { isNight: boolean; start: number; end: number } {
  const { date, minutes } = toLocal(now);
  const startMin = hhmmToMinutes(r.goesToBed) + T.nightStartsAfterBed;
  const endMin = hhmmToMinutes(r.getsUp) - T.nightEndsBeforeRise;
  if (minutes < endMin) {
    return { isNight: true, start: localToUtc(addDays(date, -1), startMin), end: localToUtc(date, endMin) };
  }
  const start = localToUtc(date, startMin);
  const end = localToUtc(addDays(date, 1), endMin);
  return { isNight: minutes >= startMin, start, end };
}

function inNap(r: Resident, minutes: number) {
  return r.naps.some((n) => minutes >= hhmmToMinutes(n.from) - 15 && minutes <= hhmmToMinutes(n.to) + 15);
}

/** Medication for today: match pillbox openings to scheduled doses and grade each one. */
export function evaluateDoses(
  r: Resident,
  openings: number[],
  now: number,
  monitoringSince: number | undefined,
  currentLocation?: LocationId,
): { doses: DoseView[]; alerts: Alert[] } {
  const { date } = toLocal(now);
  const alerts: Alert[] = [];
  const used = new Set<number>();
  const min = 60_000;
  const schedule = r.medication.map((t) => localToUtc(date, hhmmToMinutes(t)));
  const endOfDay = localToUtc(addDays(date, 1), 0);
  const forResident = { targetId: r.id, residentId: r.id } as const;

  const doses: DoseView[] = r.medication.map((time, i) => {
    const at = schedule[i];
    // A missed-dose alert stays up until the next dose's window opens (or midnight after the last dose).
    const missedUntil = i + 1 < schedule.length ? schedule[i + 1] - T.medWindowBefore * min : endOfDay;
    const watched = monitoringSince !== undefined && monitoringSince <= at - T.medWindowBefore * min;
    // Credit window: up to 1 h early, and up to 2 h late if we were watching when the dose fell due.
    const lastCredit = at + (watched ? T.medLateCredit : T.medDeadline) * min;
    const opening = openings.find((o) => !used.has(o) && o >= at - T.medEarlyCredit * min && o <= lastCredit && o <= now);
    const base = { time, scheduledAt: at };
    if (opening !== undefined) {
      used.add(opening);
      const lateBy = (opening - at) / min;
      if (lateBy < -T.medWindowBefore)
        return { ...base, takenAt: opening, status: "taken-early", level: "amber", label: `Taken early at ${fmtClock(opening)}` };
      if (lateBy <= T.medWindowAfter)
        return { ...base, takenAt: opening, status: "taken", level: "green", label: `Taken at ${fmtClock(opening)}` };
      if (lateBy <= T.medDeadline)
        return { ...base, takenAt: opening, status: "taken-late", level: "amber", label: `Taken late at ${fmtClock(opening)}` };
      if (now - opening < 60 * min)
        alerts.push({
          id: `med-after-limit:${r.id}:${date}:${time}`,
          level: "amber",
          category: "medication",
          ...forResident,
          title: `${time} dose taken after the 1-hour limit`,
          detail: `Pillbox opened at ${fmtClock(opening)}, ${Math.round(lateBy)} min after the scheduled time. Check with the nurse in charge.`,
          since: opening,
          resolveOnAck: true,
        });
      return { ...base, takenAt: opening, status: "taken-after-limit", level: "red", label: `Taken ${Math.round(lateBy)} min late (${fmtClock(opening)})` };
    }

    if (!watched)
      return now < at - T.medWindowBefore * min
        ? { ...base, status: "upcoming", level: "grey", label: `Due ${time}` }
        : { ...base, status: "unknown", level: "grey", label: "Before monitoring started" };

    const lateBy = (now - at) / min;
    if (lateBy < -T.medWindowBefore) return { ...base, status: "upcoming", level: "grey", label: `Due ${time}` };
    if (lateBy <= T.medWindowAfter) return { ...base, status: "due", level: "green", label: "Due now" };
    if (lateBy <= T.medDeadline) {
      alerts.push({
        id: `med-overdue:${r.id}:${date}:${time}`,
        level: "amber",
        category: "medication",
        ...forResident,
        title: `${time} medication not taken yet`,
        detail: `${Math.round(lateBy)} min past the scheduled time and the pillbox hasn't been opened. It must be taken by ${fmtClock(at + T.medDeadline * min)}.`,
        since: at + T.medWindowAfter * min,
        resolveOnAck: false,
        action: { action: "remind_resident_to_take_medication", targetId: r.id },
      });
      return { ...base, status: "overdue", level: "amber", label: `Overdue – take by ${fmtClock(at + T.medDeadline * min)}` };
    }
    if (now < missedUntil)
      alerts.push({
        id: `med-missed:${r.id}:${date}:${time}`,
        level: "red",
        category: "medication",
        ...forResident,
        title: `${time} medication missed`,
        detail: `Pillbox not opened within 1 hour of ${time}. Go and see ${r.shortName}.`,
        since: at + T.medDeadline * min,
        resolveOnAck: true,
        action: { action: "check_on_resident", targetId: r.id, locationId: currentLocation },
      });
    return { ...base, status: "missed", level: "red", label: "Missed" };
  });

  // Openings that didn't match any dose: possible double dose, or the box being fiddled with.
  for (const o of openings) {
    if (used.has(o) || now - o > T.unexpectedPillboxMinutes * min || o > now) continue;
    const nearAnyDose = r.medication.some((time) => {
      const at = localToUtc(toLocal(o).date, hhmmToMinutes(time));
      const watched = monitoringSince !== undefined && monitoringSince <= at - T.medWindowBefore * min;
      return o >= at - T.medEarlyCredit * min && o <= at + (watched ? T.medLateCredit : T.medDeadline) * min;
    });
    if (nearAnyDose) continue;
    alerts.push({
      id: `med-unexpected:${r.id}:${o}`,
      level: "amber",
      category: "medication",
      ...forResident,
      title: "Pillbox opened when no dose was due",
      detail: `Opened at ${fmtClock(o)}. Check no extra dose was taken.`,
      since: o,
      resolveOnAck: true,
      action: { action: "check_device", targetId: `${r.room}-pillbox` },
    });
  }
  return { doses, alerts };
}

function activityText(r: Resident, bed: string | undefined, loc: Located | undefined, isNight: boolean, minutes: number) {
  if (!loc) return "No location data";
  const inOwnRoom = loc.area === r.room;
  if (bed === "occupied" && inOwnRoom) {
    if (isNight) return "In bed for the night";
    if (inNap(r, minutes)) return "Resting – usual nap time";
    return "In bed";
  }
  if (loc.area === "outside") return "Outside the building";
  if (inOwnRoom) return "In own room";
  if (loc.area === "lounge") return "In the lounge";
  if (loc.area === "corridor") return "In the corridor";
  return `In Room ${loc.area}`;
}

export function evaluate(s: MonitorState, wall: number): Dashboard {
  const now = feedNow(s, wall);
  const min = 60_000;
  const { minutes } = toLocal(now);
  const all: Alert[] = [];

  // Feed health is judged on the receiving clock: it's about whether messages are arriving.
  let feed: FeedHealth;
  if (s.lastMessageAt === undefined) {
    feed = { level: "grey", text: "Waiting for the first message from the feed" };
  } else {
    const ago = (wall - (s.lastDeviceMessageAt ?? s.lastMessageAt)) / 1000;
    const hb = s.lastHeartbeatAt !== undefined ? (wall - s.lastHeartbeatAt) / 1000 : undefined;
    const level: Level = ago >= T.feedStaleRedSec ? "red" : ago >= T.feedStaleAmberSec ? "amber" : "green";
    feed = {
      level,
      text:
        s.lastDeviceMessageAt === undefined
          ? "Connected (heartbeats only, no device data yet)"
          : level === "green"
            ? "Live"
            : `No device data for ${fmtDuration(ago * 1000)}`,
      lastMessageAgoSec: Math.round(ago),
      lastHeartbeatAgoSec: hb === undefined ? undefined : Math.round(hb),
    };
    if (level !== "green" && s.lastDeviceMessageAt !== undefined)
      all.push({
        id: "feed-stale",
        level,
        category: "feed",
        title: "Device feed has gone quiet",
        detail: `No device messages for ${fmtDuration(ago * 1000)}. The information on screen may be out of date – check residents in person.`,
        since: wall - ago * 1000,
        resolveOnAck: false,
      });
  }

  const targets: Record<string, Level> = {};

  const residents: ResidentView[] = RESIDENTS.map((r) => {
    const alerts: Alert[] = [];
    const dev = (k: string) => s.devices[`${r.room}-${k}`];
    const bed = dev("bed");
    const door = dev("door");
    const kettle = dev("kettle");
    const pillbox = dev("pillbox");
    const w = s.wearables[r.wearable];
    const loc = w ? locate(w.position, T.exitProximity) : undefined;
    const here = toLocationId(loc?.area);
    const night = nightWindow(r, now);
    const isNight = night.isNight;
    const name = r.shortName;
    const forResident = { targetId: r.id, residentId: r.id } as const;
    const forRoom = { targetId: r.room, residentId: r.id, room: r.room } as const;

    // --- Falls. Red, and staff are sent to where the device reported it.
    // With nobody acknowledging (unattended / replay), the alert eases only if the wearable
    // shows the resident moving normally again: amber after 5 min, cleared after 30 min.
    for (const f of s.falls.filter((f) => f.residentId === r.id)) {
      if (s.acks[f.id]) continue;
      const fallLoc = locate(f.position, T.exitProximity);
      const where = describeLocation(fallLoc);
      const sinceFall = (now - f.occurredAt) / min;
      // Sticky: set (in state.ts) the first time the wearable is seen well away from the fall position.
      const movedAway = f.movedAwayAt !== undefined && f.movedAwayAt <= now;
      if (movedAway && sinceFall >= T.fallClearMinutes) continue;
      const easing = movedAway && sinceFall >= T.fallAmberMinutes;
      alerts.push({
        id: f.id,
        level: easing ? "amber" : "red",
        category: "fall",
        ...forResident,
        title: easing ? "Possible fall – now moving again" : "Possible fall",
        detail: easing
          ? `Fall reported at ${fmtClock(f.occurredAt)} in ${where}; ${name} has since moved to ${loc ? describeLocation(loc) : "elsewhere"}. Confirm ${name} is unhurt.`
          : `Wearable reported a possible fall at ${fmtClock(f.occurredAt)} in ${where}. Go and check on ${name}.`,
        since: f.occurredAt,
        resolveOnAck: true,
        action: { action: "check_on_resident", targetId: r.id, locationId: toLocationId(fallLoc.area) },
      });
    }

    // --- Location.
    if (w) {
      const staleSec = (now - w.updatedAt) / 1000;
      if (staleSec >= T.wearableStaleAmberSec) {
        const red = staleSec >= T.wearableStaleRedSec;
        alerts.push({
          id: `wearable-stale:${r.id}`,
          level: red ? "red" : "amber",
          category: "sensor",
          ...forResident,
          title: "Wearable not reporting",
          detail: `No position from ${name}'s wearable for ${fmtDuration(staleSec * 1000)}. Last seen in ${describeLocation(loc!)}.`,
          since: w.updatedAt,
          resolveOnAck: false,
          action: red ? { action: "check_device", targetId: r.wearable } : undefined,
        });
      }
      if (loc!.area === "outside")
        alerts.push({
          id: `outside:${r.id}`,
          level: "red",
          category: "location",
          ...forResident,
          title: "Left the building",
          detail: `${name}'s wearable is outside the care home (x ${Math.round(w.position.x)}, y ${Math.round(w.position.y)}).`,
          since: w.updatedAt,
          resolveOnAck: false,
          action: { action: "check_on_resident", targetId: r.id, locationId: "corridor" },
        });
      else if (loc!.atExit)
        alerts.push({
          id: `exit:${r.id}`,
          level: isNight ? "red" : "amber",
          category: "location",
          ...forResident,
          title: isNight ? "At the outside door during the night" : "Near the outside door",
          detail: `${name} is in the corridor by the outside door.`,
          since: w.updatedAt,
          resolveOnAck: false,
          action: isNight ? { action: "check_on_resident", targetId: r.id, locationId: "corridor" } : undefined,
        });
      const otherRoom = (["A", "B", "C"] as RoomId[]).find((x) => x === loc!.area && x !== r.room);
      if (otherRoom)
        alerts.push({
          id: `other-room:${r.id}`,
          level: isNight ? "red" : "amber",
          category: "location",
          ...forResident,
          title: `In another resident's room (Room ${otherRoom})`,
          detail: `${name} is in Room ${otherRoom}${isNight ? " during the night" : ""}.`,
          since: w.updatedAt,
          resolveOnAck: false,
          action: isNight ? { action: "check_on_resident", targetId: r.id, locationId: otherRoom } : undefined,
        });
    }

    // --- Night: out of bed. Measured from whichever is later: leaving the bed, or night starting.
    if (isNight && bed?.state === "unoccupied") {
      const from = Math.max(bed.since, night.start);
      const red = (now - from) / min >= T.outOfBedNightRed;
      const where = loc ? describeLocation(loc) : "unknown location";
      alerts.push({
        id: `night-out-of-bed:${r.id}`,
        level: red ? "red" : "amber",
        category: "night",
        ...forResident,
        title: "Out of bed during the night",
        detail: `Bed empty for ${fmtDuration(now - from)}${bed.sinceIsFirstSeen ? " or more" : ""}. Now in ${where}.`,
        since: from,
        resolveOnAck: false,
        action: red ? { action: "check_on_resident", targetId: r.id, locationId: here } : undefined,
      });
    }

    // --- Morning: still in bed well after usual rising time.
    const riseMin = hhmmToMinutes(r.getsUp);
    if (!isNight && bed?.state === "occupied" && minutes >= riseMin + T.notUpAmber && minutes < 12 * 60) {
      const riseAt = localToUtc(toLocal(now).date, riseMin);
      if (bed.since < riseAt)
        alerts.push({
          id: `not-up:${r.id}`,
          level: "amber",
          category: "routine",
          ...forResident,
          title: "Not up yet",
          detail: `Still in bed more than an hour after ${name}'s usual time (${r.getsUp}).`,
          since: riseAt + T.notUpAmber * min,
          resolveOnAck: false,
          action: { action: "check_on_resident", targetId: r.id, locationId: r.room },
        });
    }

    // --- Daytime: in bed much longer than the usual nap (or at all, for someone who doesn't nap).
    // Found in the organisers' Day 2 data: Daniel's 13:30 nap lasted until 15:50 (usually 14:15).
    const bedMin = hhmmToMinutes(r.goesToBed);
    if (!isNight && bed?.state === "occupied" && loc?.area === r.room && minutes >= riseMin && minutes < bedMin) {
      const today = toLocal(now).date;
      const riseAt = localToUtc(today, riseMin);
      const notUpCase = bed.since < riseAt && minutes < 12 * 60; // handled by "Not up yet"
      if (!notUpCase) {
        const from = Math.max(bed.since, riseAt);
        const fromMin = toLocal(from).minutes;
        const nap = r.naps.find((n) => fromMin >= hhmmToMinutes(n.from) - T.napStartTolerance && fromMin <= hhmmToMinutes(n.to));
        const limit = nap ? localToUtc(today, hhmmToMinutes(nap.to) + T.napOverrun) : from + T.daytimeRestLimit * min;
        if (now >= limit)
          alerts.push({
            id: `long-rest:${r.id}:${from}`,
            level: "amber",
            category: "routine",
            ...forResident,
            title: nap ? "Resting much longer than usual" : "In bed during the day",
            detail: nap
              ? `In bed since ${fmtClock(from)}; ${name}'s nap usually ends around ${nap.to}.`
              : `In bed since ${fmtClock(from)} (${fmtDuration(now - from)}). ${name} ${r.naps.length ? "isn't due a nap now" : "doesn't usually nap"}.`,
            since: limit,
            resolveOnAck: false,
            action: { action: "check_on_resident", targetId: r.id, locationId: r.room },
          });
      }
    }

    // --- Medication (resident indicator).
    const med = evaluateDoses(r, s.pillboxOpenings[r.room], now, s.monitoringSince, here);
    alerts.push(...med.alerts);

    // ===== Room indicator: devices in the room =====
    if (isNight && door?.state === "open" && (now - Math.max(door.since, night.start)) / min >= T.doorOpenNightAmber)
      alerts.push({
        id: `night-door:${r.room}`,
        level: "amber",
        category: "night",
        ...forRoom,
        title: `Room ${r.room} door open overnight`,
        detail: `Open since ${fmtClock(door.since)}.`,
        since: door.since,
        resolveOnAck: false,
        action: { action: "check_device", targetId: `${r.room}-door` },
      });

    if (kettle?.state === "heating") {
      const mins = (now - kettle.since) / min;
      if (mins >= T.kettleAmber) {
        alerts.push({
          id: `kettle-long:${r.room}`,
          level: mins >= T.kettleRed ? "red" : "amber",
          category: "kettle",
          ...forRoom,
          title: "Kettle heating for a long time",
          detail: `Room ${r.room} kettle has been heating for ${fmtDuration(now - kettle.since)}${kettle.sinceIsFirstSeen ? " or more" : ""}. It may have been left on.`,
          since: kettle.since,
          resolveOnAck: false,
          action: { action: "check_device", targetId: `${r.room}-kettle` },
        });
      } else if (loc && loc.area !== r.room && mins >= 1)
        alerts.push({
          id: `kettle-unattended:${r.room}`,
          level: "amber",
          category: "kettle",
          ...forRoom,
          title: "Kettle on, resident not in the room",
          detail: `Room ${r.room} kettle is heating while ${name} is in ${describeLocation(loc)}.`,
          since: kettle.since,
          resolveOnAck: false,
        });
    }

    if (bed?.state === "occupied" && loc && loc.area !== r.room && (now - bed.since) / min >= 2)
      alerts.push({
        id: `bed-mismatch:${r.room}`,
        level: "amber",
        category: "sensor",
        ...forRoom,
        title: "Bed occupied but resident elsewhere",
        detail: `Room ${r.room} bed sensor shows occupied, but ${name} is in ${describeLocation(loc)}. Someone else may be in the bed, or the sensor needs checking.`,
        since: bed.since,
        resolveOnAck: false,
        action: { action: "check_device", targetId: `${r.room}-bed` },
      });

    for (const a of alerts) if (s.acks[a.id]) a.acknowledged = s.acks[a.id];
    const active = alerts.filter((a) => !(a.resolveOnAck && a.acknowledged));
    active.sort((a, b) => LEVEL_RANK[b.level] - LEVEL_RANK[a.level] || a.since - b.since);
    all.push(...active);

    const personal = active.filter((a) => a.targetId === r.id);
    const roomAlerts = active.filter((a) => a.targetId === r.room);
    const noData = !w && !bed;
    const level = worst(personal.map((a) => a.level));
    const roomLevel = worst(roomAlerts.map((a) => a.level));
    if (!noData) {
      targets[r.id] = level;
      targets[r.room] = roomLevel;
    }
    return {
      id: r.id,
      name: r.name,
      room: r.room,
      level,
      roomLevel,
      noData,
      position: w?.position,
      location: loc,
      locationText: loc ? describeLocation(loc) : "Unknown",
      activity: activityText(r, bed?.state, loc, isNight, minutes),
      isNight,
      alerts: personal,
      roomAlerts,
      doses: med.doses,
      devices: {
        door: { state: door?.state, since: door?.since },
        pillbox: { state: pillbox?.state, since: pillbox?.since },
        kettle: { state: kettle?.state, since: kettle?.since },
        bed: { state: bed?.state, since: bed?.since },
      },
      napNote: r.napNote,
    };
  });

  for (const a of all) if (!a.acknowledged && s.acks[a.id]) a.acknowledged = s.acks[a.id];
  all.sort((a, b) => LEVEL_RANK[b.level] - LEVEL_RANK[a.level] || Number(!!a.acknowledged) - Number(!!b.acknowledged) || a.since - b.since);

  return {
    now,
    localTime: fmtClock(now),
    overall: worst(all.map((a) => a.level)),
    feed,
    residents,
    targets,
    alerts: all,
    falls: s.falls.slice(0, 20).map((f) => ({
      id: f.id,
      residentId: f.residentId,
      occurredAt: f.occurredAt,
      position: f.position,
      locationText: describeLocation(locate(f.position, T.exitProximity)),
      acknowledged: !!s.acks[f.id],
    })),
    log: s.log.slice(0, 120),
    recentMessages: s.recentMessages,
    counts: s.counts,
    monitoringSince: s.monitoringSince,
  };
}
