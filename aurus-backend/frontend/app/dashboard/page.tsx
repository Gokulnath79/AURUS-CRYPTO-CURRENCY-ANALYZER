"use client";

import { type ChangeEvent, useCallback, useEffect, useMemo, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import useSWR from "swr";
import { Bell, CircleDot, UserCircle2 } from "lucide-react";

import ErrorBoundary from "@/components/ErrorBoundary";
import { fetchJsonSafe } from "../lib/fetch-safe";
import { useTheme } from "../theme-provider";
import WatchlistPanel from "@/components/WatchlistPanel";
import PortfolioPanel from "@/components/PortfolioPanel";
import PortfolioChart from "@/components/PortfolioChart";
import NarrativePanel from "@/components/dashboard/NarrativePanel";
import DecisionCard from "@/components/dashboard/DecisionCard";
import { computeTrendPct, computeVolatilityPct, markInteraction, spreadPctFromAbs, useRenderDiagnostics } from "@/lib/intelligence";

const ThreeBackground = dynamic(() => import("@/components/ThreeBackground"), {
  ssr: false,
  loading: () => null,
});

const CandlestickChart = dynamic(() => import("@/components/CandlestickChart"), {
  ssr: false,
  loading: () => <div className="skeleton-shimmer h-[340px] w-full rounded-xl bg-slate-700/45" />,
});
const PersonalMarketDNA = dynamic(() => import("@/components/dashboard/PersonalMarketDNA"), {
  ssr: false,
  loading: () => <div className="skeleton-shimmer mt-6 h-24 w-full rounded-2xl bg-slate-700/35" />,
});

type CoinCode = "BTC" | "ETH" | "USDT" | "SOL" | "XRP" | "BNB" | "USDC" | "ADA" | "DOGE" | "TRX" | "SHIB" | "BDX";
type Timeframe = "24H" | "7D" | "30D" | "90D" | "1Y";
type Currency = "USD" | "INR" | "EUR" | "GBP" | "JPY" | "AED";

type PricePoint = { timestamp: number; time: number; price: number };
type PriceResponse = { symbol?: string; price?: number; currency?: string; updated_at?: string; source?: string };
type MarketResponse = {
  symbol?: string;
  currency?: string;
  days?: string;
  price?: number;
  updated_at?: string;
  market_cap?: number;
  volume_24h?: number;
  high_24h?: number;
  low_24h?: number;
  prices?: PricePoint[];
  source?: string;
};
type SentimentResponse = {
  signal?: "bullish" | "bearish" | "neutral";
  fear_greed_index?: number;
  counts?: { bullish?: number; bearish?: number; neutral?: number };
};
type AiSignalResponse = { signal?: "bullish" | "bearish" | "neutral"; confidence?: number };

const COINS: Array<{ symbol: CoinCode; name: string }> = [
  { symbol: "BTC", name: "Bitcoin" },
  { symbol: "ETH", name: "Ethereum" },
  { symbol: "USDT", name: "Tether" },
  { symbol: "SOL", name: "Solana" },
  { symbol: "XRP", name: "XRP" },
  { symbol: "BNB", name: "BNB" },
  { symbol: "USDC", name: "USD Coin" },
  { symbol: "ADA", name: "Cardano" },
  { symbol: "DOGE", name: "Dogecoin" },
  { symbol: "TRX", name: "TRON" },
  { symbol: "SHIB", name: "Shiba Inu" },
  { symbol: "BDX", name: "Beldex" },
];

const TIMEFRAMES: Timeframe[] = ["24H", "7D", "30D", "90D", "1Y"];
const CURRENCIES: Currency[] = ["USD", "INR", "EUR", "GBP", "JPY", "AED"];
const NAV_ITEMS = ["Dashboard", "Markets", "Watchlist", "Portfolio", "AI Signals", "News", "Alerts"] as const;

const priceSwrOptions = {
  refreshInterval: 10000,
  revalidateOnFocus: false,
  dedupingInterval: 9000,
  keepPreviousData: true,
};

const marketSwrOptions = {
  refreshInterval: 60000,
  revalidateOnFocus: false,
  dedupingInterval: 15000,
  keepPreviousData: true,
};

const slowSwrOptions = {
  refreshInterval: 30000,
  revalidateOnFocus: false,
  dedupingInterval: 15000,
  keepPreviousData: true,
};
const swrFetcher = (url: string) => fetchJsonSafe<unknown>(url);

function useDebouncedValue<T>(value: T, delay = 150): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);

  return debounced;
}

function unwrapData<T>(input: unknown): T | null {
  if (!input || typeof input !== "object") return null;
  const root = input as Record<string, unknown>;
  if (root.data && typeof root.data === "object") return root.data as T;
  return input as T;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function money(value: number | null | undefined, currency: Currency): string {
  if (typeof value !== "number" || Number.isNaN(value)) return "N/A";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: value < 1 ? 6 : 2,
  }).format(value);
}

function moneyCompact(value: number | null | undefined, currency: Currency): string {
  if (typeof value !== "number" || Number.isNaN(value)) return "N/A";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(value);
}

function signedPct(value: number | null | undefined): string {
  if (typeof value !== "number" || Number.isNaN(value)) return "N/A";
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function Skeleton({ className }: { className: string }) {
  return <div className={`skeleton-shimmer animate-pulse rounded-lg bg-slate-400/25 ${className}`} />;
}

function Card({
  title,
  value,
  hint,
  loading,
  isDark,
  badge,
  indicator = "neutral",
}: {
  title: string;
  value: string;
  hint?: string;
  loading?: boolean;
  isDark: boolean;
  badge?: string;
  indicator?: "up" | "down" | "neutral";
}) {
  const indicatorTone =
    indicator === "up"
      ? isDark
        ? "text-emerald-300"
        : "text-emerald-700"
      : indicator === "down"
      ? isDark
        ? "text-rose-300"
        : "text-rose-700"
      : isDark
      ? "text-slate-300"
      : "text-slate-700";

  return (
    <article
      className={`h-full rounded-2xl border p-4 backdrop-blur-md transition duration-300 hover:-translate-y-0.5 ${
        isDark
          ? "border-slate-600/70 bg-slate-900 hover:border-cyan-200/35"
          : "border-slate-200 bg-white hover:border-blue-300/70"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className={`text-[11px] uppercase tracking-[0.16em] ${isDark ? "text-slate-400" : "text-slate-600"}`}>{title}</p>
        {badge ? (
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${isDark ? "bg-slate-800 text-slate-300" : "bg-slate-100 text-slate-700"}`}>
            {badge}
          </span>
        ) : null}
      </div>
      {loading && (value === "N/A" || value === "--") ? (
        <Skeleton className="mt-2 h-8 w-32" />
      ) : (
        <p className={`font-title mt-2 text-2xl font-semibold ${isDark ? "text-slate-100" : "text-slate-900"}`}>{value}</p>
      )}
      <div className="mt-2 flex items-center justify-between gap-2">
        {hint ? <p className={`text-xs ${isDark ? "text-slate-500" : "text-slate-600"}`}>{hint}</p> : <span />}
        <span className={`text-[11px] font-medium ${indicatorTone}`}>{indicator === "up" ? "▲" : indicator === "down" ? "▼" : "•"}</span>
      </div>
      <div className={`mt-2 h-1.5 w-full overflow-hidden rounded-full ${isDark ? "bg-slate-800" : "bg-slate-100"}`}>
        <div
          className={`h-full rounded-full ${
            indicator === "up" ? "bg-emerald-500" : indicator === "down" ? "bg-rose-500" : "bg-cyan-500"
          }`}
          style={{ width: indicator === "neutral" ? "42%" : "66%" }}
        />
      </div>
    </article>
  );
}

export default function DashboardPage() {
  useRenderDiagnostics("dashboard-page");
  const [symbol, setSymbol] = useState<CoinCode>("BTC");
  const [timeframe, setTimeframe] = useState<Timeframe>("24H");
  const [currency, setCurrency] = useState<Currency>("USD");
  const [, startTransition] = useTransition();
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  const debouncedSymbol = useDebouncedValue(symbol, 150);
  const debouncedCurrency = useDebouncedValue(currency, 150);
  const sidePanelCurrency = useDebouncedValue(currency, 500);
  const marketKey = `${debouncedSymbol}:${debouncedCurrency}:${timeframe}`;
  const priceKey = `${debouncedSymbol}:${debouncedCurrency}`;
  const [secondaryReady, setSecondaryReady] = useState(true);
  const [cachedPriceByKey, setCachedPriceByKey] = useState<Record<string, PriceResponse>>({});
  const [cachedMarketByKey, setCachedMarketByKey] = useState<Record<string, MarketResponse>>({});
  const [chartCacheByKey, setChartCacheByKey] = useState<Record<string, PricePoint[]>>({});
  const [lastVisibleChartData, setLastVisibleChartData] = useState<PricePoint[]>([]);
  const [lastSentiment, setLastSentiment] = useState<SentimentResponse | null>(null);
  const [lastAiSignal, setLastAiSignal] = useState<AiSignalResponse | null>(null);

  useEffect(() => {
    setSecondaryReady(false);
    const id = setTimeout(() => setSecondaryReady(true), 120);
    return () => clearTimeout(id);
  }, [debouncedSymbol]);

  const onSymbolChange = useCallback((e: ChangeEvent<HTMLSelectElement>) => {
    const next = e.target.value as CoinCode;
    markInteraction("coin-switch");
    startTransition(() => setSymbol(next));
  }, []);

  const onCurrencyChange = useCallback((e: ChangeEvent<HTMLSelectElement>) => {
    const next = e.target.value as Currency;
    markInteraction("currency-switch");
    startTransition(() => setCurrency(next));
  }, []);

  const onTimeframeClick = useCallback((tf: Timeframe) => {
    markInteraction("timeframe-switch");
    startTransition(() => setTimeframe(tf));
  }, []);

  const { data: priceRaw, isLoading: priceLoading } = useSWR(
    `/api/price?symbol=${encodeURIComponent(debouncedSymbol)}&currency=${encodeURIComponent(debouncedCurrency)}`,
    swrFetcher,
    priceSwrOptions
  );

  const { data: marketRaw, isLoading: marketLoading } = useSWR(
    `/api/market?symbol=${encodeURIComponent(debouncedSymbol)}&timeframe=${encodeURIComponent(timeframe)}&currency=${encodeURIComponent(
      debouncedCurrency
    )}`,
    swrFetcher,
    marketSwrOptions
  );

  const { data: sentimentRaw, isLoading: sentimentLoading } = useSWR(
    secondaryReady ? `/api/sentiment?symbol=${encodeURIComponent(`${debouncedSymbol}USD`)}` : null,
    swrFetcher,
    slowSwrOptions
  );

  const { data: aiRaw, isLoading: aiLoading } = useSWR(
    secondaryReady ? `/api/ai-signal?symbol=${encodeURIComponent(`${debouncedSymbol}USD`)}` : null,
    swrFetcher,
    slowSwrOptions
  );

  const incomingPrice = useMemo(() => unwrapData<PriceResponse>(priceRaw), [priceRaw]);
  const incomingMarket = useMemo(() => unwrapData<MarketResponse>(marketRaw), [marketRaw]);
  const incomingSentiment = useMemo(() => unwrapData<SentimentResponse>(sentimentRaw), [sentimentRaw]);
  const incomingAiSignal = useMemo(() => unwrapData<AiSignalResponse>(aiRaw), [aiRaw]);

  useEffect(() => {
    if (!incomingPrice || typeof incomingPrice.price !== "number") return;
    setCachedPriceByKey((prev) => {
      const existing = prev[priceKey];
      if (existing?.price === incomingPrice.price && existing?.updated_at === incomingPrice.updated_at) {
        return prev;
      }
      return { ...prev, [priceKey]: incomingPrice };
    });
  }, [incomingPrice, priceKey]);

  useEffect(() => {
    if (!incomingMarket || !Array.isArray(incomingMarket.prices) || incomingMarket.prices.length < 2) return;
    const incomingSeriesLength = incomingMarket.prices.length;
    setCachedMarketByKey((prev) => {
      const existing = prev[marketKey];
      if (existing?.updated_at === incomingMarket.updated_at && existing?.prices?.length === incomingSeriesLength) {
        return prev;
      }
      return { ...prev, [marketKey]: incomingMarket };
    });
  }, [incomingMarket, marketKey]);

  useEffect(() => {
    if (!incomingSentiment || typeof incomingSentiment.fear_greed_index !== "number") return;
    setLastSentiment(incomingSentiment);
  }, [incomingSentiment]);

  useEffect(() => {
    if (!incomingAiSignal || !incomingAiSignal.signal) return;
    setLastAiSignal(incomingAiSignal);
  }, [incomingAiSignal]);

  const price = useMemo(() => {
    const cached = cachedPriceByKey[priceKey] ?? null;
    if (!incomingPrice) return cached;
    const source = typeof incomingPrice.source === "string" ? incomingPrice.source : "";
    if ((source.includes("fallback") || source.includes("degraded")) && cached) return cached;
    return incomingPrice;
  }, [incomingPrice, cachedPriceByKey, priceKey]);

  const market = useMemo(() => {
    const cached = cachedMarketByKey[marketKey] ?? null;
    if (!incomingMarket) return cached;
    const series = incomingMarket.prices;
    const isFallback = typeof incomingMarket.source === "string" && incomingMarket.source.includes("fallback");
    const hasSolidSeries = Array.isArray(series) && series.length >= 2;
    if ((!hasSolidSeries || isFallback) && cached) return cached;
    return incomingMarket;
  }, [incomingMarket, cachedMarketByKey, marketKey]);
  const sentiment = incomingSentiment ?? lastSentiment;
  const aiSignal = incomingAiSignal ?? lastAiSignal;

  const chartData = useMemo(() => {
    const source = market?.prices;
    if (!source || !Array.isArray(source)) return [];
    return source.filter(
      (p) =>
        typeof p?.time === "number" &&
        typeof p?.timestamp === "number" &&
        typeof p?.price === "number"
    );
  }, [market]);

  useEffect(() => {
    if (chartData.length > 1) {
      setChartCacheByKey((prev) => {
        const existing = prev[marketKey];
        if (existing && existing.length === chartData.length && existing[existing.length - 1]?.time === chartData[chartData.length - 1]?.time) {
          return prev;
        }
        return { ...prev, [marketKey]: chartData };
      });
      setLastVisibleChartData(chartData);
    }
  }, [chartData, marketKey]);

  const hasUsableChartData = chartData.length >= 2;
  const keyScopedChartData = hasUsableChartData ? chartData : chartCacheByKey[marketKey] ?? [];
  const isMarketDegraded =
    !hasUsableChartData && typeof market?.source === "string" && market.source.includes("fallback");
  const isUsingPreviousChartDuringRefresh =
    keyScopedChartData.length === 0 && (marketLoading || isMarketDegraded) && lastVisibleChartData.length > 0;
  const displayChartData = keyScopedChartData.length > 0 ? keyScopedChartData : isUsingPreviousChartDuringRefresh ? lastVisibleChartData : [];
  const latestChartPrice = useMemo(
    () => (displayChartData.length > 0 ? displayChartData[displayChartData.length - 1].price : null),
    [displayChartData]
  );
  const trendPct = useMemo(() => (displayChartData.length >= 2 ? computeTrendPct(displayChartData) : null), [displayChartData]);
  const volatilityPct = useMemo(() => (displayChartData.length >= 3 ? computeVolatilityPct(displayChartData) : null), [displayChartData]);
  const livePriceNumber = useMemo(
    () => asNumber(price?.price) ?? asNumber(market?.price) ?? latestChartPrice,
    [price, market, latestChartPrice]
  );
  const derivedLowHigh = useMemo(() => {
    if (displayChartData.length === 0) return { low: null as number | null, high: null as number | null };
    let low = Number.POSITIVE_INFINITY;
    let high = Number.NEGATIVE_INFINITY;
    for (const p of displayChartData) {
      if (typeof p.price !== "number") continue;
      low = Math.min(low, p.price);
      high = Math.max(high, p.price);
    }
    if (!Number.isFinite(low) || !Number.isFinite(high)) return { low: null, high: null };
    return { low, high };
  }, [displayChartData]);
  const high24h = asNumber(market?.high_24h) ?? derivedLowHigh.high;
  const low24h = asNumber(market?.low_24h) ?? derivedLowHigh.low;
  const derivedSpreadAbs = useMemo(() => {
    if (typeof high24h !== "number" || typeof low24h !== "number") return null;
    if (!Number.isFinite(high24h) || !Number.isFinite(low24h) || high24h < low24h) return null;
    return high24h - low24h;
  }, [high24h, low24h]);
  const spreadAbs = derivedSpreadAbs;
  const spreadPct = useMemo(() => spreadPctFromAbs(spreadAbs, livePriceNumber), [spreadAbs, livePriceNumber]);
  const spreadHint = useMemo(() => {
    if (market?.updated_at) {
      return `Derived from market range - ${new Date(market.updated_at).toLocaleTimeString()}`;
    }
    return "Derived from market range";
  }, [market?.updated_at]);
  const sentimentHint = useMemo(() => {
    if (!sentiment?.counts) return undefined;
    return `Bullish ${sentiment.counts.bullish ?? 0} | Neutral ${sentiment.counts.neutral ?? 0} | Bearish ${sentiment.counts.bearish ?? 0}`;
  }, [sentiment]);

  const selectedCoin = useMemo(() => COINS.find((coin) => coin.symbol === symbol), [symbol]);
  const marketBias = useMemo(() => {
    const ai = aiSignal?.signal ?? "neutral";
    const ss = sentiment?.signal ?? "neutral";
    const tp = typeof trendPct === "number" ? trendPct : 0;
    if ((ai === "bullish" && ss !== "bearish") || tp > 0.4) return "Bullish";
    if ((ai === "bearish" && ss !== "bullish") || tp < -0.4) return "Bearish";
    return "Neutral";
  }, [aiSignal?.signal, sentiment?.signal, trendPct]);
  const trendStrength = useMemo(() => {
    if (typeof trendPct !== "number") return "Low";
    const abs = Math.abs(trendPct);
    if (abs > 3) return "High";
    if (abs > 1.2) return "Medium";
    return "Low";
  }, [trendPct]);
  const spreadStabilityLabel = useMemo(() => {
    if (typeof spreadPct !== "number") return "Moderate";
    if (spreadPct <= 0.35) return "High";
    if (spreadPct <= 0.9) return "Moderate";
    return "Low";
  }, [spreadPct]);

  return (
    <ErrorBoundary fallback={<div className="p-6 text-sm text-slate-300">Unable to render dashboard.</div>}>
      <main className={`relative min-h-screen transition-all duration-300 ${isDark ? "text-slate-100" : "text-slate-900"}`}>
        <div className="absolute inset-0 pointer-events-none opacity-50 z-0 overflow-hidden">
          <ThreeBackground coin={debouncedSymbol} theme={theme} />
        </div>
        <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
          <div className={`absolute -left-20 top-20 h-64 w-64 rounded-full blur-3xl ${isDark ? "bg-cyan-500/20" : "bg-blue-300/35"}`} />
          <div className={`absolute right-0 top-1/3 h-72 w-72 rounded-full blur-3xl ${isDark ? "bg-indigo-500/15" : "bg-emerald-300/25"}`} />
          <div className={`absolute bottom-0 left-1/3 h-60 w-60 rounded-full blur-3xl ${isDark ? "bg-teal-500/12" : "bg-cyan-200/30"}`} />
        </div>

        <div className="relative z-10 mx-auto max-w-[1520px] px-4 py-4 md:px-6 md:py-6">
          <header
            className={`fade-up sticky top-3 z-40 rounded-2xl border px-4 py-3 backdrop-blur-xl md:px-5 ${
              isDark ? "border-slate-600/70 bg-slate-900/95" : "border-slate-200 bg-white/95"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4">
                <div>
                  <p className={`text-[10px] uppercase tracking-[0.18em] ${isDark ? "text-cyan-200/80" : "text-blue-700/80"}`}>Aurus</p>
                  <p className="font-title text-lg font-semibold leading-tight">Institutional Intelligence Desk</p>
                </div>
                <nav className="hidden xl:flex items-center gap-1">
                  {NAV_ITEMS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      className={`rounded-lg px-3 py-1.5 text-xs transition ${
                        item === "Dashboard"
                          ? isDark
                            ? "bg-slate-800 text-slate-100"
                            : "bg-slate-100 text-slate-900"
                          : isDark
                          ? "text-slate-300 hover:bg-slate-800/70"
                          : "text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </nav>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select className="input-glass rounded-xl px-3 py-2 text-xs md:text-sm" value={symbol} onChange={onSymbolChange}>
                  {COINS.map((coin) => (
                    <option key={coin.symbol} value={coin.symbol} className="text-slate-900">
                      {coin.symbol}
                    </option>
                  ))}
                </select>
                <select className="input-glass rounded-xl px-3 py-2 text-xs md:text-sm" value={currency} onChange={onCurrencyChange}>
                  {CURRENCIES.map((code) => (
                    <option key={code} value={code} className="text-slate-900">
                      {code}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={toggleTheme} className="btn-ghost rounded-xl px-3 py-2 text-xs md:text-sm">
                  {theme === "dark" ? "Light" : "Dark"}
                </button>
                <button
                  type="button"
                  className={`rounded-xl border p-2 transition ${isDark ? "border-slate-700 bg-slate-800 text-slate-300 hover:text-slate-100" : "border-slate-200 bg-slate-100 text-slate-700 hover:text-slate-900"}`}
                  aria-label="Notifications"
                >
                  <Bell className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  className={`rounded-xl border p-2 transition ${isDark ? "border-slate-700 bg-slate-800 text-slate-300 hover:text-slate-100" : "border-slate-200 bg-slate-100 text-slate-700 hover:text-slate-900"}`}
                  aria-label="Profile"
                >
                  <UserCircle2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          </header>

          <section className="fade-up mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            <Card
              title="Live Price"
              value={money(livePriceNumber, debouncedCurrency)}
              hint={selectedCoin ? `${selectedCoin.name} (${selectedCoin.symbol})` : undefined}
              loading={priceLoading}
              isDark={isDark}
              badge="LIVE"
              indicator={typeof trendPct === "number" && trendPct >= 0 ? "up" : "down"}
            />
            <Card
              title="24H Spread"
              value={
                typeof spreadAbs === "number" && spreadAbs > 0
                  ? `${moneyCompact(spreadAbs, debouncedCurrency)}${typeof spreadPct === "number" ? ` (${spreadPct.toFixed(2)}%)` : ""}`
                  : "N/A"
              }
              hint={spreadHint}
              loading={marketLoading}
              isDark={isDark}
              badge="EXCH"
              indicator={typeof spreadPct === "number" && spreadPct > 0.9 ? "down" : "up"}
            />
            <Card
              title="AI Signal"
              value={aiSignal?.signal ? `${aiSignal.signal.toUpperCase()} (${(asNumber(aiSignal.confidence) ?? 0).toFixed(1)}%)` : "--"}
              loading={!secondaryReady || aiLoading}
              isDark={isDark}
              badge="MODEL"
              indicator={aiSignal?.signal === "bullish" ? "up" : aiSignal?.signal === "bearish" ? "down" : "neutral"}
            />
            <Card
              title="Fear & Greed"
              value={typeof sentiment?.fear_greed_index === "number" ? `${sentiment.fear_greed_index}/100` : "--"}
              hint={sentimentHint}
              loading={!secondaryReady || sentimentLoading}
              isDark={isDark}
              badge="SENT"
              indicator={
                typeof sentiment?.fear_greed_index === "number"
                  ? sentiment.fear_greed_index > 55
                    ? "up"
                    : sentiment.fear_greed_index < 45
                    ? "down"
                    : "neutral"
                  : "neutral"
              }
            />
          </section>

          <section className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="xl:col-span-8">
              <div className="-mt-6">
                <NarrativePanel
                  symbol={debouncedSymbol}
                  timeframe={timeframe}
                  currency={debouncedCurrency}
                  aiSignal={aiSignal}
                  sentiment={sentiment}
                  points={displayChartData}
                  trendPct={trendPct}
                  volatilityPct={volatilityPct}
                  spreadAbs={spreadAbs}
                  spreadPct={spreadPct}
                  volume24h={asNumber(market?.volume_24h)}
                  marketCap={asNumber(market?.market_cap)}
                  updatedAt={market?.updated_at}
                  isDark={isDark}
                  loading={marketLoading || (!secondaryReady && (aiLoading || sentimentLoading))}
                />
              </div>
            </div>
            <div className="xl:col-span-4">
              <div className="-mt-6">
                <DecisionCard
                  symbol={debouncedSymbol}
                  timeframe={timeframe}
                  aiSignal={aiSignal}
                  sentiment={sentiment}
                  points={displayChartData}
                  trendPct={trendPct}
                  volatilityPct={volatilityPct}
                  spreadPct={spreadPct}
                  isDark={isDark}
                  loading={marketLoading || (!secondaryReady && (aiLoading || sentimentLoading))}
                />
              </div>
            </div>
          </section>

          <section className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="xl:col-span-8">
              <section
                className={`fade-up rounded-2xl border p-4 backdrop-blur-xl md:p-5 ${
                  isDark ? "border-slate-600/70 bg-slate-900" : "border-slate-200 bg-white"
                }`}
              >
                <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div className="flex items-center gap-2">
                    <h2 className="font-title text-lg font-semibold">Price Trend</h2>
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${isDark ? "bg-slate-800 text-slate-300" : "bg-slate-100 text-slate-700"}`}>
                      <CircleDot className={`h-3 w-3 ${isDark ? "text-emerald-300" : "text-emerald-600"}`} />
                      Live
                    </span>
                    {(marketLoading || isUsingPreviousChartDuringRefresh) && (
                      <span className={`rounded-full px-2 py-0.5 text-[11px] ${isDark ? "bg-slate-800 text-slate-300" : "bg-slate-100 text-slate-700"}`}>
                        Refreshing
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {TIMEFRAMES.map((item) => (
                      <button
                        key={item}
                        onClick={() => onTimeframeClick(item)}
                        className={`rounded-lg px-3 py-1.5 text-xs transition ${
                          timeframe === item
                            ? "btn-primary"
                            : isDark
                            ? "btn-ghost"
                            : "border border-slate-200 bg-white text-slate-700 hover:border-blue-300"
                        }`}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>

                {marketLoading && displayChartData.length === 0 ? (
                  <Skeleton className="h-[340px] w-full" />
                ) : displayChartData.length > 0 ? (
                  <CandlestickChart points={displayChartData} currency={debouncedCurrency} theme={theme} />
                ) : (
                  <div
                    className={`flex h-[340px] w-full items-center justify-center rounded-xl border ${
                      isDark ? "border-slate-700 text-slate-400" : "border-slate-200 text-slate-600"
                    }`}
                  >
                    Chart data unavailable right now.
                  </div>
                )}
              </section>

              <section className="fade-up mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                <Card title="Market Cap" value={moneyCompact(asNumber(market?.market_cap), debouncedCurrency)} loading={marketLoading} isDark={isDark} />
                <Card title="24H Volume" value={moneyCompact(asNumber(market?.volume_24h), debouncedCurrency)} loading={marketLoading} isDark={isDark} />
                <Card
                  title="24H Range"
                  value={`${moneyCompact(low24h, debouncedCurrency)} - ${moneyCompact(high24h, debouncedCurrency)}`}
                  loading={marketLoading}
                  isDark={isDark}
                />
              </section>
            </div>

            <div className="xl:col-span-4">
              <section className={`fade-up rounded-2xl border p-4 backdrop-blur-xl ${isDark ? "border-slate-600/70 bg-slate-900" : "border-slate-200 bg-white"}`}>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="font-title text-base font-semibold">Quick Insights</h3>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] ${isDark ? "bg-slate-800 text-slate-300" : "bg-slate-100 text-slate-700"}`}>
                    Snapshot
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className={`rounded-xl border p-3 ${isDark ? "border-slate-700 bg-slate-800/65" : "border-slate-200 bg-slate-50/80"}`}>
                    <p className={`text-[10px] uppercase tracking-[0.14em] ${isDark ? "text-slate-400" : "text-slate-500"}`}>Market Bias</p>
                    <p className="font-title mt-1 text-base font-semibold">{marketBias}</p>
                  </div>
                  <div className={`rounded-xl border p-3 ${isDark ? "border-slate-700 bg-slate-800/65" : "border-slate-200 bg-slate-50/80"}`}>
                    <p className={`text-[10px] uppercase tracking-[0.14em] ${isDark ? "text-slate-400" : "text-slate-500"}`}>Trend Strength</p>
                    <p className="font-title mt-1 text-base font-semibold">{trendStrength}</p>
                  </div>
                  <div className={`rounded-xl border p-3 ${isDark ? "border-slate-700 bg-slate-800/65" : "border-slate-200 bg-slate-50/80"}`}>
                    <p className={`text-[10px] uppercase tracking-[0.14em] ${isDark ? "text-slate-400" : "text-slate-500"}`}>Volatility</p>
                    <p className="font-title mt-1 text-base font-semibold">{signedPct(volatilityPct)}</p>
                  </div>
                  <div className={`rounded-xl border p-3 ${isDark ? "border-slate-700 bg-slate-800/65" : "border-slate-200 bg-slate-50/80"}`}>
                    <p className={`text-[10px] uppercase tracking-[0.14em] ${isDark ? "text-slate-400" : "text-slate-500"}`}>Spread Stability</p>
                    <p className="font-title mt-1 text-base font-semibold">{spreadStabilityLabel}</p>
                  </div>
                </div>
              </section>

              <div className="-mt-2">
                <PersonalMarketDNA
                  symbol={debouncedSymbol}
                  timeframe={timeframe}
                  currency={debouncedCurrency}
                  trendPct={trendPct}
                  spreadPct={spreadPct}
                  sentimentSignal={sentiment?.signal}
                  isDark={isDark}
                />
              </div>

              <div className="-mt-2">
                <WatchlistPanel currency={sidePanelCurrency} availableCoins={COINS} />
              </div>

              <div className="-mt-2">
                <PortfolioPanel currency={sidePanelCurrency} availableCoins={COINS} />
              </div>
            </div>
          </section>

          <section className="mt-4">
            <PortfolioChart currency={sidePanelCurrency} />
          </section>
        </div>
      </main>
    </ErrorBoundary>
  );
}
