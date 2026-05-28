"use client";

import { memo, useState, useEffect, useCallback, useMemo } from "react";
import useSWR from "swr";
import { X, Plus } from "lucide-react";
import { fetchJsonSafe } from "@/app/lib/fetch-safe";
import { useTheme } from "@/app/theme-provider";

type Currency = string;
type PriceResponse = { symbol?: string; price?: number; currency?: string; updated_at?: string; source?: string };

const priceSwrOptions = {
  refreshInterval: 20000,
  revalidateOnFocus: false,
  dedupingInterval: 10000,
  keepPreviousData: true,
};
const swrFetcher = (url: string) => fetchJsonSafe<unknown>(url);

function unwrapData<T>(input: unknown): T | null {
  if (!input || typeof input !== "object") return null;
  const root = input as Record<string, unknown>;
  if (root.data && typeof root.data === "object") return root.data as T;
  return input as T;
}

function money(value: number | null | undefined, currency: Currency): string {
  if (typeof value !== "number" || Number.isNaN(value)) return "N/A";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: value < 1 ? 6 : 2,
  }).format(value);
}

const WatchlistItem = memo(function WatchlistItem({
  symbol,
  currency,
  onRemove,
  isDark,
}: {
  symbol: string;
  currency: string;
  onRemove: (symbol: string) => void;
  isDark: boolean;
}) {
  const { data: priceRaw, isLoading } = useSWR(
    `/api/price?symbol=${encodeURIComponent(symbol)}&currency=${encodeURIComponent(currency)}`,
    swrFetcher,
    priceSwrOptions
  );

  const priceData = useMemo(() => unwrapData<PriceResponse>(priceRaw), [priceRaw]);

  return (
    <div className={`flex items-center justify-between rounded-xl border p-3 transition duration-200 ${isDark ? "border-slate-700/80 bg-slate-800/50 hover:bg-slate-800" : "border-slate-200 bg-slate-50/50 hover:bg-slate-100"}`}>
      <div className="flex items-center gap-3">
        <div className={`flex h-10 w-10 items-center justify-center rounded-full ${isDark ? "bg-slate-700 text-slate-300" : "bg-white shadow-sm text-slate-700"}`}>
          <span className="text-xs font-bold">{symbol.slice(0,3)}</span>
        </div>
        <div>
          <p className={`font-title text-sm font-semibold ${isDark ? "text-slate-100" : "text-slate-900"}`}>{symbol}</p>
          <p className={`text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}>Live Price</p>
        </div>
      </div>
      <div className="flex items-center gap-4">
        <div className="text-right">
          {isLoading && !priceData ? (
             <div className="skeleton-shimmer h-5 w-20 rounded bg-slate-400/25 animate-pulse" />
          ) : (
            <p className={`font-title font-semibold ${isDark ? "text-slate-100" : "text-slate-900"}`}>
              {money(priceData?.price, currency)}
            </p>
          )}
        </div>
        <button onClick={() => onRemove(symbol)} className={`rounded-full p-1.5 transition ${isDark ? "text-slate-400 hover:bg-slate-700 hover:text-slate-200" : "text-slate-500 hover:bg-slate-200 hover:text-slate-700"}`}>
          <X size={14} />
        </button>
      </div>
    </div>
  );
});

function WatchlistPanelComponent({ currency, availableCoins }: { currency: string, availableCoins: Array<{ symbol: string, name: string }> }) {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [selectedCoin, setSelectedCoin] = useState<string>("");

  useEffect(() => {
    const stored = localStorage.getItem("aurus-watchlist");
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setWatchlist(parsed);
          return;
        }
      } catch (e) {
        // ignore
      }
    }
    setWatchlist(["BTC", "ETH"]);
  }, []);

  const saveWatchlist = useCallback((newList: string[]) => {
    setWatchlist(newList);
    localStorage.setItem("aurus-watchlist", JSON.stringify(newList));
  }, []);

  const handleAdd = useCallback(() => {
    if (selectedCoin && !watchlist.includes(selectedCoin)) {
      saveWatchlist([...watchlist, selectedCoin]);
      setSelectedCoin("");
    }
  }, [selectedCoin, watchlist, saveWatchlist]);

  const handleRemove = useCallback((symbol: string) => {
    saveWatchlist(watchlist.filter(c => c !== symbol));
  }, [watchlist, saveWatchlist]);

  const addableCoins = useMemo(() => availableCoins.filter((c) => !watchlist.includes(c.symbol)), [availableCoins, watchlist]);

  return (
    <section className={`fade-up mt-6 rounded-2xl border p-4 backdrop-blur-xl md:p-6 ${isDark ? "border-slate-600/70 bg-slate-900" : "border-slate-200 bg-white"}`}>
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="font-title text-lg font-semibold">My Watchlist</h2>
          <p className={`text-sm mt-1 ${isDark ? "text-slate-400" : "text-slate-600"}`}>Track real-time prices for your favorite assets.</p>
        </div>
        <div className="flex items-center gap-2">
          <select 
            className="input-glass rounded-xl px-3 py-2 text-sm"
            value={selectedCoin}
            onChange={(e) => setSelectedCoin(e.target.value)}
          >
            <option value="" disabled className="text-slate-900">Select a coin...</option>
            {addableCoins.map(coin => (
              <option key={coin.symbol} value={coin.symbol} className="text-slate-900">{coin.name} ({coin.symbol})</option>
            ))}
          </select>
          <button 
            onClick={handleAdd}
            disabled={!selectedCoin}
            className="btn-primary flex items-center justify-center rounded-xl p-2 disabled:opacity-50"
          >
            <Plus size={18} />
          </button>
        </div>
      </div>
      
      {watchlist.length === 0 ? (
        <div className={`flex items-center justify-center rounded-xl border p-6 text-sm ${isDark ? "border-slate-700/50 text-slate-500" : "border-slate-200 text-slate-400"}`}>
          Your watchlist is empty. Add a coin to get started.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {watchlist.map(symbol => (
            <WatchlistItem 
              key={symbol} 
              symbol={symbol} 
              currency={currency} 
              onRemove={handleRemove} 
              isDark={isDark} 
            />
          ))}
        </div>
      )}
    </section>
  );
}

const WatchlistPanel = memo(WatchlistPanelComponent);
export default WatchlistPanel;
