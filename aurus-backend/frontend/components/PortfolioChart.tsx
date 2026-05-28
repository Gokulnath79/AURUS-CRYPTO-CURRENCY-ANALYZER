"use client";

import { memo, useState, useEffect, useMemo, useCallback } from "react";
import useSWR from "swr";
import { fetchJsonSafe } from "@/app/lib/fetch-safe";
import { useTheme } from "@/app/theme-provider";
import dynamic from "next/dynamic";

const LightweightChart = dynamic(() => import("./CandlestickChart"), { 
  ssr: false, 
  loading: () => <div className="skeleton-shimmer h-[340px] w-full rounded-xl bg-slate-400/25 animate-pulse" /> 
});

type Holding = { id: string; symbol: string; quantity: number; avgBuyPrice: number };
type PricePoint = { timestamp: number; time: number; price: number };

const TIMEFRAMES = ["24H", "7D", "30D", "90D", "1Y"] as const;
type Timeframe = typeof TIMEFRAMES[number];
const swrFetcher = (url: string) => fetchJsonSafe<unknown>(url);

function PortfolioChartComponent({ currency }: { currency: string }) {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const [timeframe, setTimeframe] = useState<Timeframe>("24H");
  const [holdings, setHoldings] = useState<Holding[]>([]);

  const loadHoldings = useCallback(() => {
    const stored = localStorage.getItem("aurus-portfolio");
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setHoldings(parsed);
        }
      } catch (e) {
        // ignore
      }
    }
  }, []);

  useEffect(() => {
    loadHoldings();
    const handleStorage = () => loadHoldings();
    window.addEventListener("portfolio-updated", handleStorage);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("portfolio-updated", handleStorage);
      window.removeEventListener("storage", handleStorage);
    };
  }, [loadHoldings]);

  const symbols = useMemo(() => Array.from(new Set(holdings.map((h) => h.symbol))).sort(), [holdings]);
  const marketUrls = useMemo(
    () =>
      symbols.map(
        (sym) =>
          `/api/market?symbol=${encodeURIComponent(sym)}&timeframe=${encodeURIComponent(timeframe)}&currency=${encodeURIComponent(currency)}`
      ),
    [symbols, timeframe, currency]
  );
  const swrKey = marketUrls.length > 0 ? marketUrls.join("|") : null;

  const { data: marketsRaw, isLoading } = useSWR(
    swrKey,
    async () => {
      const promises = marketUrls.map((url) => swrFetcher(url));
      const results = await Promise.all(promises);
      const map: Record<string, PricePoint[]> = {};
      symbols.forEach((sym, i) => {
        const res = results[i] as any;
        const data = res?.data || res;
        if (data && Array.isArray(data.prices)) {
          map[sym] = data.prices;
        }
      });
      return map;
    },
    { refreshInterval: 90000, revalidateOnFocus: false, dedupingInterval: 20000, keepPreviousData: true }
  );

  const aggregatedPoints = useMemo(() => {
    if (!marketsRaw || holdings.length === 0) return [];
    
    const timeMap = new Map<number, number>();
    
    for (const holding of holdings) {
      const prices = marketsRaw[holding.symbol];
      if (!prices || !Array.isArray(prices)) continue;
      
      for (const pt of prices) {
        if (typeof pt.time !== "number" || typeof pt.price !== "number") continue;
        const value = holding.quantity * pt.price;
        const existing = timeMap.get(pt.time) || 0;
        timeMap.set(pt.time, existing + value);
      }
    }
    
    const sortedTimes = Array.from(timeMap.keys()).sort((a, b) => a - b);
    return sortedTimes.map(time => ({
      time,
      timestamp: time * 1000,
      price: timeMap.get(time) as number
    }));
  }, [marketsRaw, holdings]);

  if (holdings.length === 0) return null;

  return (
    <section className={`fade-up mt-6 rounded-2xl border p-4 backdrop-blur-xl md:p-6 ${isDark ? "border-slate-600/70 bg-slate-900" : "border-slate-200 bg-white"}`}>
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2">
          <h2 className="font-title text-lg font-semibold">Portfolio Performance</h2>
          {isLoading && aggregatedPoints.length > 0 && (
            <span className={`rounded-full px-2 py-0.5 text-xs ${isDark ? "bg-slate-800 text-slate-300" : "bg-slate-100 text-slate-700"}`}>
              Refreshing...
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {TIMEFRAMES.map((item) => (
            <button
              key={item}
              onClick={() => setTimeframe(item)}
              className={`rounded-xl px-3 py-1.5 text-sm transition ${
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

      {isLoading && aggregatedPoints.length === 0 ? (
        <div className="skeleton-shimmer h-[340px] w-full rounded-xl bg-slate-400/25 animate-pulse" />
      ) : aggregatedPoints.length > 0 ? (
        <LightweightChart points={aggregatedPoints} currency={currency} theme={theme} />
      ) : (
        <div className={`flex h-[340px] w-full items-center justify-center rounded-xl border ${isDark ? "border-slate-700 text-slate-400" : "border-slate-200 text-slate-600"}`}>
          Insufficient data to render portfolio chart.
        </div>
      )}
    </section>
  );
}

const PortfolioChart = memo(PortfolioChartComponent);
export default PortfolioChart;
