"use client";

import { memo, useState, useEffect, useCallback, useMemo } from "react";
import useSWR from "swr";
import { X, Plus, TrendingUp, TrendingDown } from "lucide-react";
import { fetchJsonSafe } from "@/app/lib/fetch-safe";
import { useTheme } from "@/app/theme-provider";

type Currency = string;
type PriceResponse = { symbol?: string; price?: number; currency?: string; updated_at?: string; source?: string };

type Holding = {
  id: string;
  symbol: string;
  quantity: number;
  avgBuyPrice: number;
};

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

const PortfolioItem = memo(function PortfolioItem({
  holding,
  currency,
  onRemove,
  isDark,
  onUpdateValue,
}: {
  holding: Holding;
  currency: string;
  onRemove: (id: string) => void;
  isDark: boolean;
  onUpdateValue: (id: string, currentValue: number, costBasis: number) => void;
}) {
  const { data: priceRaw, isLoading } = useSWR(
    `/api/price?symbol=${encodeURIComponent(holding.symbol)}&currency=${encodeURIComponent(currency)}`,
    swrFetcher,
    priceSwrOptions
  );

  const priceData = useMemo(() => unwrapData<PriceResponse>(priceRaw), [priceRaw]);
  const livePrice = priceData?.price;

  const costBasis = holding.quantity * holding.avgBuyPrice;
  const currentValue = typeof livePrice === "number" ? holding.quantity * livePrice : null;
  const profitLoss = currentValue !== null ? currentValue - costBasis : null;
  const profitLossPercent = profitLoss !== null && costBasis > 0 ? (profitLoss / costBasis) * 100 : null;

  useEffect(() => {
    if (currentValue !== null) {
      onUpdateValue(holding.id, currentValue, costBasis);
    }
  }, [holding.id, currentValue, costBasis, onUpdateValue]);

  return (
    <div className={`flex items-center justify-between rounded-xl border p-3 transition duration-200 ${isDark ? "border-slate-700/80 bg-slate-800/50 hover:bg-slate-800" : "border-slate-200 bg-slate-50/50 hover:bg-slate-100"}`}>
      <div className="flex items-center gap-3 w-1/3">
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${isDark ? "bg-slate-700 text-slate-300" : "bg-white shadow-sm text-slate-700"}`}>
          <span className="text-xs font-bold">{holding.symbol.slice(0,3)}</span>
        </div>
        <div>
          <p className={`font-title text-sm font-semibold ${isDark ? "text-slate-100" : "text-slate-900"}`}>{holding.symbol}</p>
          <p className={`text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}>{holding.quantity} tokens</p>
        </div>
      </div>

      <div className="flex flex-col items-end justify-center w-1/3 px-2">
         {isLoading && !priceData ? (
             <div className="skeleton-shimmer h-4 w-16 rounded bg-slate-400/25 animate-pulse mb-1" />
          ) : (
            <p className={`text-sm font-semibold ${isDark ? "text-slate-100" : "text-slate-900"}`}>
              {money(currentValue, currency)}
            </p>
          )}
          <p className={`text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}>Avg: {money(holding.avgBuyPrice, currency)}</p>
      </div>

      <div className="flex items-center justify-end gap-3 w-1/3">
        <div className="text-right">
          {isLoading && !priceData ? (
             <div className="skeleton-shimmer h-4 w-16 rounded bg-slate-400/25 animate-pulse" />
          ) : profitLoss !== null ? (
            <div className={`flex flex-col items-end ${profitLoss >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
              <p className="text-sm font-semibold flex items-center gap-1">
                {profitLoss >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                {money(Math.abs(profitLoss), currency)}
              </p>
              {profitLossPercent !== null && (
                <p className="text-xs">
                  {profitLoss >= 0 ? "+" : ""}{profitLossPercent.toFixed(2)}%
                </p>
              )}
            </div>
          ) : (
             <p className={`text-sm ${isDark ? "text-slate-400" : "text-slate-500"}`}>--</p>
          )}
        </div>
        <button onClick={() => onRemove(holding.id)} className={`shrink-0 rounded-full p-1.5 transition ${isDark ? "text-slate-400 hover:bg-slate-700 hover:text-slate-200" : "text-slate-500 hover:bg-slate-200 hover:text-slate-700"}`}>
          <X size={14} />
        </button>
      </div>
    </div>
  );
});

function PortfolioPanelComponent({ currency, availableCoins }: { currency: string, availableCoins: Array<{ symbol: string, name: string }> }) {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [selectedCoin, setSelectedCoin] = useState<string>("");
  const [quantity, setQuantity] = useState<string>("");
  const [buyPrice, setBuyPrice] = useState<string>("");
  
  // To aggregate total value from children
  const [valuesById, setValuesById] = useState<Record<string, { current: number, cost: number }>>({});

  useEffect(() => {
    const stored = localStorage.getItem("aurus-portfolio");
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setHoldings(parsed);
          return;
        }
      } catch (e) {
        // ignore
      }
    }
  }, []);

  const saveHoldings = useCallback((newList: Holding[]) => {
    setHoldings(newList);
    localStorage.setItem("aurus-portfolio", JSON.stringify(newList));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("portfolio-updated"));
    }
  }, []);

  const handleAdd = useCallback((e: React.FormEvent) => {
    e.preventDefault();
    const qty = parseFloat(quantity);
    const price = parseFloat(buyPrice);
    if (selectedCoin && !isNaN(qty) && qty > 0 && !isNaN(price) && price >= 0) {
      const newHolding: Holding = {
        id: Math.random().toString(36).substring(2, 9),
        symbol: selectedCoin,
        quantity: qty,
        avgBuyPrice: price
      };
      saveHoldings([...holdings, newHolding]);
      setSelectedCoin("");
      setQuantity("");
      setBuyPrice("");
    }
  }, [selectedCoin, quantity, buyPrice, holdings, saveHoldings]);

  const handleRemove = useCallback((id: string) => {
    saveHoldings(holdings.filter(h => h.id !== id));
    setValuesById(prev => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, [holdings, saveHoldings]);

  const handleUpdateValue = useCallback((id: string, current: number, cost: number) => {
    setValuesById(prev => {
      if (prev[id]?.current === current && prev[id]?.cost === cost) return prev;
      return { ...prev, [id]: { current, cost } };
    });
  }, []);

  const totalCost = useMemo(() => {
    let sum = 0;
    for (const h of holdings) {
      if (valuesById[h.id]) {
        sum += valuesById[h.id].cost;
      } else {
        sum += h.quantity * h.avgBuyPrice; // Fallback
      }
    }
    return sum;
  }, [holdings, valuesById]);

  const totalCurrentValue = useMemo(() => {
    let sum = 0;
    let allReady = true;
    if (holdings.length === 0) return 0;
    for (const h of holdings) {
      if (valuesById[h.id] && typeof valuesById[h.id].current === "number") {
        sum += valuesById[h.id].current;
      } else {
        allReady = false;
      }
    }
    return allReady ? sum : null;
  }, [holdings, valuesById]);

  const totalProfitLoss = totalCurrentValue !== null ? totalCurrentValue - totalCost : null;
  const totalProfitLossPercent = totalProfitLoss !== null && totalCost > 0 ? (totalProfitLoss / totalCost) * 100 : null;

  return (
    <section className={`fade-up mt-6 rounded-2xl border p-4 backdrop-blur-xl md:p-6 ${isDark ? "border-slate-600/70 bg-slate-900" : "border-slate-200 bg-white"}`}>
      <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div>
          <h2 className="font-title text-lg font-semibold">Mock Portfolio</h2>
          <p className={`text-sm mt-1 ${isDark ? "text-slate-400" : "text-slate-600"}`}>Simulate holdings and track PnL.</p>
        </div>

        {/* Summary Cards */}
        <div className="flex items-center gap-4">
           <div className={`rounded-xl border p-3 ${isDark ? "border-slate-700/50 bg-slate-800/30" : "border-slate-200 bg-slate-50"}`}>
              <p className={`text-xs uppercase tracking-wider ${isDark ? "text-slate-400" : "text-slate-500"}`}>Total Balance</p>
              {totalCurrentValue === null ? (
                 <div className="skeleton-shimmer h-6 w-24 rounded bg-slate-400/25 animate-pulse mt-1" />
              ) : (
                 <p className={`font-title mt-1 text-xl font-semibold ${isDark ? "text-slate-100" : "text-slate-900"}`}>
                    {money(totalCurrentValue, currency)}
                 </p>
              )}
           </div>
           <div className={`rounded-xl border p-3 ${isDark ? "border-slate-700/50 bg-slate-800/30" : "border-slate-200 bg-slate-50"}`}>
              <p className={`text-xs uppercase tracking-wider ${isDark ? "text-slate-400" : "text-slate-500"}`}>Total PnL</p>
              {totalProfitLoss === null ? (
                 <div className="skeleton-shimmer h-6 w-24 rounded bg-slate-400/25 animate-pulse mt-1" />
              ) : (
                 <div className={`mt-1 flex items-center gap-2 font-semibold ${totalProfitLoss >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                    <span className="font-title text-xl">
                      {totalProfitLoss >= 0 ? "+" : ""}{money(totalProfitLoss, currency)}
                    </span>
                    {totalProfitLossPercent !== null && (
                      <span className="text-xs px-1.5 py-0.5 rounded-md bg-current/10">
                        {totalProfitLoss >= 0 ? "+" : ""}{totalProfitLossPercent.toFixed(2)}%
                      </span>
                    )}
                 </div>
              )}
           </div>
        </div>
      </div>
      
      {/* Add Form */}
      <form onSubmit={handleAdd} className={`mb-6 flex flex-wrap items-end gap-3 rounded-xl border p-3 ${isDark ? "border-slate-700/50 bg-slate-800/20" : "border-slate-200 bg-slate-50/50"}`}>
        <div className="flex-1 min-w-[120px]">
          <label className={`block text-xs mb-1 ${isDark ? "text-slate-400" : "text-slate-500"}`}>Asset</label>
          <select 
            className="input-glass w-full rounded-lg px-3 py-2 text-sm"
            value={selectedCoin}
            onChange={(e) => setSelectedCoin(e.target.value)}
            required
          >
            <option value="" disabled className="text-slate-900">Select...</option>
            {availableCoins.map(coin => (
              <option key={coin.symbol} value={coin.symbol} className="text-slate-900">{coin.name} ({coin.symbol})</option>
            ))}
          </select>
        </div>
        <div className="flex-1 min-w-[120px]">
          <label className={`block text-xs mb-1 ${isDark ? "text-slate-400" : "text-slate-500"}`}>Quantity</label>
          <input 
            type="number"
            step="any"
            min="0"
            className="input-glass w-full rounded-lg px-3 py-2 text-sm"
            placeholder="0.00"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            required
          />
        </div>
        <div className="flex-1 min-w-[120px]">
          <label className={`block text-xs mb-1 ${isDark ? "text-slate-400" : "text-slate-500"}`}>Avg Buy Price</label>
          <input 
            type="number"
            step="any"
            min="0"
            className="input-glass w-full rounded-lg px-3 py-2 text-sm"
            placeholder="0.00"
            value={buyPrice}
            onChange={(e) => setBuyPrice(e.target.value)}
            required
          />
        </div>
        <button 
          type="submit"
          disabled={!selectedCoin || !quantity || !buyPrice}
          className="btn-primary flex h-[38px] items-center justify-center rounded-lg px-4 disabled:opacity-50"
        >
          <Plus size={16} className="mr-1" /> Add
        </button>
      </form>

      {/* Holdings List */}
      {holdings.length === 0 ? (
        <div className={`flex items-center justify-center rounded-xl border p-6 text-sm ${isDark ? "border-slate-700/50 text-slate-500" : "border-slate-200 text-slate-400"}`}>
          No holdings in your mock portfolio. Add an asset above.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-2">
          {holdings.map(holding => (
            <PortfolioItem 
              key={holding.id} 
              holding={holding} 
              currency={currency} 
              onRemove={handleRemove} 
              isDark={isDark}
              onUpdateValue={handleUpdateValue}
            />
          ))}
        </div>
      )}
    </section>
  );
}

const PortfolioPanel = memo(PortfolioPanelComponent);
export default PortfolioPanel;
