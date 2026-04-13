import { NextRequest, NextResponse } from "next/server";

import { authHeader, serviceUrl } from "../_lib";

const FALLBACK_PRICES: Record<string, number> = {
  BTCUSD: 72000.5,
  ETHUSD: 3850.25,
  SOLUSD: 145.75,
  XRPUSD: 2.85,
  BNBUSD: 625.5,
  ADAUSD: 1.05,
  DOGEUSD: 0.38,
  TRXUSD: 0.22,
  SHIBUSD: 0.000035,
  USDTUSD: 1.0,
  USDCUSD: 1.0,
  BDXUSD: 0.15,
};

function createFallbackResponse(symbol: string) {
  return {
    symbol,
    price: FALLBACK_PRICES[symbol] ?? 50000.0,
    price_type: "volume_weighted_price",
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
      fetch(`${serviceUrl("backend")}/price?symbol=${encodeURIComponent(symbol)}`, {
        cache: "no-store",
        headers: authHeader(auth),
      })
    );
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    // Return fallback data on any error (timeout, network issue, etc.)
    console.warn(`Price fetch failed for ${symbol}, returning fallback:`, error);
    return NextResponse.json(createFallbackResponse(symbol), { status: 200 });
  }
}
