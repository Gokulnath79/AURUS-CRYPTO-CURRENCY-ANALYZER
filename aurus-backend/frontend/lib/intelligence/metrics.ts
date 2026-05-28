export type PricePoint = { timestamp: number; time: number; price: number };

export function toNum(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

function winsorize(values: number[], low = 0.08, high = 0.92): number[] {
  if (values.length < 8) return values;
  const sorted = [...values].sort((a, b) => a - b);
  const lowIdx = Math.floor((sorted.length - 1) * low);
  const highIdx = Math.floor((sorted.length - 1) * high);
  const lo = sorted[lowIdx];
  const hi = sorted[highIdx];
  return values.map((v) => Math.min(hi, Math.max(lo, v)));
}

export function computeTrendPct(points: PricePoint[]): number {
  if (!Array.isArray(points) || points.length < 2) return 0;
  const first = toNum(points[0]?.price);
  const last = toNum(points[points.length - 1]?.price);
  if (first === null || last === null || first <= 0) return 0;
  return ((last - first) / first) * 100;
}

export function computeVolatilityPct(points: PricePoint[], maxWindow = 96): number {
  if (!Array.isArray(points) || points.length < 3) return 0;
  const start = Math.max(1, points.length - maxWindow);
  const returns: number[] = [];
  for (let i = start; i < points.length; i += 1) {
    const prev = toNum(points[i - 1]?.price);
    const next = toNum(points[i]?.price);
    if (prev === null || next === null || prev <= 0) continue;
    returns.push(((next - prev) / prev) * 100);
  }
  if (returns.length < 2) return 0;
  return stdDev(winsorize(returns));
}

export function marketAgeSeconds(updatedAt: string | null | undefined): number {
  if (!updatedAt) return Number.POSITIVE_INFINITY;
  const ts = Date.parse(updatedAt);
  if (!Number.isFinite(ts)) return Number.POSITIVE_INFINITY;
  return Math.max(0, (Date.now() - ts) / 1000);
}

export function spreadPctFromAbs(spreadAbs: number | null, livePrice: number | null): number | null {
  if (typeof spreadAbs !== "number" || spreadAbs <= 0) return null;
  if (typeof livePrice !== "number" || livePrice <= 0) return null;
  return (spreadAbs / livePrice) * 100;
}
