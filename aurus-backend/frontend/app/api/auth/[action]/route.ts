import { NextRequest, NextResponse } from "next/server";
import { serviceUrl } from "../../_lib";

const ALLOWED_ACTIONS = new Set(["login", "register"]);

export async function POST(
  request: NextRequest,
  { params }: { params: { action: string } }
) {
  const action = params.action;
  if (!ALLOWED_ACTIONS.has(action)) {
    return NextResponse.json({ error: "Unsupported auth action" }, { status: 404 });
  }

  try {
    const response = await fetch(`${serviceUrl("auth")}/auth/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: await request.text(),
      cache: "no-store",
    });
    const payload = await response.json().catch(() => ({}));
    return NextResponse.json(payload, { status: response.status });
  } catch {
    return NextResponse.json(
      { error: "Auth service unavailable" },
      { status: 503 }
    );
  }
}
