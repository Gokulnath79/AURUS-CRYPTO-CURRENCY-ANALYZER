import { NextResponse } from "next/server";

import { serviceUrl } from "../_lib";

export async function GET() {
  try {
    const response = await fetch(`${serviceUrl("backend")}/symbols`, { cache: "no-store" });
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    return NextResponse.json(
      {
        status: "error",
        code: "SYMBOLS_PROXY_FAILED",
        message: error instanceof Error ? error.message : "Failed to fetch symbols",
      },
      { status: 503 }
    );
  }
}
