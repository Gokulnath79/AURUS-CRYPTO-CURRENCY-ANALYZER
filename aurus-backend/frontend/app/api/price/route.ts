import { NextRequest, NextResponse } from "next/server";

import { cachedFetch } from "../../lib/cache";
import { authHeader, serviceUrl } from "../_lib";

async function safeFetch(url: string, headers?: HeadersInit): Promise<Response> {
  const res = await fetch(url, { cache: "no-store", headers });
  if (res.status === 429) {
    await new Promise((r) => setTimeout(r, 1000));
    return fetch(url, { cache: "no-store", headers });
  }
  return res;
}

export async function GET(request: NextRequest) {
  const symbol = request.nextUrl.searchParams.get("symbol") ?? "BTC";
  const currency = (request.nextUrl.searchParams.get("currency") ?? "USD").toLowerCase();
  const auth = request.headers.get("authorization");
  const nowIso = new Date().toISOString();

  try {
    const data = await cachedFetch(
      `price-${symbol}-${currency}`,
      async () => {
        const response = await safeFetch(
          `${serviceUrl("backend")}/api/price?symbol=${encodeURIComponent(symbol)}&currency=${encodeURIComponent(currency)}`,
          authHeader(auth)
        );

        const json = await response.json();
        if (!response.ok) {
          throw new Error(json?.detail || json?.message || "Price request failed");
        }

        return json;
      },
      5000
    );

    return NextResponse.json({ status: "success", data }, { status: 200 });
  } catch (error) {
    try {
      const marketResponse = await safeFetch(
        `${serviceUrl("backend")}/api/market?symbol=${encodeURIComponent(symbol)}&currency=${encodeURIComponent(currency)}&days=1`,
        authHeader(auth)
      );
      const marketJson = await marketResponse.json();
      const fallbackPrice =
        typeof marketJson?.price === "number"
          ? marketJson.price
          : Array.isArray(marketJson?.prices) && marketJson.prices.length > 0
          ? marketJson.prices[marketJson.prices.length - 1]?.price
          : null;

      if (typeof fallbackPrice === "number") {
        return NextResponse.json(
          {
            status: "degraded",
            message: "Price fallback from market cache",
            data: {
              symbol,
              currency,
              price: fallbackPrice,
              updated_at: nowIso,
              source: "market_fallback",
              degraded: true,
            },
          },
          { status: 200 }
        );
      }

      return NextResponse.json(
        {
          status: "error",
          code: "PRICE_UNAVAILABLE",
          message: "Price unavailable from upstream and fallback cache",
        },
        { status: 503 }
      );
    } catch {
      return NextResponse.json(
        {
          status: "error",
          code: "PRICE_UNAVAILABLE",
          message: "Price service unavailable",
        },
        { status: 503 }
      );
    }
  }
}
