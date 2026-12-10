// Floor plan from the brief. One unit = 0.025 m. (0,0) is the top-left corner.

export interface Rect {
  x1: number;
  x2: number;
  y1: number;
  y2: number;
}

export type AreaId = "A" | "B" | "C" | "corridor" | "lounge" | "outside";

export const FLOOR = { width: 600, height: 330 };

export const AREAS: { id: Exclude<AreaId, "outside">; label: string; rect: Rect }[] = [
  { id: "A", label: "Room A", rect: { x1: 0, x2: 200, y1: 0, y2: 120 } },
  { id: "B", label: "Room B", rect: { x1: 200, x2: 400, y1: 0, y2: 120 } },
  { id: "C", label: "Room C", rect: { x1: 400, x2: 600, y1: 0, y2: 120 } },
  { id: "corridor", label: "Corridor", rect: { x1: 0, x2: 600, y1: 120, y2: 195 } },
  { id: "lounge", label: "Lounge", rect: { x1: 0, x2: 600, y1: 195, y2: 330 } },
];

export const OPENINGS = [
  { id: "A-door", label: "Room A door", from: { x: 82, y: 120 }, to: { x: 118, y: 120 } },
  { id: "B-door", label: "Room B door", from: { x: 282, y: 120 }, to: { x: 318, y: 120 } },
  { id: "C-door", label: "Room C door", from: { x: 482, y: 120 }, to: { x: 518, y: 120 } },
  { id: "lounge-opening", label: "Corridor to lounge", from: { x: 276, y: 195 }, to: { x: 324, y: 195 } },
  { id: "exit", label: "Outside door", from: { x: 600, y: 143 }, to: { x: 600, y: 179 } },
];

export const EXIT = OPENINGS.find((o) => o.id === "exit")!;

export const OBJECTS: { area: AreaId; kind: string; label: string; rect: Rect }[] = [
  { area: "A", kind: "bed", label: "bed", rect: { x1: 18, x2: 61, y1: 35, y2: 113 } },
  { area: "A", kind: "kettle", label: "kettle counter", rect: { x1: 139, x2: 183, y1: 47, y2: 74 } },
  { area: "A", kind: "chair", label: "chair", rect: { x1: 151, x2: 171, y1: 82, y2: 101 } },
  { area: "B", kind: "bed", label: "bed", rect: { x1: 343, x2: 386, y1: 35, y2: 113 } },
  { area: "B", kind: "kettle", label: "kettle counter", rect: { x1: 219, x2: 263, y1: 49, y2: 76 } },
  { area: "B", kind: "chair", label: "chair", rect: { x1: 231, x2: 251, y1: 83, y2: 102 } },
  { area: "C", kind: "bed", label: "bed", rect: { x1: 422, x2: 465, y1: 35, y2: 113 } },
  { area: "C", kind: "kettle", label: "kettle counter", rect: { x1: 535, x2: 579, y1: 88, y2: 115 } },
  { area: "C", kind: "chair", label: "chair", rect: { x1: 548, x2: 568, y1: 41, y2: 60 } },
  { area: "lounge", kind: "sofa", label: "sofa", rect: { x1: 55, x2: 160, y1: 244, y2: 274 } },
  { area: "lounge", kind: "tv", label: "TV", rect: { x1: 80, x2: 134, y1: 303, y2: 315 } },
  { area: "lounge", kind: "table", label: "table", rect: { x1: 485, x2: 563, y1: 237, y2: 283 } },
];

export interface Position {
  x: number;
  y: number;
}

export interface Located {
  area: AreaId;
  areaLabel: string;
  /** Nearby furniture, if the position is on or right next to it. */
  near?: string;
  /** Close to the outside door (inside the building). */
  atExit: boolean;
}

const inRect = (p: Position, r: Rect, pad = 0) =>
  p.x >= r.x1 - pad && p.x <= r.x2 + pad && p.y >= r.y1 - pad && p.y <= r.y2 + pad;

/** Which area a position is in. Boundaries go to the first matching area (rooms win over corridor). */
export function locate(p: Position, exitProximity = 40): Located {
  const inside = p.x >= 0 && p.x <= FLOOR.width && p.y >= 0 && p.y <= FLOOR.height;
  if (!inside) return { area: "outside", areaLabel: "Outside the building", atExit: false };

  // Points exactly on a wall line belong to the area on the larger-coordinate side,
  // except the far walls. Rooms are checked using half-open ranges.
  const area =
    AREAS.find(
      (a) =>
        p.x >= a.rect.x1 &&
        (p.x < a.rect.x2 || a.rect.x2 === FLOOR.width) &&
        p.y >= a.rect.y1 &&
        (p.y < a.rect.y2 || a.rect.y2 === FLOOR.height),
    ) ?? AREAS[3];

  const obj = OBJECTS.find((o) => o.area === area.id && inRect(p, o.rect, 6));
  const exitMid = { x: EXIT.from.x, y: (EXIT.from.y + EXIT.to.y) / 2 };
  const atExit =
    area.id === "corridor" && Math.hypot(p.x - exitMid.x, p.y - exitMid.y) <= exitProximity;

  return { area: area.id, areaLabel: area.label, near: obj?.label, atExit };
}

export function describeLocation(l: Located): string {
  if (l.area === "outside") return l.areaLabel;
  if (l.atExit) return `${l.areaLabel} – by the outside door`;
  return l.near ? `${l.areaLabel} – ${l.near}` : l.areaLabel;
}
