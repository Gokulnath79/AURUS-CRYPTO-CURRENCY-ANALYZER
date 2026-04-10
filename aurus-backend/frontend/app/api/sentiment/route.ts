import { NextRequest, NextResponse } from "next/server";

import { serviceUrl } from "../_lib";

export async function GET(request: NextRequest) {
  const symbol = request.nextUrl.searchParams.get("symbol") ?? "BTCUSD";
  try {
    const response = await fetch(`${serviceUrl("sentiment")}/sentiment?symbol=${encodeURIComponent(symbol)}`, {
      cache: "no-store",
    });
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    return NextResponse.json(
      { detail: `Unable to fetch sentiment: ${error instanceof Error ? error.message : "unknown"}` },
      { status: 503 }
    );
  }
}
