"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { StaffMessage } from "@/lib/engine";
import { runReplay, type ReplayResult } from "@/lib/replay";
import { validateReport } from "@/lib/reportSchema";
import { StaffMessages } from "./StaffMessages";

type Phase = { kind: "idle" } | { kind: "reading"; name: string } | { kind: "running"; name: string; done: number; total: number } | { kind: "error"; message: string };

/**
 * Historical replay. The file is processed by the SAME MonitorEngine as the live feed
 * (src/lib/engine.ts via src/lib/replay.ts), in a fresh state, using the messages' own times.
 * Nothing here touches the live monitor on the server.
 */
export function ReplayTool() {
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [day, setDay] = useState("1");
  const [result, setResult] = useState<(ReplayResult & { fileName: string; problems: string[]; seconds: number }) | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  async function handleFile(file: File) {
    setResult(null);
    const guess = /day[\s_-]*0?(\d)/i.exec(file.name)?.[1];
    if (guess) setDay(guess);
    try {
      setPhase({ kind: "reading", name: file.name });
      const text = await file.text();
      let data: unknown;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error("This file isn't valid JSON.");
      }
      const started = performance.now();
      const r = await runReplay(data, async (done, total) => {
        setPhase({ kind: "running", name: file.name, done, total });
        await new Promise((res) => setTimeout(res, 0)); // let the progress bar paint
      });
      setResult({ ...r, fileName: file.name, problems: validateReport(r.report), seconds: (performance.now() - started) / 1000 });
      setPhase({ kind: "idle" });
    } catch (e) {
      setPhase({ kind: "error", message: (e as Error).message });
    }
  }

  function download() {
    if (!result) return;
    const blob = new Blob([JSON.stringify(result.report, null, 2) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `results-day-${day}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const busy = phase.kind === "reading" || phase.kind === "running";
  const lastMs = result?.summary.lastTime ? Date.parse(result.summary.lastTime) : 0;
  const shown: StaffMessage[] = result ? [...result.messages].reverse() : [];

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-4 px-4 py-3">
          <div>
            <h1 className="text-lg font-bold leading-tight">Replay &amp; reports</h1>
            <p className="text-xs text-slate-500">
              Run a day of past device messages through the monitoring rules ·{" "}
              <Link href="/" className="font-medium text-sky-700 underline">
                Back to live monitoring
              </Link>
            </p>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1200px] flex-col gap-4 p-4">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <ol className="mb-4 grid gap-2 text-sm text-slate-600 md:grid-cols-3">
            <li><b className="text-slate-900">1. Upload</b> a day file (one JSON array of feed messages).</li>
            <li><b className="text-slate-900">2. It runs automatically</b> with fresh monitoring state, using the messages&apos; own times – no waiting, and the live feed isn&apos;t affected.</li>
            <li><b className="text-slate-900">3. Download</b> the alerts and actions as <code>results-day-N.json</code>.</li>
          </ol>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files[0];
              if (f && !busy) handleFile(f);
            }}
            className={`flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-4 py-8 text-center ${dragOver ? "border-sky-500 bg-sky-50" : "border-slate-300 bg-slate-50"}`}
          >
            <p className="text-sm text-slate-600">Drag a day file here, or</p>
            <button
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
            >
              Choose file…
            </button>
            <input
              ref={inputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
                e.target.value = "";
              }}
            />
            {phase.kind === "reading" && <p className="text-sm text-slate-600">Reading {phase.name}…</p>}
            {phase.kind === "running" && (
              <div className="w-full max-w-md">
                <p className="mb-1 text-sm text-slate-600">
                  Processing {phase.name}: {phase.done.toLocaleString()} / {phase.total.toLocaleString()} messages
                </p>
                <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                  <div className="h-full bg-sky-600 transition-all" style={{ width: `${(100 * phase.done) / Math.max(1, phase.total)}%` }} />
                </div>
              </div>
            )}
            {phase.kind === "error" && <p className="text-sm font-semibold text-red-700">✕ {phase.message}</p>}
          </div>
        </section>

        {result && (
          <>
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold">Report for {result.fileName}</h2>
                  <p className="text-sm text-slate-500">
                    Simulated time {result.summary.firstTime?.slice(0, 19).replace("T", " ")} → {result.summary.lastTime?.slice(0, 19).replace("T", " ")} UTC · processed in{" "}
                    {result.seconds.toFixed(1)} s
                  </p>
                  <p className={`mt-1 text-sm font-semibold ${result.problems.length ? "text-red-700" : "text-emerald-700"}`}>
                    {result.problems.length ? `✕ ${result.problems.length} format problem(s): ${result.problems[0]}` : "✓ Matches the result format (schema and Stage 1 IDs checked)"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-sm text-slate-600">
                    Day{" "}
                    <select value={day} onChange={(e) => setDay(e.target.value)} className="rounded-md border border-slate-300 px-2 py-1">
                      <option value="1">1</option>
                      <option value="2">2</option>
                    </select>
                  </label>
                  <button onClick={download} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
                    ⬇ Download results-day-{day}.json
                  </button>
                </div>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4 lg:grid-cols-7">
                {[
                  ["Messages", result.summary.messages],
                  ["Device messages", result.summary.deviceMessages],
                  ["Rejected", result.summary.rejected],
                  ["Repeat fall copies", result.summary.duplicateFalls],
                  ["Alert records", result.summary.alerts],
                  ["Action records", result.summary.actions],
                  ["Check on resident", result.summary.byAction.check_on_resident ?? 0],
                  ["Medication reminders", result.summary.byAction.remind_resident_to_take_medication ?? 0],
                  ["Check device", result.summary.byAction.check_device ?? 0],
                ].map(([k, v]) => (
                  <div key={k as string} className="rounded-lg bg-slate-50 px-3 py-2">
                    <dt className="text-xs text-slate-500">{k}</dt>
                    <dd className="text-lg font-bold tabular-nums">{(v as number).toLocaleString()}</dd>
                  </div>
                ))}
              </dl>
              {result.summary.errors.length > 0 && (
                <details className="mt-3 text-sm text-red-700">
                  <summary>Rejected messages (first {result.summary.errors.length})</summary>
                  <ul className="mt-1 list-disc pl-5 font-mono text-xs">
                    {result.summary.errors.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                </details>
              )}
            </section>

            <StaffMessages
              messages={shown}
              now={lastMs}
              showAgo={false}
              title="Alerts and actions generated (newest first)"
              note="Times are simulated care-home times (UK) from the file. These are exactly the records in the report."
            />

            <details className="rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
              <summary className="cursor-pointer font-semibold">Preview the JSON report ({result.report.length} records)</summary>
              <pre className="mt-2 max-h-96 overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{JSON.stringify(result.report.slice(0, 200), null, 2)}</pre>
            </details>
          </>
        )}
      </div>
    </main>
  );
}
