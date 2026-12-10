// Staff acknowledge an alert: { "alertId": "...", "by": "Staff name" }
import { monitor } from "@/lib/store";

export async function POST(request: Request) {
  let body: { alertId?: unknown; by?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Body is not valid JSON" }, { status: 400 });
  }
  if (typeof body.alertId !== "string" || !body.alertId)
    return Response.json({ ok: false, error: "alertId is required" }, { status: 400 });
  const by = typeof body.by === "string" && body.by.trim() ? body.by.trim().slice(0, 40) : "Staff";
  const changed = monitor.acknowledge(body.alertId, by);
  return Response.json({ ok: true, changed });
}
