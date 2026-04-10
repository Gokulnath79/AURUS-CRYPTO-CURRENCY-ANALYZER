import { NextRequest, NextResponse } from "next/server";

import { authHeader, serviceUrl } from "../_lib";

export async function GET(request: NextRequest) {
  const auth = request.headers.get("authorization");
  try {
    const response = await fetch(`${serviceUrl("alerts")}/alerts/history?limit=50`, {
      cache: "no-store",
      headers: authHeader(auth),
    });
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    return NextResponse.json(
      { detail: `Unable to fetch alerts: ${error instanceof Error ? error.message : "unknown"}` },
      { status: 503 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = request.headers.get("authorization");
  try {
    const body = await request.json();
    const response = await fetch(`${serviceUrl("alerts")}/alerts`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeader(auth) },
      body: JSON.stringify(body)
    });
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    return NextResponse.json(
      { detail: `Unable to create alert: ${error instanceof Error ? error.message : "unknown"}` },
      { status: 503 }
    );
  }
}
