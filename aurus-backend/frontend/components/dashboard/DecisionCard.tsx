"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  clamp,
  computeTrendPct,
  computeVolatilityPct,
  dampValue,
  deriveRiskLabel,
  sentimentAlignmentScore,
  signalFromFearGreed,
  spreadStabilityScore,
  toNum,
  toSignal,
  trendDirectionFromPct,
  volatilityScore,
} from "@/lib/intelligence";

type SentimentSignal = "bullish" | "bearish" | "neutral";
type Decision = "BUY" | "HOLD" | "REDUCE" | "WATCH";
type PricePoint = { timestamp: number; time: number; price: number };

type AiSignal = { signal?: SentimentSignal; confidence?: number } | null;
type SentimentSnapshot = {
  signal?: SentimentSignal;
  fear_greed_index?: number;
  counts?: { bullish?: number; bearish?: number; neutral?: number };
} | null;

type DecisionCardProps = {
  symbol: string;
  timeframe: string;
  aiSignal: AiSignal;
  sentiment: SentimentSnapshot;
  points: PricePoint[];
  trendPct?: number | null;
  volatilityPct?: number | null;
  spreadPct: number | null;
  isDark: boolean;
  loading?: boolean;
};

type DecisionResult = {
  decision: Decision;
  confidence: number;
  riskLabel: "Low" | "Medium" | "High";
  reasoning: string;
  trendPct: number;
  volatilityPct: number;
  spreadScore: number;
  regime: "sideways" | "directional";
};

function decisionReasoning(decision: Decision): string {
  if (decision === "BUY") return "Signals align positively with controlled spread/volatility, supporting measured upside exposure.";
  if (decision === "REDUCE") return "Bearish alignment and/or elevated instability suggest reducing risk concentration.";
  if (decision === "WATCH") return "Conviction is limited or risk is elevated; monitor for cleaner directional confirmation.";
  return "Mixed but stable structure suggests maintaining current exposure while monitoring confirmations.";
}

function DecisionCardComponent({
  symbol,
  timeframe,
  aiSignal,
  sentiment,
  points,
  trendPct: trendPctInput,
  volatilityPct: volatilityPctInput,
  spreadPct,
  isDark,
  loading = false,
}: DecisionCardProps) {
  const proposed = useMemo<DecisionResult>(() => {
    const aiDirection = toSignal(aiSignal?.signal);
    const aiConfidence = clamp(toNum(aiSignal?.confidence) ?? 50);

    const sentimentSignal = toSignal(sentiment?.signal);
    const fearGreed = clamp(toNum(sentiment?.fear_greed_index) ?? 50);
    const sentimentFromIndex: SentimentSignal = signalFromFearGreed(fearGreed);

    const trendPct = typeof trendPctInput === "number" ? trendPctInput : computeTrendPct(points);
    const trendSignal: SentimentSignal = trendDirectionFromPct(trendPct);

    const volatilityPct = typeof volatilityPctInput === "number" ? volatilityPctInput : computeVolatilityPct(points);

    const spreadScore = spreadStabilityScore(spreadPct);
    const volScore = volatilityScore(volatilityPct);

    const sidewaysPenalty = Math.abs(trendPct) < 0.2 ? 12 : Math.abs(trendPct) < 0.4 ? 6 : 0;
    const regime: "sideways" | "directional" = Math.abs(trendPct) < 0.25 ? "sideways" : "directional";

    const directionalVotes: SentimentSignal[] = [aiDirection, sentimentSignal, sentimentFromIndex, trendSignal];
    const bullishVotes = directionalVotes.filter((v) => v === "bullish").length;
    const bearishVotes = directionalVotes.filter((v) => v === "bearish").length;

    const alignmentScore = sentimentAlignmentScore(aiDirection, sentimentSignal, sentimentFromIndex) * 0.8 + (aiDirection === trendSignal ? 20 : 0);

    const confidence = clamp(aiConfidence * 0.45 + alignmentScore * 0.25 + spreadScore * 0.15 + volScore * 0.15 - sidewaysPenalty);

    const divergencePenalty = directionalVotes.some((v) => v !== "neutral") && bullishVotes > 0 && bearishVotes > 0 ? 20 : 0;
    const riskScore = clamp((100 - spreadScore) * 0.4 + (100 - volScore) * 0.4 + divergencePenalty + sidewaysPenalty * 0.7);
    const riskLabel: "Low" | "Medium" | "High" = deriveRiskLabel(riskScore);

    let decision: Decision = "HOLD";
    if (bullishVotes >= 3 && confidence >= 66 && riskLabel !== "High") decision = "BUY";
    else if (bearishVotes >= 3 && confidence >= 62) decision = "REDUCE";
    else if (confidence < 45 || riskLabel === "High" || (bullishVotes === 0 && bearishVotes === 0)) decision = "WATCH";

    return {
      decision,
      confidence,
      riskLabel,
      reasoning: decisionReasoning(decision),
      trendPct,
      volatilityPct,
      spreadScore,
      regime,
    };
  }, [aiSignal, sentiment, points, trendPctInput, volatilityPctInput, spreadPct]);

  const [stable, setStable] = useState<DecisionResult>(proposed);
  const lastDecisionRef = useRef<Decision>(proposed.decision);
  const lastSwitchAtRef = useRef<number>(Date.now());
  const proposalPersistRef = useRef<{ decision: Decision; count: number }>({ decision: proposed.decision, count: 1 });
  const freezeByRefreshRef = useRef<boolean>(false);

  useEffect(() => {
    freezeByRefreshRef.current = loading;
  }, [loading]);

  useEffect(() => {
    const now = Date.now();
    if (proposalPersistRef.current.decision === proposed.decision) {
      proposalPersistRef.current.count += 1;
    } else {
      proposalPersistRef.current = { decision: proposed.decision, count: 1 };
    }

    const requiredPersistence = proposed.regime === "sideways" ? 3 : 2;
    const decisionChanged = proposed.decision !== lastDecisionRef.current;
    const cooldownMs =
      lastDecisionRef.current === "BUY" || lastDecisionRef.current === "REDUCE" || proposed.decision === "BUY" || proposed.decision === "REDUCE"
        ? 9000
        : 5500;

    if (freezeByRefreshRef.current) {
      setStable((prev) => ({
        ...prev,
        confidence: dampValue(prev.confidence, proposed.confidence, 2),
        trendPct: proposed.trendPct,
        volatilityPct: proposed.volatilityPct,
        spreadScore: proposed.spreadScore,
        riskLabel: proposed.riskLabel,
      }));
      return;
    }

    if (decisionChanged) {
      const canSwitch = proposalPersistRef.current.count >= requiredPersistence && now - lastSwitchAtRef.current >= cooldownMs;
      if (canSwitch) {
        lastDecisionRef.current = proposed.decision;
        lastSwitchAtRef.current = now;
      }
    }

    const effectiveDecision = lastDecisionRef.current;
    setStable((prev) => ({
      ...proposed,
      decision: effectiveDecision,
      reasoning: decisionReasoning(effectiveDecision),
      confidence: dampValue(prev.confidence, proposed.confidence, 5),
    }));
  }, [proposed, loading, symbol, timeframe]);

  const decisionTone =
    stable.decision === "BUY"
      ? isDark
        ? "text-emerald-300"
        : "text-emerald-700"
      : stable.decision === "REDUCE"
      ? isDark
        ? "text-rose-300"
        : "text-rose-700"
      : stable.decision === "WATCH"
      ? isDark
        ? "text-amber-300"
        : "text-amber-700"
      : isDark
      ? "text-cyan-300"
      : "text-blue-700";

  return (
    <section
      className={`fade-up mt-6 rounded-2xl border p-4 backdrop-blur-xl md:p-6 ${
        isDark ? "border-slate-600/70 bg-slate-900" : "border-slate-200 bg-white"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className={`text-xs uppercase tracking-[0.16em] ${isDark ? "text-cyan-200/80" : "text-blue-700/80"}`}>
            Decision Engine
          </p>
          <h2 className="font-title text-lg font-semibold">{symbol} Trade Stance</h2>
        </div>
        <div className={`rounded-full px-3 py-1 text-xs ${isDark ? "bg-slate-800 text-slate-200" : "bg-slate-100 text-slate-700"}`}>
          {loading ? "Refreshing..." : "Live Decision"}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className={`rounded-xl border p-3 ${isDark ? "border-slate-700 bg-slate-800/60" : "border-slate-200 bg-slate-50/80"}`}>
          <p className={`text-[11px] uppercase tracking-[0.14em] ${isDark ? "text-slate-400" : "text-slate-500"}`}>Decision</p>
          <p className={`font-title mt-2 text-2xl font-semibold ${decisionTone}`}>{stable.decision}</p>
        </div>
        <div className={`rounded-xl border p-3 ${isDark ? "border-slate-700 bg-slate-800/60" : "border-slate-200 bg-slate-50/80"}`}>
          <p className={`text-[11px] uppercase tracking-[0.14em] ${isDark ? "text-slate-400" : "text-slate-500"}`}>Confidence</p>
          <p className="font-title mt-2 text-2xl font-semibold">{stable.confidence.toFixed(1)}%</p>
        </div>
        <div className={`rounded-xl border p-3 ${isDark ? "border-slate-700 bg-slate-800/60" : "border-slate-200 bg-slate-50/80"}`}>
          <p className={`text-[11px] uppercase tracking-[0.14em] ${isDark ? "text-slate-400" : "text-slate-500"}`}>Risk Label</p>
          <p className="font-title mt-2 text-2xl font-semibold">{stable.riskLabel}</p>
        </div>
      </div>

      <p className={`mt-4 text-sm leading-relaxed ${isDark ? "text-slate-300" : "text-slate-700"}`}>{stable.reasoning}</p>
      <p className={`mt-2 text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}>
        Trend {stable.trendPct >= 0 ? "+" : ""}
        {stable.trendPct.toFixed(2)}% - Volatility {stable.volatilityPct.toFixed(3)}% - Spread Stability {stable.spreadScore.toFixed(0)}/100
      </p>
    </section>
  );
}

const DecisionCard = memo(DecisionCardComponent);
export default DecisionCard;
