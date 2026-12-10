"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveDashboard as DashboardData } from "@/lib/store";
import Link from "next/link";
import { StaffMessages } from "./StaffMessages";
import { FloorMap } from "./FloorMap";
import { ResidentCard } from "./ResidentCard";
import { LEVEL_STYLE, LevelPill, TrafficLight, ago, hhmmss, type UiLevel } from "./ui";

/** Live connection to /api/stream, with polling of /api/state as a fallback. */
function useLiveDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let es: EventSource | null = null;
    let poll: ReturnType<typeof setInterval> | undefined;
    let stopped = false;

    const startPolling = () => {
      if (poll) return;
      poll = setInterval(async () => {
        try {
          const r = await fetch("/api/state", { cache: "no-store" });
          if (r.ok) setData(await r.json());
        } catch {}
      }, 3000);
    };

    const open = () => {
      es = new EventSource("/api/stream");
      es.onopen = () => {
        setConnected(true);
        if (poll) clearInterval(poll);
        poll = undefined;
      };
      es.onmessage = (e) => setData(JSON.parse(e.data));
      es.onerror = () => {
        setConnected(false);
        startPolling();
        es?.close();
        if (!stopped) setTimeout(open, 3000);
      };
    };
    open();
    return () => {
      stopped = true;
      es?.close();
      if (poll) clearInterval(poll);
    };
  }, []);

  return { data, connected };
}

function useStaffName() {
  // The input only renders once live data arrives, so reading storage here can't cause a hydration mismatch.
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem("staffName") ?? "";
    } catch {
      return "";
    }
  });
  const save = (v: string) => {
    setName(v);
    try {
      localStorage.setItem("staffName", v);
    } catch {}
  };
  return [name, save] as const;
}

/** Short beep when a new red alert appears (only after staff switch sound on). */
function useAlarm(data: DashboardData | null, enabled: boolean) {
  const seen = useRef<Set<string>>(new Set());
  const ctx = useRef<AudioContext | null>(null);
  useEffect(() => {
    if (!data) return;
    const reds = data.alerts.filter((a) => a.level === "red" && !a.acknowledged).map((a) => a.id);
    const fresh = reds.some((id) => !seen.current.has(id));
    seen.current = new Set(reds);
    if (!fresh || !enabled) return;
    try {
      ctx.current ??= new AudioContext();
      const c = ctx.current;
      [0, 0.25, 0.5].forEach((t) => {
        const o = c.createOscillator();
        const g = c.createGain();
        o.frequency.value = 880;
        g.gain.setValueAtTime(0.15, c.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + t + 0.2);
        o.connect(g).connect(c.destination);
        o.start(c.currentTime + t);
        o.stop(c.currentTime + t + 0.2);
      });
    } catch {}
  }, [data, enabled]);
}

const LOG_DOT: Record<string, string> = {
  info: "bg-slate-300",
  green: "bg-emerald-500",
  amber: "bg-amber-500",
  red: "bg-red-600",
};

export function Dashboard() {
  const { data, connected } = useLiveDashboard();
  const [staff, setStaff] = useStaffName();
  const [sound, setSound] = useState(false);
  const [showFeed, setShowFeed] = useState(false);
  useAlarm(data, sound);

  const ack = useCallback(
    async (alertId: string) => {
      await fetch("/api/ack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ alertId, by: staff || "Staff" }),
      });
    },
    [staff],
  );

  if (!data)
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 text-slate-500">Connecting to the monitoring server…</main>
    );

  const feedLevel: UiLevel = connected ? data.feed.level : "red";
  const reds = data.alerts.filter((a) => a.level === "red").length;
  const ambers = data.alerts.filter((a) => a.level === "amber").length;
  const overall: UiLevel = data.feed.level === "grey" ? "grey" : data.overall;

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <div className="flex items-center gap-3">
            <TrafficLight level={overall} size="sm" />
            <div>
              <h1 className="text-lg font-bold leading-tight">Care Home Monitor</h1>
              <p className="text-xs text-slate-500">
                Live monitoring ·{" "}
                <Link href="/replay" className="font-medium text-sky-700 underline">
                  Replay &amp; reports
                </Link>
              </p>
            </div>
          </div>
          <div className="text-center">
            <div className="font-mono text-2xl font-bold tabular-nums">{hhmmss(data.now)}</div>
            <div className="text-[11px] text-slate-500">care home time (UK)</div>
          </div>
          <div className="flex gap-2 text-sm">
            <span className="rounded-lg bg-red-600 px-3 py-1 font-semibold text-white">{reds} urgent</span>
            <span className="rounded-lg bg-amber-500 px-3 py-1 font-semibold text-white">{ambers} to check</span>
          </div>
          <button
            onClick={() => setShowFeed((v) => !v)}
            className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${LEVEL_STYLE[feedLevel].soft}`}
            title="Feed connection details"
          >
            <span className={`h-2.5 w-2.5 rounded-full ${LEVEL_STYLE[feedLevel].bg} ${feedLevel === "green" ? "animate-pulse" : ""}`} />
            <span className="font-medium">{connected ? `Feed: ${data.feed.text}` : "Dashboard disconnected – retrying"}</span>
          </button>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <label className="flex items-center gap-2">
              <span className="text-slate-500">Staff</span>
              <input
                value={staff}
                onChange={(e) => setStaff(e.target.value)}
                placeholder="Your name"
                className="w-32 rounded-md border border-slate-300 px-2 py-1"
              />
            </label>
            <button
              onClick={() => setSound((v) => !v)}
              className={`rounded-md border px-2.5 py-1 ${sound ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white"}`}
              aria-pressed={sound}
            >
              {sound ? "🔔 Sound on" : "🔕 Sound off"}
            </button>
          </div>
        </div>
        {showFeed && (
          <div className="mx-auto max-w-[1500px] border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
            <div className="mb-2 flex flex-wrap gap-4">
              <span>Last device message: {data.feed.lastMessageAgoSec ?? "–"}s ago</span>
              <span>Last heartbeat: {data.feed.lastHeartbeatAgoSec ?? "–"}s ago</span>
              <span>Snapshots: {data.counts.snapshots}</span>
              <span>State changes: {data.counts.changes}</span>
              <span>Falls: {data.counts.falls} (+{data.counts.duplicates} repeat copies)</span>
              <span>Heartbeats: {data.counts.heartbeats}</span>
              <span className={data.counts.rejected ? "font-semibold text-red-700" : ""}>Rejected: {data.counts.rejected}</span>
              {data.monitoringSince && <span>Monitoring since {hhmmss(data.monitoringSince)}</span>}
            </div>
            <ul className="max-h-40 overflow-auto font-mono">
              {data.recentMessages.map((m, i) => (
                <li key={i} className={m.ok ? "" : "text-red-700"}>
                  {hhmmss(m.at)} {m.ok ? "✓" : "✕"} {m.summary}
                </li>
              ))}
            </ul>
          </div>
        )}
      </header>

      <div className="mx-auto flex max-w-[1500px] flex-col gap-4 p-4">
        {data.alerts.length > 0 && (
          <section aria-label="Needs attention" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-600">Needs attention</h2>
            <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {data.alerts.map((a) => {
                const who = data.residents.find((r) => r.id === a.residentId);
                return (
                  <li key={a.id} className={`flex items-start gap-3 rounded-lg border px-3 py-2 text-sm ${LEVEL_STYLE[a.level].soft} ${a.acknowledged ? "opacity-70" : ""}`}>
                    <LevelPill level={a.level} />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">
                        {who ? `${who.name}: ` : ""}
                        {a.title}
                      </div>
                      <div className="text-xs text-slate-600">
                        {a.category === "feed" ? a.detail : `${ago(a.since, data.now)} ago`}
                        {a.acknowledged ? ` · seen by ${a.acknowledged.by}` : ""}
                      </div>
                    </div>
                    {!a.acknowledged && a.category !== "feed" && (
                      <button onClick={() => ack(a.id)} className="shrink-0 rounded-md bg-slate-900 px-2 py-1 text-xs font-semibold text-white hover:bg-slate-700">
                        {a.resolveOnAck ? "Resolve" : "Seen"}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <StaffMessages messages={data.messages} now={data.now} onDone={ack} />

        <section className="grid gap-4 lg:grid-cols-3">
          {data.residents.map((r) => (
            <ResidentCard key={r.id} r={r} d={data} onAck={ack} />
          ))}
        </section>

        <section className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-wide text-slate-600">Floor plan</h2>
              <div className="flex flex-wrap gap-3 text-xs text-slate-500">
                {(["green", "amber", "red"] as const).map((l) => (
                  <span key={l} className="flex items-center gap-1">
                    <span className={`h-3 w-3 rounded-full ${LEVEL_STYLE[l].bg}`} /> {LEVEL_STYLE[l].label}
                  </span>
                ))}
                <span className="flex items-center gap-1">
                  <b className="text-red-600">✕</b> reported fall
                </span>
              </div>
            </div>
            <FloorMap d={data} />
          </div>

          <div className="flex max-h-[560px] flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-600">Activity log</h2>
            {data.log.length === 0 ? (
              <p className="text-sm text-slate-400">Nothing yet.</p>
            ) : (
              <ol className="flex-1 space-y-1.5 overflow-auto pr-1 text-sm">
                {data.log.map((e) => (
                  <li key={e.id} className="flex gap-2">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${LOG_DOT[e.level]}`} />
                    <span className="shrink-0 font-mono text-xs leading-5 text-slate-400">{hhmmss(e.at)}</span>
                    <span className={e.level === "info" ? "text-slate-600" : "text-slate-900"}>{e.text}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>

        <footer className="pb-6 text-center text-xs text-slate-400">
          Alerts support staff judgement – they don&apos;t replace scheduled checks. Rules: docs/ALERT-RULES.md
        </footer>
      </div>
    </main>
  );
}
