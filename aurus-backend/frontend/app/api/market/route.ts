import { NextRequest, NextResponse } from "next/server";

import { cachedFetch } from "../../lib/cache";
import { serviceUrl } from "../_lib";

type Timeframe = "24H" | "7D" | "30D" | "90D" | "1Y";

const TIMEFRAME_TO_DAYS: Record<Timeframe, string> = {
  "24H": "1",
  "7D": "7",
  "30D": "30",
  "90D": "90",
  "1Y": "365",
};

function safeTimeframe(value: string | null): Timeframe {
  const normalized = (value ?? "24H").toUpperCase() as Timeframe;
  if (!TIMEFRAME_TO_DAYS[normalized]) return "24H";
  return normalized;
}

function safeCurrency(value: string | null): string {
  const normalized = (value ?? "USD").toUpperCase();
  if (!["USD", "INR", "EUR", "GBP", "JPY", "AED"].includes(normalized)) {
    return "USD";
  }
  return normalized;
}

export async function GET(request: NextRequest) {
  const symbol = request.nextUrl.searchParams.get("symbol") ?? "BTC";
  const timeframe = safeTimeframe(request.nextUrl.searchParams.get("timeframe"));
  const currency = safeCurrency(request.nextUrl.searchParams.get("currency"));
  const days = TIMEFRAME_TO_DAYS[timeframe];
  const now = Date.now();

  try {
    const isCacheableMarketPayload = (payload: unknown): boolean => {
      if (!payload || typeof payload !== "object") return false;
      const row = payload as { prices?: unknown; source?: unknown };
      if (typeof row.source === "string" && row.source.includes("fallback")) return false;
      if (!Array.isArray(row.prices) || row.prices.length < 2) return false;
      return true;
    };

    const data = await cachedFetch(
      `market-${symbol}-${currency}-${days}`,
      async () => {
        const response = await fetch(
          `${serviceUrl("backend")}/api/market?symbol=${encodeURIComponent(symbol)}&currency=${encodeURIComponent(currency.toLowerCase())}&days=${encodeURIComponent(days)}`,
          { cache: "no-store" }
        );

        const json = await response.json();
        if (!response.ok) {
          throw new Error(json?.detail || json?.message || "Market request failed");
        }
        return json;
      },
      60000,
      { shouldCache: isCacheableMarketPayload }
    );

    return NextResponse.json({ status: "success", data }, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      {
        status: "degraded",
        message: "Market data degraded fallback",
        data: {
          symbol,
          currency: currency.toLowerCase(),
          days,
          price: null,
          updated_at: new Date(now).toISOString(),
          market_cap: null,
          volume_24h: null,
          high_24h: null,
          low_24h: null,
          prices: [],
          source: "degraded_fallback",
          degraded: true,
        },
      },
      { status: 502 }
    );
  }
}
