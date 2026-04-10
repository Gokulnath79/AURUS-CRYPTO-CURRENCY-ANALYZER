import { NextRequest, NextResponse } from "next/server";

import { serviceUrl } from "../../_lib";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const response = await fetch(`${serviceUrl("auth")}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      const text = await response.text();
      data = { error: text || "Server returned invalid response" };
    }
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    return NextResponse.json(
      { detail: `Unable to register: ${error instanceof Error ? error.message : "unknown"}` },
      { status: 503 }
    );
  }
}
