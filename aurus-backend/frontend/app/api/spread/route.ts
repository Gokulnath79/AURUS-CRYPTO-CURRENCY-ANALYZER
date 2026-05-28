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
  const symbol = request.nextUrl.searchParams.get("symbol") ?? "BTCUSD";
  const auth = request.headers.get("authorization");

  try {
    const data = await cachedFetch(
      `spread-${symbol}`,
      async () => {
        const response = await safeFetch(
          `${serviceUrl("backend")}/api/spread?symbol=${encodeURIComponent(symbol)}`,
          authHeader(auth)
        );
        const json = await response.json();
        if (!response.ok) {
          throw new Error(json?.detail || json?.message || "Spread request failed");
        }
        return json;
      },
      10000
    );

    return NextResponse.json({ status: "success", data }, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      {
        status: "degraded",
        message: "Spread fallback",
        data: {
          symbol,
          spread: 0,
          spread_type: "cross_exchange_spread",
          updated_at: new Date().toISOString(),
          source: "fallback",
        },
      },
      { status: 502 }
    );
  }
}
