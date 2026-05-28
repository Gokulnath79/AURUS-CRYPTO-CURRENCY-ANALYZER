import { REPLAY_STORAGE_KEYS } from "./boundaries";

export function safeParseJson<T>(raw: string | null, fallback: T, maxBytes = 16 * 1024): T {
  if (!raw) return fallback;
  if (raw.length > maxBytes) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getArrayCountFromStorage(key: string): number {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

export function getReplayUsageFromStorage(): number {
  for (const key of REPLAY_STORAGE_KEYS) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as unknown;
      if (typeof parsed === "number" && Number.isFinite(parsed)) return Math.max(0, Math.floor(parsed));
      if (parsed && typeof parsed === "object") {
        const row = parsed as Record<string, unknown>;
        const val = row.usageCount ?? row.count ?? row.replays;
        if (typeof val === "number" && Number.isFinite(val)) return Math.max(0, Math.floor(val));
      }
    } catch {
      continue;
    }
  }
  return 0;
}

export function compactUsageMap(input: Record<string, number>, maxBuckets = 24): Record<string, number> {
  const entries = Object.entries(input)
    .filter(([, value]) => Number.isFinite(value) && value > 0.0001)
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxBuckets)
    .map(([key, value]) => [key, Number(value.toFixed(4))] as const);
  return Object.fromEntries(entries);
}
