"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Bot, TrendingUp, TrendingDown, Siren, BarChart3, Globe, Users, FileText, Zap } from "lucide-react";
import { CartesianGrid, Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import dynamic from "next/dynamic";

// Dynamic import of ThreeBackground to avoid SSR issues
const ThreeBackground = dynamic(() => import("@/components/ThreeBackground"), {
  ssr: false,
  loading: () => null,
});

type PriceResponse = { symbol: string; price: number; updated_at: string; detail?: string };
type SpreadResponse = { symbol: string; spread: number; updated_at: string; detail?: string };
type SentimentResponse = {
  signal: "bullish" | "bearish" | "neutral";
  fear_greed_index: number;
  counts: { bullish: number; bearish: number; neutral: number };
  processed_messages: number;
  detail?: string;
};
type AiSignalResponse = { signal: "bullish" | "bearish" | "neutral"; confidence: number; detail?: string };
type HistoryPoint = { t: string; price: number; time: string };
type TabType = "overview" | "markets" | "news" | "holders" | "about";
type TimeframeType = "24H" | "7D" | "1M" | "1Y" | "ALL";

const COIN_NAMES: Record<string, { name: string; symbol: string }> = {
  BTCUSD: { name: "Bitcoin", symbol: "BTC" },
  ETHUSD: { name: "Ethereum", symbol: "ETH" },
  SOLUSD: { name: "Solana", symbol: "SOL" },
  XRPUSD: { name: "Ripple", symbol: "XRP" },
  BNBUSD: { name: "Binance Coin", symbol: "BNB" },
  ADAUSD: { name: "Cardano", symbol: "ADA" },
  DOGEUSD: { name: "Dogecoin", symbol: "DOGE" },
  TRXUSD: { name: "TRON", symbol: "TRX" },
  SHIBUSD: { name: "Shiba Inu", symbol: "SHIB" },
  USDTUSD: { name: "Tether", symbol: "USDT" },
  USDCUSD: { name: "USD Coin", symbol: "USDC" },
  BDXUSD: { name: "Beldex", symbol: "BDX" },
};

// Mock market data per coin
const MOCK_MARKET_DATA: Record<string, { marketCap: number; volume24h: number; fdv: number; circulatingSupply: number; totalSupply: number }> = {
  BTCUSD: { marketCap: 1800000000000, volume24h: 45000000000, fdv: 1800000000000, circulatingSupply: 21000000, totalSupply: 21000000 },
  ETHUSD: { marketCap: 250000000000, volume24h: 18000000000, fdv: 250000000000, circulatingSupply: 120000000, totalSupply: 120000000 },
  SOLUSD: { marketCap: 85000000000, volume24h: 4500000000, fdv: 85000000000, circulatingSupply: 580000000, totalSupply: 600000000 },
  USDTUSD: { marketCap: 115000000000, volume24h: 85000000000, fdv: 115000000000, circulatingSupply: 115000000000, totalSupply: 115000000000 },
  XRPUSD: { marketCap: 180000000000, volume24h: 3500000000, fdv: 180000000000, circulatingSupply: 53000000000, totalSupply: 99000000000 },
  BNBUSD: { marketCap: 95000000000, volume24h: 1800000000, fdv: 95000000000, circulatingSupply: 600000000, totalSupply: 1000000000 },
  ADAUSD: { marketCap: 28000000000, volume24h: 800000000, fdv: 28000000000, circulatingSupply: 33000000000, totalSupply: 45000000000 },
  USDCUSD: { marketCap: 42000000000, volume24h: 9000000000, fdv: 42000000000, circulatingSupply: 42000000000, totalSupply: 42000000000 },
  DOGEUSD: { marketCap: 40000000000, volume24h: 1200000000, fdv: 40000000000, circulatingSupply: 140000000000, totalSupply: 140000000000 },
  TRXUSD: { marketCap: 15000000000, volume24h: 650000000, fdv: 15000000000, circulatingSupply: 88000000000, totalSupply: 101000000000 },
  SHIBUSD: { marketCap: 18000000000, volume24h: 500000000, fdv: 18000000000, circulatingSupply: 589000000000000, totalSupply: 589000000000000 },
  BDXUSD: { marketCap: 8000000, volume24h: 50000, fdv: 8000000, circulatingSupply: 50000000, totalSupply: 100000000 },
};

function AdvancedPriceChart({ data, isLoading, priceChange }: { data: HistoryPoint[]; isLoading: boolean; priceChange: number }) {
  const isPositive = priceChange >= 0;
  
  // Ensure we have valid data with fallback
  const chartData = useMemo(() => {
    if (!data || data.length === 0) {
      // Return fallback data if empty
      const now = new Date();
      return [
        { time: "00:00", price: 72000, t: new Date(now.getTime() - 12 * 60000).toISOString() },
        { time: "00:15", price: 72100, t: new Date(now.getTime() - 9 * 60000).toISOString() },
        { time: "00:30", price: 72050, t: new Date(now.getTime() - 6 * 60000).toISOString() },
        { time: "00:45", price: 72150, t: new Date(now.getTime() - 3 * 60000).toISOString() },
        { time: "01:00", price: 72075, t: now.toISOString() },
      ];
    }
    return data;
  }, [data]);

  if (isLoading && chartData.length === 0) {
    return <div className="h-96 bg-gradient-to-b from-slate-50 to-slate-100 rounded-lg animate-pulse" />;
  }

  return (
    <ResponsiveContainer width="100%" height={400}>
      <AreaChart
        data={chartData || []}
        margin={{ top: 10, right: 30, left: 0, bottom: 10 }}
      >
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
        <XAxis
          dataKey="time"
          tick={{ fontSize: 12, fill: "#64748b" }}
          tickLine={{ stroke: "#e2e8f0" }}
          height={30}
        />
        <YAxis
          domain={["auto", "auto"]}
          tick={{ fontSize: 12, fill: "#64748b" }}
          tickLine={{ stroke: "#e2e8f0" }}
          width={60}
        />
        <Tooltip
          contentStyle={{
            backgroundColor: "#1e293b",
            border: "1px solid #475569",
            borderRadius: "8px",
            padding: "8px 12px",
          }}
          labelStyle={{ color: "#f1f5f9" }}
          formatter={(value: number) => [
            `$${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`,
            "Price",
          ]}
          labelFormatter={(label: string) => `${label}`}
        />
        <Area
          type="monotone"
          dataKey="price"
          stroke={isPositive ? "#10b981" : "#ef4444"}
          strokeWidth={2.5}
          fill={isPositive ? "#10b98120" : "#ef444420"}
          fillOpacity={0.3}
          isAnimationActive={true}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function Skeleton({ className }: { className?: string }) {
  return <div className={`animate-pulse bg-slate-300 rounded ${className}`} />;
}

function formatNumber(num: number | undefined): string {
  if (!num) return "—";
  if (num >= 1e12) return `$${(num / 1e12).toFixed(2)}T`;
  if (num >= 1e9) return `$${(num / 1e9).toFixed(2)}B`;
  if (num >= 1e6) return `$${(num / 1e6).toFixed(2)}M`;
  if (num >= 1e3) return `$${(num / 1e3).toFixed(2)}K`;
  return `$${num.toFixed(2)}`;
}

function formatSupply(num: number | undefined): string {
  if (!num) return "—";
  if (num >= 1e12) return `${(num / 1e12).toFixed(2)}T`;
  if (num >= 1e9) return `${(num / 1e9).toFixed(2)}B`;
  if (num >= 1e6) return `${(num / 1e6).toFixed(2)}M`;
  if (num >= 1e3) return `${(num / 1e3).toFixed(2)}K`;
  return num.toFixed(0);
}

// Left Panel - Coin Info
function LeftPanel({ symbol, price, sentiment, timeframe24hChange }: { symbol: string; price: PriceResponse | null; sentiment: SentimentResponse | null; timeframe24hChange: number }) {
  const marketData = MOCK_MARKET_DATA[symbol] || MOCK_MARKET_DATA.BTCUSD;
  const coinInfo = COIN_NAMES[symbol] || { name: "Unknown", symbol: "???" };
  const isPositive = timeframe24hChange >= 0;

  return (
    <div className="space-y-4">
      {/* Coin Header */}
      <div className="bg-gradient-to-br from-slate-50 to-slate-100 rounded-xl p-6 border border-slate-200">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h2 className="text-3xl font-bold text-slate-900">{coinInfo.name}</h2>
            <p className="text-lg text-slate-600 mt-1">{coinInfo.symbol}</p>
          </div>
          <div className={`px-3 py-1 rounded-full text-sm font-semibold ${isPositive ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}`}>
            {isPositive ? <TrendingUp className="inline h-4 w-4 mr-1" /> : <TrendingDown className="inline h-4 w-4 mr-1" />}
            {isPositive ? "+" : ""}{timeframe24hChange.toFixed(2)}%
          </div>
        </div>

        <div className="text-4xl font-bold text-slate-900 mb-2">
          {price ? `$${price.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "—"}
        </div>

        <div className="text-sm text-slate-600">Updated: {price ? new Date(price.updated_at).toLocaleTimeString() : "—"}</div>
      </div>

      {/* Market Data Cards */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Market Data</h3>

        <div className="bg-white rounded-lg p-4 border border-slate-200 hover:border-slate-300 transition">
          <p className="text-xs text-slate-600 mb-1">Market Cap</p>
          <p className="text-xl font-semibold text-slate-900">{formatNumber(marketData.marketCap)}</p>
        </div>

        <div className="bg-white rounded-lg p-4 border border-slate-200 hover:border-slate-300 transition">
          <p className="text-xs text-slate-600 mb-1">24h Volume</p>
          <p className="text-xl font-semibold text-slate-900">{formatNumber(marketData.volume24h)}</p>
        </div>

        <div className="bg-white rounded-lg p-4 border border-slate-200 hover:border-slate-300 transition">
          <p className="text-xs text-slate-600 mb-1">Fully Diluted Valuation</p>
          <p className="text-xl font-semibold text-slate-900">{formatNumber(marketData.fdv)}</p>
        </div>

        <div className="bg-white rounded-lg p-4 border border-slate-200 hover:border-slate-300 transition">
          <p className="text-xs text-slate-600 mb-1">Circulating Supply</p>
          <p className="text-xl font-semibold text-slate-900">{formatSupply(marketData.circulatingSupply)}</p>
          <p className="text-xs text-slate-500 mt-1">{coinInfo.symbol}</p>
        </div>

        <div className="bg-white rounded-lg p-4 border border-slate-200 hover:border-slate-300 transition">
          <p className="text-xs text-slate-600 mb-1">Total Supply</p>
          <p className="text-xl font-semibold text-slate-900">{formatSupply(marketData.totalSupply)}</p>
          <p className="text-xs text-slate-500 mt-1">{coinInfo.symbol}</p>
        </div>
      </div>
    </div>
  );
}

// Right Panel - Sentiment & Signals
function RightPanel({ sentiment, aiSignal, spread }: { sentiment: SentimentResponse | null; aiSignal: AiSignalResponse | null; spread: SpreadResponse | null }) {
  const badgeClass = (signal: string | undefined) => {
    switch (signal) {
      case "bullish": return "bg-emerald-100 text-emerald-700 border-emerald-200";
      case "bearish": return "bg-rose-100 text-rose-700 border-rose-200";
      default: return "bg-slate-100 text-slate-700 border-slate-200";
    }
  };

  return (
    <div className="space-y-4">
      {/* AI Signal */}
      <div className="bg-gradient-to-br from-slate-50 to-slate-100 rounded-xl p-6 border border-slate-200">
        <div className="flex items-center gap-2 mb-3">
          <Zap className="h-5 w-5 text-slate-700" />
          <h3 className="font-semibold text-slate-900">AI Signal</h3>
        </div>
        <div className="mb-3">
          <div className={`inline-flex items-center gap-2 px-4 py-2 rounded-full border ${badgeClass(aiSignal?.signal)}`}>
            <Bot className="h-4 w-4" />
            <span className="font-semibold text-sm">{aiSignal?.signal?.toUpperCase() || "NEUTRAL"}</span>
          </div>
        </div>
        <div className="text-sm text-slate-600">
          Confidence: <span className="font-semibold text-slate-900">{aiSignal?.confidence.toFixed(1)}%</span>
        </div>
      </div>

      {/* Sentiment */}
      <div className="bg-white rounded-xl p-6 border border-slate-200">
        <div className="flex items-center gap-2 mb-4">
          <Siren className="h-5 w-5 text-slate-700" />
          <h3 className="font-semibold text-slate-900">Sentiment Overview</h3>
        </div>

        <div className="space-y-3">
          <div>
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm text-slate-600">Fear & Greed Index</span>
              <span className="text-lg font-bold text-slate-900">{sentiment?.fear_greed_index ?? "—"}</span>
            </div>
            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-400 via-orange-400 to-emerald-400 transition-all duration-300"
                style={{ width: `${Math.max(0, Math.min(100, sentiment?.fear_greed_index ?? 0))}%` }}
              />
            </div>
          </div>

          {sentiment && (
            <>
              <div className="grid grid-cols-3 gap-2 mt-4 pt-4 border-t">
                <div>
                  <p className="text-xs text-slate-600">Bullish</p>
                  <p className="text-lg font-semibold text-emerald-600">{sentiment.counts.bullish}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-600">Neutral</p>
                  <p className="text-lg font-semibold text-slate-600">{sentiment.counts.neutral}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-600">Bearish</p>
                  <p className="text-lg font-semibold text-rose-600">{sentiment.counts.bearish}</p>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Spread */}
      <div className="bg-white rounded-xl p-6 border border-slate-200">
        <div className="flex items-center gap-2 mb-3">
          <BarChart3 className="h-5 w-5 text-slate-700" />
          <h3 className="font-semibold text-slate-900">Spread</h3>
        </div>
        <div className="text-3xl font-bold text-slate-900">{spread?.spread.toFixed(2) ?? "—"}</div>
        <p className="text-xs text-slate-600 mt-2">Basis Points (BPS)</p>
      </div>
    </div>
  );
}

// Tab Navigation
function TabNav({ activeTab, setActiveTab }: { activeTab: TabType; setActiveTab: (tab: TabType) => void }) {
  const tabs: { id: TabType; label: string; icon: typeof Globe }[] = [
    { id: "overview", label: "Overview", icon: Globe },
    { id: "markets", label: "Markets", icon: BarChart3 },
    { id: "news", label: "News", icon: FileText },
    { id: "holders", label: "Holders", icon: Users },
    { id: "about", label: "About", icon: Globe },
  ];

  return (
    <div className="flex gap-1 border-b border-slate-200 mb-6">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 font-medium text-sm transition border-b-2 ${
              isActive
                ? "border-blue-500 text-blue-600"
                : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            <Icon className="h-4 w-4" />
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

// Timeframe Selector
function TimeframeSelector({ activeTimeframe, setActiveTimeframe }: { activeTimeframe: TimeframeType; setActiveTimeframe: (tf: TimeframeType) => void }) {
  const timeframes: TimeframeType[] = ["24H", "7D", "1M", "1Y", "ALL"];

  return (
    <div className="flex gap-2">
      {timeframes.map((tf) => (
        <button
          key={tf}
          onClick={() => setActiveTimeframe(tf)}
          className={`px-3 py-1.5 rounded-lg font-medium text-sm transition ${
            activeTimeframe === tf
              ? "bg-blue-500 text-white"
              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
          }`}
        >
          {tf}
        </button>
      ))}
    </div>
  );
}

const COINS = Object.keys(COIN_NAMES);

export default function DashboardPage() {
  const [mounted, setMounted] = useState(false);
  const [symbol, setSymbol] = useState("BTCUSD");
  const [activeTab, setActiveTab] = useState<TabType>("overview");
  const [activeTimeframe, setActiveTimeframe] = useState<TimeframeType>("24H");
  const [price, setPrice] = useState<PriceResponse | null>(null);
  const [spread, setSpread] = useState<SpreadResponse | null>(null);
  const [sentiment, setSentiment] = useState<SentimentResponse | null>(null);
  const [aiSignal, setAiSignal] = useState<AiSignalResponse | null>(null);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Fetch data on mount and symbol change
  useEffect(() => {
    if (!mounted) return;

    let active = true;

    const fetchWithTimeout = (url: string, timeout: number = 5000) => {
      return Promise.race([
        fetch(url),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("Request timeout")), timeout)
        ),
      ]);
    };

    const loadData = async () => {
      setIsFetching(true);
      try {
        const results = await Promise.allSettled([
          fetchWithTimeout(`/api/price?symbol=${encodeURIComponent(symbol)}`),
          fetchWithTimeout(`/api/spread?symbol=${encodeURIComponent(symbol)}`),
          fetchWithTimeout(`/api/sentiment?symbol=${encodeURIComponent(symbol)}`),
          fetchWithTimeout(`/api/ai-signal?symbol=${encodeURIComponent(symbol)}`),
        ]);

        if (!active) return;

        if (results[0].status === "fulfilled") {
          try {
            const priceJson = (await results[0].value.json()) as PriceResponse;
            if (priceJson.price !== undefined) {
              setPrice(priceJson);
              const timeStr = new Date(priceJson.updated_at).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              });
              setHistory((prev) =>
                [
                  ...prev,
                  {
                    t: priceJson.updated_at || new Date().toISOString(),
                    price: priceJson.price,
                    time: timeStr,
                  },
                ].slice(-180)
              );
            }
          } catch (e) {
            console.warn("Failed to parse price response:", e);
          }
        }

        if (results[1].status === "fulfilled") {
          try {
            const spreadJson = (await results[1].value.json()) as SpreadResponse;
            if (spreadJson.spread !== undefined) setSpread(spreadJson);
          } catch (e) {
            console.warn("Failed to parse spread response:", e);
          }
        }

        if (results[2].status === "fulfilled") {
          try {
            const sentimentJson = (await results[2].value.json()) as SentimentResponse;
            if (sentimentJson.fear_greed_index !== undefined) setSentiment(sentimentJson);
          } catch (e) {
            console.warn("Failed to parse sentiment response:", e);
          }
        }

        if (results[3].status === "fulfilled") {
          try {
            const aiJson = (await results[3].value.json()) as AiSignalResponse;
            if (aiJson.signal !== undefined) setAiSignal(aiJson);
          } catch (e) {
            console.warn("Failed to parse AI signal response:", e);
          }
        }
      } catch (e) {
        if (!active) return;
        console.warn("Data fetch error:", e);
      } finally {
        if (active) {
          setIsFetching(false);
          setIsInitialLoading(false);
        }
      }
    };

    loadData();
    const interval = setInterval(() => loadData(), 4000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [mounted, symbol]);

  // Calculate 24h change (mock for now - would be real in production)
  const timeframe24hChange = useMemo(() => {
    if (history.length < 2) return 0;
    const first = history[0];
    const last = history[history.length - 1];
    if (first && last && last.price && first.price) {
      return ((last.price - first.price) / first.price) * 100;
    }
    return 0;
  }, [history]);

  if (!mounted) {
    return <main className="p-8 text-sm text-slate-600">Initializing...</main>;
  }

  return (
    <main className="min-h-screen" style={{ position: "relative", zIndex: 10 }}>
      {/* 3D Background */}
      <ThreeBackground coin={symbol} />
      
      {/* Top Navigation Bar */}
      <nav className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 md:px-8 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <h1 className="text-2xl font-bold text-slate-900">Aurus Analytics</h1>
              <div className="hidden md:block">
                <select
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium cursor-pointer hover:border-slate-400 transition"
                  value={symbol}
                  onChange={(e) => {
                    setSymbol(e.target.value);
                    setHistory([]);
                    setPrice(null);
                    setSpread(null);
                    setActiveTab("overview");
                  }}
                  disabled={isInitialLoading}
                >
                  {COINS.map((coin) => (
                    <option key={coin} value={coin}>
                      {COIN_NAMES[coin].name} ({COIN_NAMES[coin].symbol})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="text-sm text-slate-600">
              {isFetching && <span className="inline-block animate-spin mr-2">⟳</span>} Real-time data
            </div>
          </div>

          {/* Mobile coin selector */}
          <div className="md:hidden mt-3">
            <select
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium cursor-pointer"
              value={symbol}
              onChange={(e) => {
                setSymbol(e.target.value);
                setHistory([]);
                setPrice(null);
                setSpread(null);
              }}
              disabled={isInitialLoading}
            >
              {COINS.map((coin) => (
                <option key={coin} value={coin}>
                  {COIN_NAMES[coin].name} ({COIN_NAMES[coin].symbol})
                </option>
              ))}
            </select>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-8">
        {/* Layout: 3 Column Grid - Fixed Layout */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6" style={{ gridAutoRows: "min-content" }}>
          {/* Left Panel - Coin Info (3 columns on desktop) */}
          <div className="md:col-span-3 lg:col-span-3">
            {isInitialLoading ? (
              <div className="space-y-4">
                <Skeleton className="h-40" />
                <Skeleton className="h-20" />
                <Skeleton className="h-20" />
              </div>
            ) : (
              <LeftPanel symbol={symbol} price={price} sentiment={sentiment} timeframe24hChange={timeframe24hChange} />
            )}
          </div>

          {/* Center - Charts Section (6 columns on desktop) */}
          <div className="md:col-span-6 lg:col-span-6 space-y-6">
            {/* Price Chart */}
            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm w-full">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
                <h2 className="text-lg font-bold text-slate-900">Price Chart</h2>
                <TimeframeSelector activeTimeframe={activeTimeframe} setActiveTimeframe={setActiveTimeframe} />
              </div>

              <div className="w-full" style={{ minHeight: "400px" }}>
                {isInitialLoading && history.length === 0 ? (
                  <Skeleton className="h-96" />
                ) : (
                  <AdvancedPriceChart data={history} isLoading={isInitialLoading} priceChange={timeframe24hChange} />
                )}
              </div>
            </div>

            {/* Tab Navigation */}
            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm w-full">
              <TabNav activeTab={activeTab} setActiveTab={setActiveTab} />

              {/* Tab Content */}
              <div className="mt-6">
                {activeTab === "overview" && (
                  <div className="space-y-4">
                    <p className="text-slate-600 text-sm">Overview content for {COIN_NAMES[symbol].name}</p>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="bg-slate-50 rounded-lg p-4">
                        <p className="text-xs text-slate-600 mb-2">24h High</p>
                        <p className="text-lg font-semibold text-slate-900">${((price?.price || 50000) * 1.05).toLocaleString(undefined, { maximumFractionDigits: 2 })}</p>
                      </div>
                      <div className="bg-slate-50 rounded-lg p-4">
                        <p className="text-xs text-slate-600 mb-2">24h Low</p>
                        <p className="text-lg font-semibold text-slate-900">${((price?.price || 50000) * 0.95).toLocaleString(undefined, { maximumFractionDigits: 2 })}</p>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === "markets" && (
                  <p className="text-slate-600">Markets data coming soon...</p>
                )}

                {activeTab === "news" && (
                  <p className="text-slate-600">Latest news coming soon...</p>
                )}

                {activeTab === "holders" && (
                  <p className="text-slate-600">Holder information coming soon...</p>
                )}

                {activeTab === "about" && (
                  <div className="space-y-4">
                    <p className="text-slate-600">
                      {COIN_NAMES[symbol].name} ({COIN_NAMES[symbol].symbol}) is a cryptocurrency that tracks real-time price movements across multiple exchanges.
                    </p>
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                      <p className="text-sm text-blue-900">
                        This is a real-time analytics platform providing market data, sentiment analysis, and AI-powered trading signals.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Panel - Signals (3 columns on desktop, full width on mobile) */}
          <div className="md:col-span-3 lg:col-span-3">
            {isInitialLoading ? (
              <div className="space-y-4">
                <Skeleton className="h-32" />
                <Skeleton className="h-32" />
                <Skeleton className="h-32" />
              </div>
            ) : (
              <RightPanel sentiment={sentiment} aiSignal={aiSignal} spread={spread} />
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
