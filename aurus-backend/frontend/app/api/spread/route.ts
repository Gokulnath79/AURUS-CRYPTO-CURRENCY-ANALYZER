import { NextRequest, NextResponse } from "next/server";

import { authHeader, serviceUrl } from "../_lib";

export async function GET(request: NextRequest) {
  const symbol = request.nextUrl.searchParams.get("symbol") ?? "BTCUSD";
  const auth = request.headers.get("authorization");
  try {
    const response = await fetch(`${serviceUrl("backend")}/spread?symbol=${encodeURIComponent(symbol)}`, {
      cache: "no-store",
      headers: authHeader(auth),
    });
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    return NextResponse.json(
      { detail: `Unable to fetch spread: ${error instanceof Error ? error.message : "unknown"}` },
      { status: 503 }
    );
  }
}
