"use client";

import { memo, useMemo, useRef } from "react";
import {
  applyConfidencePenalties,
  clamp,
  computeTrendPct,
  computeVolatilityPct,
  dampValue,
  deriveBaseConfidence,
  deriveRiskLabel,
  lowVolumePenalty,
  marketAgeSeconds,
  sentimentAlignmentScore,
  signalFromFearGreed,
  spreadStabilityScore,
  stalePenaltyFromAge,
  toNum,
  toSignal,
  trendAlignmentScore,
  trendDirectionFromPct,
  volatilityPenalty,
} from "@/lib/intelligence";

type PricePoint = { timestamp: number; time: number; price: number };
type SentimentSignal = "bullish" | "bearish" | "neutral";
type AiSignal = { signal?: SentimentSignal; confidence?: number } | null;
type SentimentSnapshot = {
  signal?: SentimentSignal;
  fear_greed_index?: number;
  counts?: { bullish?: number; bearish?: number; neutral?: number };
} | null;

type NarrativePanelProps = {
  symbol: string;
  timeframe: string;
  currency: string;
  aiSignal: AiSignal;
  sentiment: SentimentSnapshot;
  points: PricePoint[];
  trendPct?: number | null;
  volatilityPct?: number | null;
  spreadAbs: number | null;
  spreadPct: number | null;
  volume24h: number | null;
  marketCap: number | null;
  updatedAt?: string | null;
  isDark: boolean;
  loading?: boolean;
};

type NarrativeComputed = {
  confidence: number;
  marketBias: SentimentSignal;
  riskIndicator: "Low" | "Medium" | "High";
  reasonSummary: string;
  keyDrivers: string[];
  trendDirection: SentimentSignal;
  trendPct: number;
  spreadStabilityScore: number;
  volatilityPct: number;
};

function toPct(value: number): string {
  return `${value.toFixed(1)}%`;
}

function NarrativePanelComponent({
  symbol,
  timeframe,
  currency,
  aiSignal,
  sentiment,
  points,
  trendPct: trendPctInput,
  volatilityPct: volatilityPctInput,
  spreadAbs,
  spreadPct,
  volume24h,
  marketCap,
  updatedAt,
  isDark,
  loading = false,
}: NarrativePanelProps) {
  const lastStableByKeyRef = useRef<Record<string, NarrativeComputed & { isStaleView?: boolean }>>({});

  const narrative = useMemo<NarrativeComputed>(() => {
    const trendPct = typeof trendPctInput === "number" ? trendPctInput : computeTrendPct(points);
    const volatilityPct = typeof volatilityPctInput === "number" ? volatilityPctInput : computeVolatilityPct(points);

    const trendDirection: SentimentSignal = trendDirectionFromPct(trendPct);

    const aiDirection: SentimentSignal = toSignal(aiSignal?.signal);
    const aiConfidence = clamp(toNum(aiSignal?.confidence) ?? 50);

    const sentimentDirection: SentimentSignal = toSignal(sentiment?.signal);
    const fearGreed = clamp(toNum(sentiment?.fear_greed_index) ?? 50);

    const sentimentFromIndex: SentimentSignal = signalFromFearGreed(fearGreed);

    const alignment = sentimentAlignmentScore(aiDirection, sentimentDirection, sentimentFromIndex);

    const trendAlign = trendAlignmentScore(aiDirection, trendDirection);

    const spreadStability = spreadStabilityScore(spreadPct);
    const agePenalty = stalePenaltyFromAge(marketAgeSeconds(updatedAt));
    const confidence = applyConfidencePenalties(
      deriveBaseConfidence(aiConfidence, alignment, trendAlign, spreadStability),
      [volatilityPenalty(volatilityPct), lowVolumePenalty(volume24h, marketCap), agePenalty]
    );

    const votes: SentimentSignal[] = [aiDirection, sentimentDirection, trendDirection];
    const bullishVotes = votes.filter((v) => v === "bullish").length;
    const bearishVotes = votes.filter((v) => v === "bearish").length;
    const marketBias: SentimentSignal =
      bullishVotes > bearishVotes ? "bullish" : bearishVotes > bullishVotes ? "bearish" : "neutral";

    const riskScore = clamp(
      (100 - spreadStability) * 0.45 +
        (aiDirection !== trendDirection ? 22 : 0) +
        (aiDirection !== sentimentDirection ? 18 : 0) +
        Math.min(Math.abs(trendPct), 10) * 1.5 +
        Math.min(volatilityPct, 2) * 8
    );
    const riskIndicator = deriveRiskLabel(riskScore);

    const keyDrivers = [
      `AI signal is ${aiDirection.toUpperCase()} at ${toPct(aiConfidence)} confidence.`,
      `Trend is ${trendDirection.toUpperCase()} (${trendPct >= 0 ? "+" : ""}${trendPct.toFixed(2)}%) across visible range.`,
      `Sentiment reads ${sentimentDirection.toUpperCase()} with Fear & Greed at ${Math.round(fearGreed)}/100.`,
      typeof spreadPct === "number" && typeof spreadAbs === "number"
        ? `Spread stability is ${spreadPct.toFixed(2)}% (${new Intl.NumberFormat(undefined, {
            style: "currency",
            currency,
            maximumFractionDigits: spreadAbs < 1 ? 6 : 2,
          }).format(spreadAbs)}).`
        : "Spread stability is estimated from available market range.",
    ];
    keyDrivers.push(`Volatility regime is ${volatilityPct.toFixed(3)}% return deviation.`);
    if (toNum(volume24h) !== null && toNum(marketCap) !== null && (marketCap as number) > 0) {
      keyDrivers.push(`Volume depth ratio is ${(((volume24h as number) / (marketCap as number)) * 100).toFixed(2)}% of market cap.`);
    }

    const reasonSummary = (() => {
      if (marketBias === "bullish") {
        return "Upside momentum is supported by signal alignment and sentiment posture, with spread conditions still tradable.";
      }
      if (marketBias === "bearish") {
        return "Downside pressure is dominant as directional signals and/or trend skew lower, suggesting tighter risk controls.";
      }
      return "Market structure is mixed; directional conviction is moderate and best handled with confirmation-based entries.";
    })();

    return {
      confidence,
      marketBias,
      riskIndicator,
      reasonSummary,
      keyDrivers,
      trendDirection,
      trendPct,
      spreadStabilityScore: spreadStability,
      volatilityPct,
    };
  }, [aiSignal, sentiment, points, trendPctInput, volatilityPctInput, spreadAbs, spreadPct, currency, volume24h, marketCap, updatedAt]);

  const stableNarrative = useMemo(() => {
    const key = `${symbol}:${currency}:${timeframe}`;
    const previous = lastStableByKeyRef.current[key];
    if (loading && previous) {
      return { ...previous, isStaleView: true };
    }

    if (!previous) {
      lastStableByKeyRef.current[key] = narrative;
      return narrative;
    }

    // Damp confidence jumps during timeframe/refresh transitions.
    const dampedConfidence = dampValue(previous.confidence, narrative.confidence, 6);
    const next = { ...narrative, confidence: clamp(dampedConfidence), isStaleView: false };
    lastStableByKeyRef.current[key] = next;
    return next;
  }, [narrative, loading, symbol, currency, timeframe]);
  const staleSafeView = "isStaleView" in stableNarrative && Boolean(stableNarrative.isStaleView);

  const biasTone =
    stableNarrative.marketBias === "bullish"
      ? isDark
        ? "text-emerald-300"
        : "text-emerald-700"
      : stableNarrative.marketBias === "bearish"
      ? isDark
        ? "text-rose-300"
        : "text-rose-700"
      : isDark
      ? "text-amber-300"
      : "text-amber-700";

  return (
    <section
      className={`fade-up mt-6 rounded-2xl border p-4 backdrop-blur-xl md:p-6 ${
        isDark ? "border-slate-600/70 bg-slate-900" : "border-slate-200 bg-white"
      }`}
    >
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <p className={`text-xs uppercase tracking-[0.16em] ${isDark ? "text-cyan-200/80" : "text-blue-700/80"}`}>
            Narrative Market Engine
          </p>
          <h2 className="font-title text-lg font-semibold">Market Explanation for {symbol}</h2>
        </div>
        <div
          className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ${
            isDark ? "bg-slate-800 text-slate-200" : "bg-slate-100 text-slate-700"
          }`}
        >
          {loading ? "Refreshing..." : staleSafeView ? "Stale-safe View" : "Live Narrative"}
        </div>
      </div>

      <p className={`mt-4 text-sm leading-relaxed ${isDark ? "text-slate-300" : "text-slate-700"}`}>
        {stableNarrative.reasonSummary}
      </p>

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className={`rounded-xl border p-3 ${isDark ? "border-slate-700 bg-slate-800/60" : "border-slate-200 bg-slate-50/80"}`}>
          <p className={`text-[11px] uppercase tracking-[0.14em] ${isDark ? "text-slate-400" : "text-slate-500"}`}>Confidence Score</p>
          <p className="font-title mt-2 text-2xl font-semibold">{toPct(stableNarrative.confidence)}</p>
        </div>
        <div className={`rounded-xl border p-3 ${isDark ? "border-slate-700 bg-slate-800/60" : "border-slate-200 bg-slate-50/80"}`}>
          <p className={`text-[11px] uppercase tracking-[0.14em] ${isDark ? "text-slate-400" : "text-slate-500"}`}>Market Bias</p>
          <p className={`font-title mt-2 text-2xl font-semibold ${biasTone}`}>{stableNarrative.marketBias.toUpperCase()}</p>
        </div>
        <div className={`rounded-xl border p-3 ${isDark ? "border-slate-700 bg-slate-800/60" : "border-slate-200 bg-slate-50/80"}`}>
          <p className={`text-[11px] uppercase tracking-[0.14em] ${isDark ? "text-slate-400" : "text-slate-500"}`}>Risk Indicator</p>
          <p className="font-title mt-2 text-2xl font-semibold">{stableNarrative.riskIndicator}</p>
        </div>
      </div>

      <div className={`mt-4 rounded-xl border p-3 ${isDark ? "border-slate-700 bg-slate-800/50" : "border-slate-200 bg-slate-50/70"}`}>
        <p className={`text-[11px] uppercase tracking-[0.14em] ${isDark ? "text-slate-400" : "text-slate-500"}`}>Key Drivers</p>
        <ul className={`mt-2 space-y-1 text-sm ${isDark ? "text-slate-300" : "text-slate-700"}`}>
          {stableNarrative.keyDrivers.map((driver) => (
            <li key={driver}>- {driver}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const NarrativePanel = memo(NarrativePanelComponent);
export default NarrativePanel;
