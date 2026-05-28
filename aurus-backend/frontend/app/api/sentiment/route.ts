import { NextRequest, NextResponse } from "next/server";

import { cachedFetch } from "../../lib/cache";
import { serviceUrl } from "../_lib";

async function safeFetch(url: string): Promise<Response> {
  const res = await fetch(url, { cache: "no-store" });
  if (res.status === 429) {
    await new Promise((r) => setTimeout(r, 1000));
    return fetch(url, { cache: "no-store" });
  }
  return res;
}

export async function GET(request: NextRequest) {
  const symbol = request.nextUrl.searchParams.get("symbol") ?? "BTCUSD";

  try {
    const data = await cachedFetch(
      `sentiment-${symbol}`,
      async () => {
        const response = await safeFetch(
          `${serviceUrl("backend")}/api/sentiment?symbol=${encodeURIComponent(symbol)}`
        );
        const json = await response.json();
        if (!response.ok) {
          throw new Error(json?.detail || json?.message || "Sentiment request failed");
        }
        return json;
      },
      30000
    );

    return NextResponse.json({ status: "success", data }, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      {
        status: "degraded",
        message: "Sentiment fallback",
        data: {
          signal: "neutral",
          fear_greed_index: 50,
          counts: { bullish: 0, bearish: 0, neutral: 1 },
          confidence_avg: { bullish: 0, bearish: 0, neutral: 1 },
          latest: {
            label: "neutral",
            confidence: 1,
            text: "Sentiment unavailable",
            timestamp: new Date().toISOString(),
          },
          processed_messages: 0,
          updated_at: new Date().toISOString(),
        },
      },
      { status: 502 }
    );
  }
}
