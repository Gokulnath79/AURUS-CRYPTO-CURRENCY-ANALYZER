import { NextResponse } from "next/server";

import { serviceUrl } from "../_lib";

export async function GET() {
  try {
    const response = await fetch(`${serviceUrl("backend")}/symbols`, { cache: "no-store" });
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    return NextResponse.json(
      { symbols: ["BTCUSD", "ETHUSD", "SOLUSD", "XRPUSD", "BNBUSD", "ADAUSD", "DOGEUSD"] },
      { status: 200 }
    );
  }
}
