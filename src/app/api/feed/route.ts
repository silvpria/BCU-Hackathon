// Receiving address for the live device feed. Register https://<your-site>/api/feed.
// One JSON message per POST: state_snapshot, state_change, fall_detected or heartbeat.

import { connection } from "next/server";
import { monitor } from "@/lib/store";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    const { result } = monitor.ingest("not JSON");
    return Response.json({ ...result, error: "Body is not valid JSON" }, { status: 400 });
  }
  const { status, result } = monitor.ingest(body);
  return Response.json(result, { status });
}

/** Lets you check the receiver is up from a browser. */
export async function GET() {
  await connection();
  const s = monitor.state;
  return Response.json({
    ok: true,
    receiver: "POST JSON feed messages to this URL",
    counts: s.counts,
    lastMessageAt: s.lastMessageAt ? new Date(s.lastMessageAt).toISOString() : null,
    lastHeartbeatAt: s.lastHeartbeatAt ? new Date(s.lastHeartbeatAt).toISOString() : null,
  });
}
