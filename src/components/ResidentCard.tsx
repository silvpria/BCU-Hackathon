"use client";

import type { Alert, Dashboard, ResidentView } from "@/lib/rules";
import { LEVEL_STYLE, LevelPill, TrafficLight, ago, hhmm, type UiLevel } from "./ui";

const DEVICE_LABEL: Record<string, Record<string, string>> = {
  bed: { occupied: "In use", unoccupied: "Empty" },
  door: { open: "Open", closed: "Closed" },
  kettle: { heating: "Heating", idle: "Off" },
  pillbox: { open: "Open", closed: "Closed" },
};
export const ACTION_LABEL: Record<string, string> = {
  check_on_resident: "check on resident",
  remind_resident_to_take_medication: "remind to take medication",
  check_device: "check device",
};
export const LOCATION_LABEL: Record<string, string> = { A: "Room A", B: "Room B", C: "Room C", corridor: "the corridor", lounge: "the lounge" };
const DEVICE_ICON: Record<string, string> = { bed: "🛏", door: "🚪", kettle: "☕", pillbox: "💊" };
const DOSE_TEXT: Record<string, string> = {
  green: "bg-emerald-600 text-white",
  amber: "bg-amber-500 text-white",
  red: "bg-red-600 text-white",
  grey: "bg-slate-100 text-slate-600 border border-slate-200",
};

export function ResidentCard({ r, d, onAck }: { r: ResidentView; d: Dashboard; onAck: (id: string) => void }) {
  const level: UiLevel = r.noData ? "grey" : r.level;
  const s = LEVEL_STYLE[level];
  return (
    <article className={`flex flex-col gap-3 rounded-2xl border-2 bg-white p-4 shadow-sm ${level === "green" ? "border-slate-200" : s.border}`}>
      <header className="flex items-start gap-3">
        <TrafficLight level={level} />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold leading-tight text-slate-900">{r.name}</h2>
          <p className="text-sm text-slate-500">
            Room {r.room} {r.isNight && <span className="ml-1 rounded bg-indigo-100 px-1.5 text-xs text-indigo-700">night</span>}
          </p>
          <p className={`mt-1 text-sm font-semibold ${s.text}`}>
            {s.icon} {level === "green" ? "All OK" : level === "grey" ? "Waiting for data" : `${r.alerts.length} alert${r.alerts.length > 1 ? "s" : ""} – ${s.label}`}
          </p>
        </div>
      </header>

      <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
        <div className="font-medium text-slate-800">{r.activity}</div>
        <div className="text-slate-500">📍 {r.locationText}</div>
      </div>

      <AlertList alerts={r.alerts} d={d} onAck={onAck} />

      <section>
        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Medication today</h3>
        <div className="flex flex-wrap gap-1.5">
          {r.doses.map((dose) => (
            <span key={dose.time} className={`rounded-md px-2 py-1 text-xs ${DOSE_TEXT[dose.level]}`} title={dose.label}>
              <b>{dose.time}</b> · {dose.label}
            </span>
          ))}
        </div>
      </section>

      <section className={`rounded-xl border p-2.5 ${r.roomLevel === "green" ? "border-slate-200" : LEVEL_STYLE[r.roomLevel].soft}`}>
        <div className="mb-1.5 flex items-center gap-2">
          <TrafficLight level={r.noData ? "grey" : r.roomLevel} size="sm" />
          <h3 className="text-sm font-semibold text-slate-800">Room {r.room} devices</h3>
          <span className={`ml-auto text-xs font-semibold ${LEVEL_STYLE[r.noData ? "grey" : r.roomLevel].text}`}>
            {r.noData ? "No data" : r.roomLevel === "green" ? "✓ OK" : `${LEVEL_STYLE[r.roomLevel].icon} ${LEVEL_STYLE[r.roomLevel].label}`}
          </span>
        </div>
        <AlertList alerts={r.roomAlerts} d={d} onAck={onAck} />
        <div className={`grid grid-cols-4 gap-1.5 text-center text-xs ${r.roomAlerts.length ? "mt-2" : ""}`}>
          {(["bed", "door", "kettle", "pillbox"] as const).map((k) => {
            const dv = r.devices[k];
            const active = dv.state === "occupied" || dv.state === "open" || dv.state === "heating";
            return (
              <div key={k} className={`rounded-lg border px-1 py-1.5 ${active ? "border-sky-300 bg-sky-50" : "border-slate-200 bg-white"}`}>
                <div aria-hidden>{DEVICE_ICON[k]}</div>
                <div className="capitalize text-slate-500">{k}</div>
                <div className="font-semibold text-slate-800">{dv.state ? DEVICE_LABEL[k][dv.state] : "–"}</div>
                {dv.since && <div className="text-[10px] text-slate-400">{ago(dv.since, d.now)}</div>}
              </div>
            );
          })}
        </div>
      </section>
      <p className="text-xs text-slate-400">Routine: {r.napNote}</p>
    </article>
  );
}

function AlertList({ alerts, d, onAck }: { alerts: Alert[]; d: Dashboard; onAck: (id: string) => void }) {
  if (alerts.length === 0) return null;
  return (
        <ul className="flex flex-col gap-2">
          {alerts.map((a) => (
            <li key={a.id} className={`rounded-lg border px-3 py-2 text-sm ${LEVEL_STYLE[a.level].soft}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <LevelPill level={a.level} />
                  {a.title}
                </div>
                <span className="shrink-0 text-xs text-slate-500">{ago(a.since, d.now)}</span>
              </div>
              <p className="mt-1 text-slate-700">{a.detail}</p>
              {a.action && (
                <p className="mt-1 text-xs font-semibold text-slate-800">
                  ➜ Staff action: {ACTION_LABEL[a.action.action]}
                  {a.action.action === "check_device" ? ` ${a.action.targetId}` : ""}
                  {a.action.locationId ? ` – go to ${LOCATION_LABEL[a.action.locationId]}` : ""}
                </p>
              )}
              <div className="mt-1.5 flex items-center justify-end">
                {a.acknowledged ? (
                  <span className="text-xs text-slate-500">✓ Seen by {a.acknowledged.by} at {hhmm(a.acknowledged.at)}</span>
                ) : (
                  <button
                    onClick={() => onAck(a.id)}
                    className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-700"
                  >
                    {a.resolveOnAck ? "Acknowledge & resolve" : "Mark as seen"}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
  );
}
