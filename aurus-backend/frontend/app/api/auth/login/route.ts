import { NextRequest, NextResponse } from "next/server";

import { serviceUrl } from "../../_lib";

const REQUEST_TIMEOUT_MS = 15000; // 15 second timeout

export async function POST(request: NextRequest) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const body = await request.json();

    // Validate request body
    if (!body.email || !body.password) {
      return NextResponse.json(
        { detail: "Missing required fields: email, password" },
        { status: 400 }
      );
    }

    const authServiceUrl = serviceUrl("auth");
    console.log(`[Login] Forwarding to auth service: ${authServiceUrl}/auth/login`);

    const response = await fetch(`${authServiceUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    let data: unknown;
    try {
      data = await response.json();
    } catch (parseError) {
      const text = await response.text();
      console.error(`[Login] Failed to parse response: ${text}`);
      data = { error: text || "Server returned invalid response" };
    }

    console.log(`[Login] Response status: ${response.status}`, data);

    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "unknown";
    console.error(`[Login] Error:`, error);

    if (error instanceof TypeError && error.message.includes("fetch")) {
      return NextResponse.json(
        { detail: `Auth service unavailable: ${errorMessage}` },
        { status: 503 }
      );
    }

    return NextResponse.json(
      { detail: `Unable to login: ${errorMessage}` },
      { status: 503 }
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
