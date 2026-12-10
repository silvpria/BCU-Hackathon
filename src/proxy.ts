// The feed can be registered either as https://<site>/api/feed or as the bare site URL.
// A POST to "/" is rewritten to the feed receiver; normal page visits are untouched.
import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  if (request.method === "POST") return NextResponse.rewrite(new URL("/api/feed", request.url));
  return NextResponse.next();
}

export const config = { matcher: "/" };
