const FALLBACKS = {
  backend: "http://localhost:8000",
  sentiment: "http://localhost:8003",
  alerts: "http://localhost:8004",
  ai: "http://localhost:8005",
  auth: "http://localhost:8007",
};

export function serviceUrl(service: keyof typeof FALLBACKS): string {
  if (service === "backend") return process.env.NEXT_BACKEND_API_URL ?? FALLBACKS.backend;
  if (service === "sentiment") return process.env.NEXT_SENTIMENT_API_URL ?? FALLBACKS.sentiment;
  if (service === "alerts") return process.env.NEXT_ALERTS_API_URL ?? FALLBACKS.alerts;
  if (service === "ai") return process.env.NEXT_AI_API_URL ?? FALLBACKS.ai;
  return process.env.NEXT_AUTH_API_URL ?? FALLBACKS.auth;
}

export function authHeader(authHeaderValue: string | null): Record<string, string> {
  if (!authHeaderValue) return {};
  return { Authorization: authHeaderValue };
}
