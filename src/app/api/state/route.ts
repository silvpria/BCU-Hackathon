// Current dashboard as JSON (used as a fallback when the live stream is unavailable).
import { connection } from "next/server";
import { monitor } from "@/lib/store";

export async function GET() {
  await connection();
  return Response.json(monitor.snapshot(), { headers: { "Cache-Control": "no-store" } });
}
