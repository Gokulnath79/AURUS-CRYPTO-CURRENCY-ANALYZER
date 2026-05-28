import { toNum } from "./metrics";

export type SentimentSignal = "bullish" | "bearish" | "neutral";

export function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, value));
}

export function toSignal(value: unknown): SentimentSignal {
  return value === "bullish" || value === "bearish" || value === "neutral" ? value : "neutral";
}

export function signalFromFearGreed(value: unknown): SentimentSignal {
  const fg = clamp(toNum(value) ?? 50);
  return fg >= 58 ? "bullish" : fg <= 42 ? "bearish" : "neutral";
}

export function trendDirectionFromPct(trendPct: number): SentimentSignal {
  return trendPct > 0.35 ? "bullish" : trendPct < -0.35 ? "bearish" : "neutral";
}

export function sentimentAlignmentScore(ai: SentimentSignal, sentiment: SentimentSignal, sentimentFromIndex: SentimentSignal): number {
  const direct = ai === sentiment ? 1 : 0;
  const fromIndex = ai === sentimentFromIndex ? 1 : 0;
  return (direct * 0.6 + fromIndex * 0.4) * 100;
}

export function trendAlignmentScore(ai: SentimentSignal, trend: SentimentSignal): number {
  return ai === trend ? 100 : trend === "neutral" ? 60 : 20;
}

export function spreadStabilityScore(spreadPct: number | null): number {
  const pct = toNum(spreadPct);
  if (pct === null) return 55;
  if (pct <= 0.2) return 95;
  if (pct <= 0.5) return 82;
  if (pct <= 1.0) return 64;
  if (pct <= 1.8) return 46;
  return 28;
}

export function volatilityScore(volatilityPct: number): number {
  if (volatilityPct <= 0.15) return 92;
  if (volatilityPct <= 0.35) return 80;
  if (volatilityPct <= 0.7) return 62;
  if (volatilityPct <= 1.2) return 45;
  return 28;
}

export function volatilityPenalty(volatilityPct: number): number {
  if (volatilityPct <= 0.2) return 0;
  if (volatilityPct <= 0.5) return 3;
  if (volatilityPct <= 0.9) return 7;
  return 12;
}

export function stalePenaltyFromAge(ageSeconds: number): number {
  if (!Number.isFinite(ageSeconds)) return 10;
  if (ageSeconds <= 60) return 0;
  if (ageSeconds <= 180) return 3;
  if (ageSeconds <= 360) return 8;
  return 14;
}

export function lowVolumePenalty(volume24h: number | null, marketCap: number | null): number {
  const vol = toNum(volume24h);
  const cap = toNum(marketCap);
  if (vol === null || cap === null || cap <= 0) return 0;
  const ratio = vol / cap;
  if (ratio >= 0.05) return 0;
  if (ratio >= 0.02) return 4;
  if (ratio >= 0.01) return 8;
  return 12;
}

export function deriveBaseConfidence(aiConfidence: number, sentimentAlign: number, trendAlign: number, spreadStability: number): number {
  return clamp(aiConfidence * 0.45 + sentimentAlign * 0.2 + trendAlign * 0.2 + spreadStability * 0.15);
}

export function applyConfidencePenalties(base: number, penalties: number[]): number {
  const sum = penalties.reduce((s, p) => s + (Number.isFinite(p) ? p : 0), 0);
  return clamp(base - sum);
}

export function deriveRiskLabel(score: number): "Low" | "Medium" | "High" {
  return score >= 66 ? "High" : score >= 40 ? "Medium" : "Low";
}

export function dampValue(previous: number, next: number, maxStep: number): number {
  const delta = next - previous;
  return previous + Math.max(-maxStep, Math.min(maxStep, delta));
}
