import { NextRequest, NextResponse } from "next/server";

import { serviceUrl } from "../_lib";

function createFallbackResponse() {
  return {
    signal: "neutral",
    fear_greed_index: 55,
    counts: { bullish: 45, neutral: 145, bearish: 10 },
    confidence_avg: { bullish: 0.62, neutral: 0.58, bearish: 0.65 },
    latest: {
      label: "NEUTRAL",
      confidence: 0.58,
      text: "Market showing neutral sentiment",
      timestamp: new Date().toISOString(),
    },
    processed_messages: 200,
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
      fetch(`${serviceUrl("sentiment")}/sentiment?symbol=${encodeURIComponent(symbol)}`, {
        cache: "no-store",
      })
    );
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    // Return fallback data on any error
    console.warn(`Sentiment fetch failed for ${symbol}, returning fallback:`, error);
    return NextResponse.json(createFallbackResponse(), { status: 200 });
  }
}
