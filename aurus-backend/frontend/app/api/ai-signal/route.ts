import { NextRequest, NextResponse } from "next/server";

import { serviceUrl } from "../_lib";

function withTimeout(promise: Promise<Response>, ms: number = 5000): Promise<Response> {
  return Promise.race([
    promise,
    new Promise<Response>((_, reject) => setTimeout(() => reject(new Error("Request timeout")), ms)),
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

    let data: unknown = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok || !data || typeof data !== "object") {
      return NextResponse.json(
        {
          status: "degraded",
          message: "AI signal fallback",
          data: {
            signal: "neutral",
            confidence: 50,
            probabilities: { bullish: 0.33, bearish: 0.33, neutral: 0.34 },
          },
        },
        { status: 502 }
      );
    }

    return NextResponse.json({ status: "success", data }, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      {
        status: "degraded",
        message: "AI service unavailable",
        data: {
          signal: "neutral",
          confidence: 50,
          probabilities: { bullish: 0.33, bearish: 0.33, neutral: 0.34 },
        },
      },
      { status: 503 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const response = await withTimeout(
      fetch(`${serviceUrl("ai")}/ai/signal`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
      })
    );

    const data = await response.json();
    if (!response.ok) {
      return NextResponse.json(
        {
          status: "error",
          code: "AI_UPSTREAM_ERROR",
          message: (data as any)?.detail ?? "AI service returned an error",
        },
        { status: response.status }
      );
    }
    return NextResponse.json({ status: "success", data }, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      {
        status: "error",
        code: "AI_PROXY_FAILED",
        message: error instanceof Error ? error.message : "Failed to fetch AI signal",
      },
      { status: 503 }
    );
  }
}
