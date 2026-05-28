"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { compactUsageMap, getArrayCountFromStorage, getReplayUsageFromStorage, safeParseJson } from "@/lib/intelligence";

type DnaProfile =
  | "Momentum Trader"
  | "Long-Term Investor"
  | "Volatility Hunter"
  | "Sentiment Reactive"
  | "Passive Observer";

type DnaStore = {
  version: 1;
  updatedAt: string;
  firstSeenAt: string;
  totalSessions: number;
  interactionCount: number;
  timeframeUsage: Record<string, number>;
  coinUsage: Record<string, number>;
  currencyUsage: Record<string, number>;
  watchlistSnapshot: number;
  portfolioSnapshot: number;
  replayUsage: number;
  sentimentToggles: number;
};

type PersonalMarketDNAProps = {
  symbol: string;
  timeframe: string;
  currency: string;
  trendPct: number | null;
  spreadPct: number | null;
  sentimentSignal?: "bullish" | "bearish" | "neutral";
  isDark: boolean;
};

const STORAGE_KEY = "aurus-market-dna:v1";
const WRITE_DEBOUNCE_MS = 900;
const MAX_BUCKETS = 24;
const MAX_STORAGE_BYTES = 16 * 1024;
const DAILY_DECAY = 0.985;

function nowIso(): string {
  return new Date().toISOString();
}

function createDefaultStore(): DnaStore {
  const now = nowIso();
  return {
    version: 1,
    updatedAt: now,
    firstSeenAt: now,
    totalSessions: 1,
    interactionCount: 0,
    timeframeUsage: {},
    coinUsage: {},
    currencyUsage: {},
    watchlistSnapshot: 0,
    portfolioSnapshot: 0,
    replayUsage: 0,
    sentimentToggles: 0,
  };
}

function applyDecay(store: DnaStore): DnaStore {
  const ageMs = Date.now() - Date.parse(store.updatedAt || store.firstSeenAt);
  if (!Number.isFinite(ageMs) || ageMs <= 0) return store;
  const days = ageMs / (24 * 60 * 60 * 1000);
  if (days < 0.5) return store;
  const decay = Math.pow(DAILY_DECAY, days);
  const next = { ...store };
  next.interactionCount = Math.max(0, next.interactionCount * decay);
  next.sentimentToggles = Math.max(0, next.sentimentToggles * decay);
  next.replayUsage = Math.max(0, next.replayUsage * decay);
  next.timeframeUsage = Object.fromEntries(Object.entries(next.timeframeUsage).map(([k, v]) => [k, Math.max(0, v * decay)]));
  next.coinUsage = Object.fromEntries(Object.entries(next.coinUsage).map(([k, v]) => [k, Math.max(0, v * decay)]));
  next.currencyUsage = Object.fromEntries(Object.entries(next.currencyUsage).map(([k, v]) => [k, Math.max(0, v * decay)]));
  return next;
}

function normalizeStore(store: DnaStore): DnaStore {
  const next = { ...store };
  next.timeframeUsage = compactUsageMap(next.timeframeUsage, MAX_BUCKETS);
  next.coinUsage = compactUsageMap(next.coinUsage, MAX_BUCKETS);
  next.currencyUsage = compactUsageMap(next.currencyUsage, MAX_BUCKETS);
  next.interactionCount = Number(next.interactionCount.toFixed(3));
  next.sentimentToggles = Number(next.sentimentToggles.toFixed(3));
  next.replayUsage = Number(next.replayUsage.toFixed(3));
  return next;
}

function safeParseStore(raw: string | null): DnaStore {
  const parsed = safeParseJson<Partial<DnaStore> | null>(raw, null, MAX_STORAGE_BYTES);
  if (!parsed || typeof parsed !== "object") return createDefaultStore();
  try {
    const base = createDefaultStore();
    const next: DnaStore = {
      ...base,
      ...parsed,
      version: 1,
      timeframeUsage: parsed.timeframeUsage && typeof parsed.timeframeUsage === "object" ? (parsed.timeframeUsage as Record<string, number>) : {},
      coinUsage: parsed.coinUsage && typeof parsed.coinUsage === "object" ? (parsed.coinUsage as Record<string, number>) : {},
      currencyUsage: parsed.currencyUsage && typeof parsed.currencyUsage === "object" ? (parsed.currencyUsage as Record<string, number>) : {},
      totalSessions: Number.isFinite(parsed.totalSessions) ? Math.max(1, Number(parsed.totalSessions)) : 1,
      interactionCount: Number.isFinite(parsed.interactionCount) ? Math.max(0, Number(parsed.interactionCount)) : 0,
      replayUsage: Number.isFinite(parsed.replayUsage) ? Math.max(0, Number(parsed.replayUsage)) : 0,
      sentimentToggles: Number.isFinite(parsed.sentimentToggles) ? Math.max(0, Number(parsed.sentimentToggles)) : 0,
      watchlistSnapshot: Number.isFinite(parsed.watchlistSnapshot) ? Math.max(0, Number(parsed.watchlistSnapshot)) : 0,
      portfolioSnapshot: Number.isFinite(parsed.portfolioSnapshot) ? Math.max(0, Number(parsed.portfolioSnapshot)) : 0,
    };
    return normalizeStore(next);
  } catch {
    return createDefaultStore();
  }
}

function getTopKey(map: Record<string, number>): string {
  const entries = Object.entries(map);
  if (entries.length === 0) return "-";
  entries.sort((a, b) => b[1] - a[1]);
  return entries[0][0];
}

function safePct(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function deriveProfile(store: DnaStore, trendPct: number | null, spreadPct: number | null, sentimentSignal?: string): {
  profile: DnaProfile;
  confidence: number;
  summary: string;
  drivers: string[];
} {
  const tf = store.timeframeUsage;
  const totalTf = Object.values(tf).reduce((s, v) => s + v, 0) || 1;
  const shortTf = (tf["24H"] ?? 0) + (tf["7D"] ?? 0);
  const longTf = (tf["90D"] ?? 0) + (tf["1Y"] ?? 0);
  const shortRatio = shortTf / totalTf;
  const longRatio = longTf / totalTf;

  const interactionDensity = Math.min(store.interactionCount / Math.max(1, store.totalSessions), 40);
  const spread = typeof spreadPct === "number" ? spreadPct : 0.7;
  const trend = typeof trendPct === "number" ? Math.abs(trendPct) : 0;

  const scores: Record<DnaProfile, number> = {
    "Momentum Trader": shortRatio * 45 + interactionDensity * 0.8 + Math.min(trend, 5) * 6,
    "Long-Term Investor": longRatio * 55 + Math.max(0, (store.portfolioSnapshot - store.watchlistSnapshot) * 1.2) + (store.replayUsage > 0 ? 8 : 0),
    "Volatility Hunter": Math.min(spread, 3) * 20 + Math.min(trend, 8) * 4 + shortRatio * 20,
    "Sentiment Reactive": Math.min(store.sentimentToggles, 30) * 2 + (sentimentSignal && sentimentSignal !== "neutral" ? 18 : 8) + shortRatio * 15,
    "Passive Observer": Math.max(0, 32 - interactionDensity) + (store.interactionCount < 18 ? 20 : 0) + (store.watchlistSnapshot > 0 ? 6 : 0),
  };

  const ranked = (Object.keys(scores) as DnaProfile[]).sort((a, b) => scores[b] - scores[a]);
  const profile = ranked[0];
  const top = scores[ranked[0]];
  const second = scores[ranked[1]] ?? 0;
  const baseConfidence = Math.max(52, Math.min(96, 60 + (top - second)));
  const sampleSize = Math.max(0, store.interactionCount);
  const samplePenalty = sampleSize < 8 ? 18 : sampleSize < 16 ? 12 : sampleSize < 28 ? 7 : 0;
  const confidence = Math.max(42, Math.min(96, baseConfidence - samplePenalty));

  const drivers = [
    `Top coin focus: ${getTopKey(store.coinUsage)}`,
    `Timeframe preference: ${getTopKey(store.timeframeUsage)}`,
    `Activity intensity: ${store.interactionCount.toFixed(1)} interactions across ${store.totalSessions} sessions`,
    `Watchlist ${store.watchlistSnapshot} - Portfolio ${store.portfolioSnapshot} - Replay ${store.replayUsage.toFixed(1)}`,
  ];

  const summaryMap: Record<DnaProfile, string> = {
    "Momentum Trader": "Behavior favors faster rotations, short windows, and trend-following decision patterns.",
    "Long-Term Investor": "Usage indicates longer-horizon monitoring with stronger portfolio anchoring than frequent switching.",
    "Volatility Hunter": "Interaction patterns align with higher spread/trend swings and active response to market movement.",
    "Sentiment Reactive": "Behavior appears driven by directional sentiment shifts and rapid interpretation changes.",
    "Passive Observer": "Profile suggests light-touch monitoring with selective interactions and lower tactical churn.",
  };

  if (typeof trendPct === "number" && trendPct !== 0) {
    drivers.push(`Current trend context: ${safePct(trendPct)}`);
  }

  return { profile, confidence, summary: summaryMap[profile], drivers };
}

function PersonalMarketDNAComponent({
  symbol,
  timeframe,
  currency,
  trendPct,
  spreadPct,
  sentimentSignal,
  isDark,
}: PersonalMarketDNAProps) {
  const [store, setStore] = useState<DnaStore | null>(null);
  const writeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastKeyRef = useRef<string>("");
  const lastSentimentRef = useRef<string | undefined>(undefined);
  const replaySmoothedRef = useRef<number>(0);

  useEffect(() => {
    const existing = normalizeStore(applyDecay(safeParseStore(localStorage.getItem(STORAGE_KEY))));
    existing.totalSessions = Math.max(1, (existing.totalSessions ?? 0) + 1);
    existing.updatedAt = nowIso();
    setStore(existing);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(existing));
    replaySmoothedRef.current = existing.replayUsage ?? 0;
  }, []);

  useEffect(() => {
    if (!store) return;
    const key = `${symbol}|${timeframe}|${currency}`;
    const next: DnaStore = { ...store };
    let changed = false;

    if (key !== lastKeyRef.current) {
      next.interactionCount += 1;
      next.coinUsage[symbol] = (next.coinUsage[symbol] ?? 0) + 1;
      next.timeframeUsage[timeframe] = (next.timeframeUsage[timeframe] ?? 0) + 1;
      next.currencyUsage[currency] = (next.currencyUsage[currency] ?? 0) + 1;
      next.watchlistSnapshot = getArrayCountFromStorage("aurus-watchlist");
      next.portfolioSnapshot = getArrayCountFromStorage("aurus-portfolio");

      const replayRaw = getReplayUsageFromStorage();
      replaySmoothedRef.current = replaySmoothedRef.current * 0.75 + replayRaw * 0.25;
      next.replayUsage = replaySmoothedRef.current;

      next.updatedAt = nowIso();
      lastKeyRef.current = key;
      changed = true;
    }

    if (lastSentimentRef.current !== undefined && sentimentSignal && sentimentSignal !== lastSentimentRef.current) {
      next.sentimentToggles += 1;
      next.updatedAt = nowIso();
      changed = true;
    }
    lastSentimentRef.current = sentimentSignal;

    if (!changed) return;
    const normalized = normalizeStore(next);
    setStore(normalized);

    if (writeTimerRef.current) clearTimeout(writeTimerRef.current);
    writeTimerRef.current = setTimeout(() => {
      try {
        const payload = JSON.stringify(normalized);
        if (payload.length <= MAX_STORAGE_BYTES) {
          localStorage.setItem(STORAGE_KEY, payload);
        } else {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeStore(createDefaultStore())));
        }
      } catch {
        // ignore write failures
      }
    }, WRITE_DEBOUNCE_MS);
  }, [store, symbol, timeframe, currency, sentimentSignal]);

  useEffect(() => {
    return () => {
      if (writeTimerRef.current) clearTimeout(writeTimerRef.current);
    };
  }, []);

  const derived = useMemo(() => {
    if (!store) return null;
    return deriveProfile(store, trendPct, spreadPct, sentimentSignal);
  }, [store, trendPct, spreadPct, sentimentSignal]);

  if (!derived || !store) {
    return (
      <section
        className={`fade-up mt-6 rounded-2xl border p-4 backdrop-blur-xl md:p-6 ${
          isDark ? "border-slate-600/70 bg-slate-900" : "border-slate-200 bg-white"
        }`}
      >
        <div className="skeleton-shimmer h-20 w-full rounded-xl bg-slate-400/25 animate-pulse" />
      </section>
    );
  }

  const profileTone =
    derived.profile === "Momentum Trader"
      ? isDark
        ? "text-cyan-300"
        : "text-blue-700"
      : derived.profile === "Long-Term Investor"
      ? isDark
        ? "text-emerald-300"
        : "text-emerald-700"
      : derived.profile === "Volatility Hunter"
      ? isDark
        ? "text-amber-300"
        : "text-amber-700"
      : derived.profile === "Sentiment Reactive"
      ? isDark
        ? "text-fuchsia-300"
        : "text-fuchsia-700"
      : isDark
      ? "text-slate-300"
      : "text-slate-700";

  return (
    <section
      className={`fade-up mt-6 rounded-2xl border p-4 backdrop-blur-xl md:p-6 ${
        isDark ? "border-slate-600/70 bg-slate-900" : "border-slate-200 bg-white"
      }`}
    >
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <p className={`text-xs uppercase tracking-[0.16em] ${isDark ? "text-cyan-200/80" : "text-blue-700/80"}`}>
            Personal Market DNA
          </p>
          <h2 className={`font-title text-lg font-semibold ${profileTone}`}>{derived.profile}</h2>
        </div>
        <div className={`rounded-full px-3 py-1 text-xs ${isDark ? "bg-slate-800 text-slate-200" : "bg-slate-100 text-slate-700"}`}>
          Confidence {derived.confidence.toFixed(1)}%
        </div>
      </div>

      <p className={`mt-3 text-sm leading-relaxed ${isDark ? "text-slate-300" : "text-slate-700"}`}>{derived.summary}</p>

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className={`rounded-xl border p-3 ${isDark ? "border-slate-700 bg-slate-800/60" : "border-slate-200 bg-slate-50/80"}`}>
          <p className={`text-[11px] uppercase tracking-[0.14em] ${isDark ? "text-slate-400" : "text-slate-500"}`}>Behavior Signals</p>
          <ul className={`mt-2 space-y-1 text-sm ${isDark ? "text-slate-300" : "text-slate-700"}`}>
            {derived.drivers.slice(0, 2).map((line) => (
              <li key={line}>- {line}</li>
            ))}
          </ul>
        </div>
        <div className={`rounded-xl border p-3 ${isDark ? "border-slate-700 bg-slate-800/60" : "border-slate-200 bg-slate-50/80"}`}>
          <p className={`text-[11px] uppercase tracking-[0.14em] ${isDark ? "text-slate-400" : "text-slate-500"}`}>Activity Footprint</p>
          <ul className={`mt-2 space-y-1 text-sm ${isDark ? "text-slate-300" : "text-slate-700"}`}>
            {derived.drivers.slice(2).map((line) => (
              <li key={line}>- {line}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

const PersonalMarketDNA = memo(PersonalMarketDNAComponent);
export default PersonalMarketDNA;
