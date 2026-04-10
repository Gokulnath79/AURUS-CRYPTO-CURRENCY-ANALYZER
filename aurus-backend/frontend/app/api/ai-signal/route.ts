import { NextRequest, NextResponse } from "next/server";

import { serviceUrl } from "../_lib";

export async function GET(request: NextRequest) {
  const symbol = request.nextUrl.searchParams.get("symbol") ?? "BTCUSD";
  try {
    const response = await fetch(`${serviceUrl("ai")}/ai/signal?symbol=${encodeURIComponent(symbol)}`, {
      cache: "no-store",
    });
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    return NextResponse.json(
      { detail: `Unable to fetch AI signal: ${error instanceof Error ? error.message : "unknown"}` },
      { status: 503 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const response = await fetch(`${serviceUrl("ai")}/ai/signal`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    return NextResponse.json(
      { detail: `Unable to fetch AI signal: ${error instanceof Error ? error.message : "unknown"}` },
      { status: 503 }
    );
  }
}
