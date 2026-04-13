import { NextRequest, NextResponse } from "next/server";

import { serviceUrl } from "../_lib";

function createFallbackResponse() {
  return {
    signal: "neutral",
    confidence: 0.55,
    reason: "Insufficient market data for reliable signal",
    updated_at: new Date().toISOString(),
  };
}

function withTimeout(promise: Promise<Response>, ms: number = 5000): Promise<Response> {
  return Promise.race([
    promise,
    new Promise<Response>((_, reject) =>
      setTimeout(() => reject(new Error("Request timeout")), ms)
    ),
  ]);
}

export async function GET(request: NextRequest) {
  const symbol = request.nextUrl.searchParams.get("symbol") ?? "BTCUSD";
  try {
    const response = await withTimeout(
      fetch(`${serviceUrl("ai")}/ai/signal?symbol=${encodeURIComponent(symbol)}`, {
        cache: "no-store",
      })
    );
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    // Return fallback data on any error
    console.warn(`AI signal fetch failed for ${symbol}, returning fallback:`, error);
    return NextResponse.json(createFallbackResponse(), { status: 200 });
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
