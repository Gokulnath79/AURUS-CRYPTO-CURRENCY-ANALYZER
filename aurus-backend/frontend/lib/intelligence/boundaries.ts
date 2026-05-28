export type StateScope = "live" | "replay" | "strategy" | "alerts" | "auth" | "ws";

export const INTELLIGENCE_SCOPE = {
  live: "live",
  replay: "replay",
  strategy: "strategy",
  alerts: "alerts",
  auth: "auth",
  ws: "ws",
} as const;

export function scopedKey(scope: StateScope, key: string): string {
  return `aurus:${scope}:${key}`;
}

export const REPLAY_STORAGE_KEYS = [
  scopedKey("replay", "usage"),
  scopedKey("replay", "state"),
  scopedKey("replay", "chart"),
  "aurus-replay-usage",
  "aurus-replay-state",
  "aurus-chart-replay",
] as const;

export function selectLiveOrReplay<T>(opts: { live: T; replay?: T | null; mode?: "live" | "replay" }): T {
  if (opts.mode === "replay" && opts.replay != null) return opts.replay;
  return opts.live;
}
