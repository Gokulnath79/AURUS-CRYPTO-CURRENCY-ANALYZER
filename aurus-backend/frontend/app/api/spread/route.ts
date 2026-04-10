import { NextResponse } from "next/server";

import { serviceUrl } from "../_lib";

export async function GET() {
  try {
    const response = await fetch(`${serviceUrl("backend")}/spread?symbol=BTCUSD`, { cache: "no-store" });
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    return NextResponse.json(
      { detail: `Unable to fetch spread: ${error instanceof Error ? error.message : "unknown"}` },
      { status: 503 }
    );
  }
}
