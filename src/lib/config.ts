// Static facts from docs/STAGE-1-BRIEF.md. Everything the rules need to know
// about residents, routines and the building lives here.

export type ResidentId = "resident-01" | "resident-02" | "resident-03";
export type RoomId = "A" | "B" | "C";
export type WearableId = "wearable-01" | "wearable-02" | "wearable-03";

/** "HH:MM" in care-home local time (Europe/London). */
export type LocalTime = string;

export interface Resident {
  id: ResidentId;
  name: string;
  shortName: string;
  room: RoomId;
  wearable: WearableId;
  getsUp: LocalTime;
  goesToBed: LocalTime;
  /** Daytime naps that are part of the normal routine. */
  naps: { from: LocalTime; to: LocalTime; note: string }[];
  napNote: string;
  medication: LocalTime[];
}

export const CARE_HOME_TIMEZONE = "Europe/London";

export const RESIDENTS: Resident[] = [
  {
    id: "resident-01",
    name: "Alice Morgan",
    shortName: "Alice",
    room: "A",
    wearable: "wearable-01",
    getsUp: "07:30",
    goesToBed: "21:30",
    naps: [],
    napNote: "Does not usually nap",
    medication: ["07:45", "13:00", "19:30"],
  },
  {
    id: "resident-02",
    name: "Daniel Reed",
    shortName: "Daniel",
    room: "B",
    wearable: "wearable-02",
    getsUp: "08:00",
    goesToBed: "22:00",
    naps: [{ from: "13:30", to: "14:15", note: "Usual nap in his room" }],
    napNote: "Naps in his room about 13:30–14:15",
    medication: ["09:00", "12:30", "19:00"],
  },
  {
    id: "resident-03",
    name: "Priya Shah",
    shortName: "Priya",
    room: "C",
    wearable: "wearable-03",
    getsUp: "06:45",
    goesToBed: "21:00",
    naps: [{ from: "13:45", to: "14:45", note: "Sometimes a short nap after lunch" }],
    napNote: "Sometimes a short nap around 14:00",
    medication: ["08:00", "20:00"],
  },
];

export const RESIDENT_BY_WEARABLE: Record<string, Resident> = Object.fromEntries(
  RESIDENTS.map((r) => [r.wearable, r]),
);
export const RESIDENT_BY_ROOM: Record<string, Resident> = Object.fromEntries(
  RESIDENTS.map((r) => [r.room, r]),
);

export const ROOM_DEVICE_KINDS = ["door", "pillbox", "kettle", "bed"] as const;
export type RoomDeviceKind = (typeof ROOM_DEVICE_KINDS)[number];

export const ROOM_DEVICE_STATES: Record<RoomDeviceKind, readonly string[]> = {
  door: ["open", "closed"],
  pillbox: ["open", "closed"],
  kettle: ["heating", "idle"],
  bed: ["occupied", "unoccupied"],
};

export const ROOM_DEVICE_IDS = (["A", "B", "C"] as RoomId[]).flatMap((room) =>
  ROOM_DEVICE_KINDS.map((kind) => `${room}-${kind}`),
);

export const WEARABLE_IDS: WearableId[] = ["wearable-01", "wearable-02", "wearable-03"];

/**
 * Thresholds used by the traffic-light rules (see docs/ALERT-RULES.md).
 * All durations in minutes unless stated.
 */
export const THRESHOLDS = {
  /** Brief: normal medication window is ±15 min around the scheduled time. */
  medWindowBefore: 15,
  medWindowAfter: 15,
  /** Brief: each dose must be taken no later than 1 hour after scheduled time. */
  medDeadline: 60,
  /** A pillbox opening this long before a dose still counts as that dose (early). */
  medEarlyCredit: 60,
  /** …and this long after (anything past medDeadline is graded "after the limit"). */
  medLateCredit: 120,
  /** Night starts this long after usual bedtime and ends this long before usual rising. */
  nightStartsAfterBed: 60,
  nightEndsBeforeRise: 30,
  /** Out of bed overnight: amber straight away, red if it lasts this long. */
  outOfBedNightRed: 20,
  /** Still in bed this long after usual rising time → amber. */
  notUpAmber: 60,
  /** Daytime rest: a nap may start up to this many minutes before its usual time… */
  napStartTolerance: 30,
  /** …and may run this long past its usual end before staff are asked to check. */
  napOverrun: 30,
  /** In bed during the day outside a usual nap: check after this many minutes. */
  daytimeRestLimit: 60,
  /** Kettle heating continuously: amber / red after these durations. */
  kettleAmber: 5,
  kettleRed: 10,
  /** Room door left open overnight → amber after this long. */
  doorOpenNightAmber: 10,
  /** Unexpected pillbox opening stays amber for this long. */
  unexpectedPillboxMinutes: 60,
  /** Wearable missing from snapshots (seconds): amber / red. */
  wearableStaleAmberSec: 30,
  wearableStaleRedSec: 120,
  /** No feed messages at all (seconds, wall clock): amber / red. */
  feedStaleAmberSec: 20,
  feedStaleRedSec: 60,
  /** Unattended fall handling: if the wearable has moved this far (units) from the fall position… */
  fallMovedAway: 50,
  /** …the alert eases to amber this many minutes after the fall, and clears after this many. */
  fallAmberMinutes: 5,
  fallClearMinutes: 30,
  /** Within this distance (units) of the outside door counts as "at the exit". */
  exitProximity: 40,
};
