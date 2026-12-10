import type { Level } from "@/lib/rules";

export type UiLevel = Level | "grey";

export const LEVEL_STYLE: Record<UiLevel, { bg: string; ring: string; border: string; text: string; soft: string; label: string; icon: string }> = {
  green: { bg: "bg-emerald-600", ring: "ring-emerald-600", border: "border-emerald-600", text: "text-emerald-700", soft: "bg-emerald-50 border-emerald-200", label: "OK", icon: "✓" },
  amber: { bg: "bg-amber-500", ring: "ring-amber-500", border: "border-amber-500", text: "text-amber-700", soft: "bg-amber-50 border-amber-300", label: "Check", icon: "!" },
  red: { bg: "bg-red-600", ring: "ring-red-600", border: "border-red-600", text: "text-red-700", soft: "bg-red-50 border-red-300", label: "Urgent", icon: "!!" },
  grey: { bg: "bg-slate-400", ring: "ring-slate-400", border: "border-slate-400", text: "text-slate-500", soft: "bg-slate-50 border-slate-200", label: "No data", icon: "?" },
};

export const LEVEL_HEX: Record<UiLevel, string> = {
  green: "#059669",
  amber: "#f59e0b",
  red: "#dc2626",
  grey: "#94a3b8",
};

/** Traffic light: the three lamps, with the active one lit, plus a word – never colour alone. */
export function TrafficLight({ level, size = "md" }: { level: UiLevel; size?: "sm" | "md" }) {
  const lamp = size === "sm" ? "h-3 w-3" : "h-5 w-5";
  const order: Level[] = ["red", "amber", "green"];
  return (
    <div className="flex items-center gap-2" role="img" aria-label={`Status: ${LEVEL_STYLE[level].label}`}>
      <div className={`flex flex-col gap-1 rounded-full bg-slate-800 ${size === "sm" ? "p-1" : "p-1.5"}`}>
        {order.map((l) => (
          <span
            key={l}
            className={`${lamp} rounded-full ${l === level ? `${LEVEL_STYLE[l].bg} shadow-[0_0_10px] shadow-current ${l === "red" ? "animate-pulse" : ""}` : "bg-slate-600/60"}`}
            style={l === level ? { color: LEVEL_HEX[l] } : undefined}
          />
        ))}
      </div>
    </div>
  );
}

export function LevelPill({ level, children }: { level: UiLevel; children?: React.ReactNode }) {
  const s = LEVEL_STYLE[level];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold text-white ${s.bg}`}>
      <span aria-hidden>{s.icon}</span>
      {children ?? s.label}
    </span>
  );
}

export function ago(fromMs: number, nowMs: number): string {
  const s = Math.max(0, Math.round((nowMs - fromMs) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const clockSec = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
export const hhmm = (ms: number) => clock.format(new Date(ms));
export const hhmmss = (ms: number) => clockSec.format(new Date(ms));
