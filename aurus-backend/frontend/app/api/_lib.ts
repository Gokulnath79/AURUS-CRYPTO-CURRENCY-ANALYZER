const FALLBACKS = {
  backend: "http://backend:8000",
  sentiment: "http://sentiment:8003",
  alerts: "http://alerts:8004",
  ai: "http://ai:8005",
  auth: "http://auth:8007",
};

export function serviceUrl(service: keyof typeof FALLBACKS): string {
  if (service === "backend") return process.env.NEXT_BACKEND_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? FALLBACKS.backend;
  if (service === "sentiment") return process.env.NEXT_SENTIMENT_API_URL ?? FALLBACKS.sentiment;
  if (service === "alerts") return process.env.NEXT_ALERTS_API_URL ?? FALLBACKS.alerts;
  if (service === "ai") return process.env.NEXT_AI_API_URL ?? FALLBACKS.ai;
  return process.env.NEXT_AUTH_API_URL ?? FALLBACKS.auth;
}

export function authHeader(authHeaderValue: string | null): Record<string, string> {
  if (!authHeaderValue) return {};
  return { Authorization: authHeaderValue };
}
