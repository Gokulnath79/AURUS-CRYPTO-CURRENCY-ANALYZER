import { NextRequest, NextResponse } from "next/server";

import { serviceUrl } from "../../_lib";

const REQUEST_TIMEOUT_MS = 15000; // 15 second timeout

export async function POST(request: NextRequest) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const body = await request.json();
    
    // Validate request body
    if (!body.email || !body.password || !body.name) {
      return NextResponse.json(
        { detail: "Missing required fields: email, password, name" },
        { status: 400 }
      );
    }

    const authServiceUrl = serviceUrl("auth");
    console.log(`[Register] Forwarding to auth service: ${authServiceUrl}/auth/register`);

    const response = await fetch(`${authServiceUrl}/auth/register`, {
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
      console.error(`[Register] Failed to parse response: ${text}`);
      data = { error: text || "Server returned invalid response" };
    }

    console.log(`[Register] Response status: ${response.status}`, data);

    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "unknown";
    console.error(`[Register] Error:`, error);

    if (error instanceof TypeError && error.message.includes("fetch")) {
      return NextResponse.json(
        { detail: `Auth service unavailable: ${errorMessage}` },
        { status: 503 }
      );
    }

    return NextResponse.json(
      { detail: `Unable to register: ${errorMessage}` },
      { status: 503 }
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
