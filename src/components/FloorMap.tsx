"use client";

import { AREAS, FLOOR, OBJECTS, OPENINGS } from "@/lib/layout";
import { RESIDENT_BY_ROOM } from "@/lib/config";
import type { Dashboard } from "@/lib/rules";
import { LEVEL_HEX, hhmm } from "./ui";

/** Live plan of the care home, drawn in the brief's own coordinates (600 × 330 units). */
export function FloorMap({ d }: { d: Dashboard }) {
  const pad = 14;
  const byRoom = Object.fromEntries(d.residents.map((r) => [r.room, r]));
  const deviceState = (room: string, kind: "door" | "pillbox" | "kettle" | "bed") => byRoom[room]?.devices[kind].state;
  const unackedFalls = d.falls.filter((f) => !f.acknowledged);

  return (
    <svg
      viewBox={`${-pad} ${-pad} ${FLOOR.width + pad * 2 + 30} ${FLOOR.height + pad * 2}`}
      className="h-auto w-full select-none"
      role="img"
      aria-label="Floor plan showing where each resident is"
    >
      {/* Areas */}
      {AREAS.map((a) => {
        const room = a.id.length === 1 ? byRoom[a.id] : undefined;
        return (
          <g key={a.id}>
            <rect
              x={a.rect.x1}
              y={a.rect.y1}
              width={a.rect.x2 - a.rect.x1}
              height={a.rect.y2 - a.rect.y1}
              fill={room && room.roomLevel !== "green" ? (room.roomLevel === "red" ? "#fee2e2" : "#fef3c7") : a.id === "corridor" ? "#f1f5f9" : a.id === "lounge" ? "#f8fafc" : "#ffffff"}
              stroke="#334155"
              strokeWidth={2}
            />
            <text x={a.rect.x1 + 6} y={a.rect.y1 + 13} fontSize={11} fontWeight={600} fill="#334155">
              {a.label}
              {room ? ` · ${RESIDENT_BY_ROOM[a.id].shortName}` : ""}
              {room && room.roomLevel !== "green" ? (room.roomLevel === "red" ? " · URGENT" : " · CHECK") : ""}
            </text>
          </g>
        );
      })}

      {/* Furniture */}
      {OBJECTS.map((o, i) => {
        const room = o.area.length === 1 ? o.area : undefined;
        const bedOn = o.kind === "bed" && room && deviceState(room, "bed") === "occupied";
        const kettleOn = o.kind === "kettle" && room && deviceState(room, "kettle") === "heating";
        const pillsOpen = o.kind === "kettle" && room && deviceState(room, "pillbox") === "open";
        return (
          <g key={i}>
            <rect
              x={o.rect.x1}
              y={o.rect.y1}
              width={o.rect.x2 - o.rect.x1}
              height={o.rect.y2 - o.rect.y1}
              rx={3}
              fill={bedOn ? "#c7d2fe" : kettleOn ? "#fed7aa" : "#e2e8f0"}
              stroke={kettleOn ? "#ea580c" : bedOn ? "#6366f1" : "#94a3b8"}
              strokeWidth={kettleOn ? 2 : 1}
              className={kettleOn ? "animate-pulse" : undefined}
            />
            <text
              x={(o.rect.x1 + o.rect.x2) / 2}
              y={(o.rect.y1 + o.rect.y2) / 2 + 3}
              fontSize={o.kind === "bed" ? 9 : 7.5}
              textAnchor="middle"
              fill="#475569"
            >
              {o.kind === "bed" ? (bedOn ? "bed · in use" : "bed") : o.kind === "kettle" ? (kettleOn ? "kettle ON" : "kettle") : o.label}
            </text>
            {o.kind === "kettle" && room && (
              <g>
                <rect
                  x={o.rect.x1}
                  y={o.rect.y1 - 11}
                  width={26}
                  height={9}
                  rx={2}
                  fill={pillsOpen ? "#a855f7" : "#f1f5f9"}
                  stroke="#a855f7"
                  strokeWidth={0.8}
                />
                <text x={o.rect.x1 + 13} y={o.rect.y1 - 4.4} fontSize={6} textAnchor="middle" fill={pillsOpen ? "#fff" : "#7e22ce"}>
                  {pillsOpen ? "pills open" : "pills"}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Openings: room doors show their sensor state */}
      {OPENINGS.map((o) => {
        const room = o.id.endsWith("-door") ? o.id[0] : undefined;
        const open = room ? deviceState(room, "door") === "open" : true;
        const vertical = o.from.x === o.to.x;
        return (
          <g key={o.id}>
            <line x1={o.from.x} y1={o.from.y} x2={o.to.x} y2={o.to.y} stroke="#fff" strokeWidth={4} />
            {room && (
              <line
                x1={o.from.x}
                y1={o.from.y}
                x2={open ? o.from.x + 10 : o.to.x}
                y2={open ? o.from.y + 14 : o.to.y}
                stroke={open ? "#0ea5e9" : "#334155"}
                strokeWidth={3}
                strokeLinecap="round"
              />
            )}
            {o.id === "exit" && (
              <text x={o.from.x + 4} y={(o.from.y + o.to.y) / 2 + 3} fontSize={9} fill="#b91c1c" fontWeight={700}>
                EXIT
              </text>
            )}
            {room && (
              <text
                x={(o.from.x + o.to.x) / 2}
                y={o.from.y - 3}
                fontSize={7}
                textAnchor="middle"
                fill={open ? "#0369a1" : "#64748b"}
              >
                {open ? "door open" : "door closed"}
              </text>
            )}
            {vertical && null}
          </g>
        );
      })}

      {/* Fall reports (where the device reported them) */}
      {unackedFalls.map((f) => (
        <g key={f.id} transform={`translate(${f.position.x} ${f.position.y})`}>
          <circle r={16} fill="#dc2626" opacity={0.15} className="animate-ping" style={{ transformOrigin: "center", transformBox: "fill-box" }} />
          <path d="M-7 -7 L7 7 M7 -7 L-7 7" stroke="#dc2626" strokeWidth={3.5} strokeLinecap="round" />
          <text y={-11} fontSize={8} textAnchor="middle" fill="#b91c1c" fontWeight={700}>
            fall {hhmm(f.occurredAt)}
          </text>
        </g>
      ))}

      {/* Residents */}
      {d.residents.map((r) =>
        r.position ? (
          <g key={r.id} transform={`translate(${r.position.x} ${r.position.y})`} style={{ transition: "transform 0.8s ease" }}>
            <circle r={13} fill={LEVEL_HEX[r.level]} stroke="#fff" strokeWidth={2.5} />
            {r.level === "red" && <circle r={17} fill="none" stroke={LEVEL_HEX.red} strokeWidth={2} className="animate-pulse" />}
            <text y={4} fontSize={10.5} fontWeight={700} textAnchor="middle" fill="#fff">
              {r.name
                .split(" ")
                .map((p) => p[0])
                .join("")}
            </text>
            <title>{`${r.name}: ${r.locationText}`}</title>
          </g>
        ) : null,
      )}
    </svg>
  );
}
