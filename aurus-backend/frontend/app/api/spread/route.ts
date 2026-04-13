import { NextRequest, NextResponse } from "next/server";

import { authHeader, serviceUrl } from "../_lib";

function createFallbackResponse(symbol: string) {
  return {
    symbol,
    spread: 25.0,
    spread_type: "cross_exchange_spread",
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
  const auth = request.headers.get("authorization");
  try {
    const response = await withTimeout(
      fetch(`${serviceUrl("backend")}/spread?symbol=${encodeURIComponent(symbol)}`, {
        cache: "no-store",
        headers: authHeader(auth),
      })
    );
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    // Return fallback data on any error
    console.warn(`Spread fetch failed for ${symbol}, returning fallback:`, error);
    return NextResponse.json(createFallbackResponse(symbol), { status: 200 });
  }
}
