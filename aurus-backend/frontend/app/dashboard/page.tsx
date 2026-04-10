"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Bot, LineChart as LineChartIcon, Siren, TrendingUp } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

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
type HistoryPoint = { t: string; price: number };
type AlertHistoryItem = {
  id: string;
  rule_name: string;
  symbol: string;
  rule_type: string;
  metric_value: number;
  threshold: number;
  severity: string;
  triggered_at: string;
};

function LivePriceChart({ data }: { data: HistoryPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={data || []}>
        <CartesianGrid strokeDasharray="3 3" stroke="#d9e3ec" />
        <XAxis
          dataKey="t"
          tickFormatter={(value: string) => new Date(value).toLocaleTimeString([], { minute: "2-digit", second: "2-digit" })}
          tick={{ fontSize: 11 }}
        />
        <YAxis domain={["auto", "auto"]} tick={{ fontSize: 11 }} />
        <Tooltip
          labelFormatter={(label: string) => new Date(label).toLocaleTimeString()}
          formatter={(value: number) => [`$${value.toFixed(4)}`, "Price"]}
        />
        <Line type="monotone" dataKey="price" stroke="#f26b38" dot={false} strokeWidth={2.5} />
      </LineChart>
    </ResponsiveContainer>
  );
}

const badge: Record<string, string> = {
  bullish: "bg-emerald-100 text-emerald-800",
  bearish: "bg-rose-100 text-rose-800",
  neutral: "bg-slate-200 text-slate-700",
};

export default function DashboardPage() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [token, setToken] = useState<string>("");

  const [symbols, setSymbols] = useState<string[]>([
    "BTCUSD",
    "ETHUSD",
    "USDTUSD",
    "SOLUSD",
    "XRPUSD",
    "BNBUSD",
    "USDCUSD",
    "ADAUSD",
    "DOGEUSD",
    "TRXUSD",
    "SHIBUSD",
    "BDXUSD",
  ]);
  const [symbol, setSymbol] = useState("BTCUSD");
  const [price, setPrice] = useState<PriceResponse | null>(null);
  const [spread, setSpread] = useState<SpreadResponse | null>(null);
  const [sentiment, setSentiment] = useState<SentimentResponse | null>(null);
  const [aiSignal, setAiSignal] = useState<AiSignalResponse | null>(null);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [alerts, setAlerts] = useState<AlertHistoryItem[]>([]);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [loading, setLoading] = useState(true);

  const [alertName, setAlertName] = useState("Price breakout");
  const [alertType, setAlertType] = useState<"price_above" | "price_below" | "spread_above" | "spread_below">(
    "price_above"
  );
  const [alertThreshold, setAlertThreshold] = useState("100000");
  const [alertSeverity, setAlertSeverity] = useState<"low" | "medium" | "high" | "critical">("high");

  useEffect(() => {
    setMounted(true);
    const t = localStorage.getItem("aurus_token");
    if (!t) {
      router.replace("/login");
      return;
    }
    setToken(t);
    setLoading(false);
  }, [router]);

  useEffect(() => {
    if (!token) return;
    const loadSymbols = async () => {
      try {
        const response = await fetch("/api/symbols");
        const payload = (await response.json()) as { symbols?: string[] };
        if (Array.isArray(payload.symbols) && payload.symbols.length > 0) {
          setSymbols(payload.symbols);
          if (!payload.symbols.includes(symbol)) {
            setSymbol(payload.symbols[0]);
          }
        }
      } catch {
        return;
      }
    };
    void loadSymbols();
  }, [token, symbol]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    const headers = { Authorization: `Bearer ${token}` };

    const load = async () => {
      try {
        const [priceRes, spreadRes, sentimentRes, aiRes, alertsRes] = await Promise.all([
          fetch(`/api/price?symbol=${encodeURIComponent(symbol)}`, { headers }),
          fetch(`/api/spread?symbol=${encodeURIComponent(symbol)}`, { headers }),
          fetch(`/api/sentiment?symbol=${encodeURIComponent(symbol)}`),
          fetch(`/api/ai-signal?symbol=${encodeURIComponent(symbol)}`),
          fetch("/api/alerts", { headers }),
        ]);

        const priceJson = (await priceRes.json()) as PriceResponse;
        const spreadJson = (await spreadRes.json()) as SpreadResponse;
        const sentimentJson = (await sentimentRes.json()) as SentimentResponse;
        const aiJson = (await aiRes.json()) as AiSignalResponse;
        const alertsJson = (await alertsRes.json()) as { items?: AlertHistoryItem[] };

        if (!active) return;
        if (!priceRes.ok) throw new Error(priceJson.detail ?? "Price unavailable");
        if (!spreadRes.ok) throw new Error(spreadJson.detail ?? "Spread unavailable");

        setPrice(priceJson);
        setSpread(spreadJson);
        setSentiment(sentimentRes.ok ? sentimentJson : null);
        setAiSignal(aiRes.ok ? aiJson : null);
        setAlerts((alertsJson.items ?? []).filter((item) => item.symbol === symbol));
        setHistory((prev) => [...prev, { t: priceJson.updated_at, price: priceJson.price }].slice(-180));
        setError("");
      } catch (e) {
        if (!active) return;
        setError(e instanceof Error ? e.message : "Failed to load dashboard data");
      }
    };

    void load();
    const interval = setInterval(() => void load(), 4000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [token, symbol]);

  async function createAlert() {
    const threshold = Number(alertThreshold);
    if (!Number.isFinite(threshold) || threshold <= 0) {
      setToast("Threshold must be a positive number.");
      return;
    }
    const response = await fetch("/api/alerts", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: alertName,
        symbol,
        rule_type: alertType,
        threshold,
        severity: alertSeverity,
        cooldown_seconds: 60,
        enabled: true,
      }),
    });

    if (response.ok) {
      setToast(`Alert created for ${symbol}.`);
      setTimeout(() => setToast(""), 2200);
    } else {
      const payload = (await response.json()) as { detail?: string };
      setToast(payload.detail ?? "Failed to create alert.");
    }
  }

  const priceDelta = useMemo(() => {
    if (history.length < 2) return 0;
    return history[history.length - 1].price - history[history.length - 2].price;
  }, [history]);

  if (loading || !mounted) {
    return <main className="p-8 text-sm text-slate-600">Loading dashboard...</main>;
  }

  return (
    <main className="mx-auto w-full max-w-7xl px-4 pb-10 pt-6 md:px-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight [font-family:var(--font-title)] md:text-4xl">Aurus Dashboard</h1>
          <p className="mt-1 text-sm text-slate-600">Authenticated multi-coin intelligence workspace.</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            value={symbol}
            onChange={(e) => {
              setSymbol(e.target.value);
              setHistory([]);
            }}
          >
            {symbols.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            onClick={() => {
              localStorage.removeItem("aurus_token");
              router.replace("/login");
            }}
          >
            Logout
          </button>
        </div>
      </div>

      {toast ? <div className="panel mb-3 border-emerald-200 bg-emerald-50/80 p-3 text-sm text-emerald-700">{toast}</div> : null}
      {error ? (
        <div className="panel mb-3 flex items-center gap-2 border-rose-200 bg-rose-50/80 p-3 text-sm text-rose-700">
          <AlertTriangle className="h-4 w-4" />
          {error}
        </div>
      ) : null}

      <section className="grid gap-4 md:grid-cols-4">
        <div className="panel p-4">
          <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wider text-slate-500">
            <TrendingUp className="h-4 w-4" />
            Live Price ({symbol})
          </div>
          <div className="text-2xl font-semibold [font-family:var(--font-title)]">
            {price ? `$${price.price.toLocaleString(undefined, { maximumFractionDigits: 5 })}` : "--"}
          </div>
          <div className={`mt-1 text-xs ${priceDelta >= 0 ? "value-up" : "value-down"}`}>
            {priceDelta >= 0 ? "+" : ""}
            {priceDelta.toFixed(5)}
          </div>
        </div>

        <div className="panel p-4">
          <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wider text-slate-500">
            <LineChartIcon className="h-4 w-4" />
            Spread
          </div>
          <div className="text-2xl font-semibold [font-family:var(--font-title)]">{spread ? spread.spread.toFixed(5) : "--"}</div>
        </div>

        <div className="panel p-4">
          <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wider text-slate-500">
            <Bot className="h-4 w-4" />
            AI Signal
          </div>
          <div className={`inline-flex rounded-full px-3 py-1 text-sm font-medium ${badge[aiSignal?.signal ?? "neutral"]}`}>
            {aiSignal?.signal ?? "waiting"}
          </div>
          <div className="mt-1 text-xs text-slate-600">{aiSignal ? `${aiSignal.confidence.toFixed(1)}%` : "No model output yet"}</div>
        </div>

        <div className="panel p-4">
          <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wider text-slate-500">
            <Siren className="h-4 w-4" />
            Sentiment
          </div>
          <div className="text-2xl font-semibold [font-family:var(--font-title)]">{sentiment?.fear_greed_index ?? "--"}</div>
          <div className="mt-2 h-2 w-full rounded-full bg-slate-200">
            <div
              className="h-2 rounded-full bg-gradient-to-r from-amber-400 via-orange-400 to-emerald-500"
              style={{ width: `${Math.max(0, Math.min(100, sentiment?.fear_greed_index ?? 0))}%` }}
            />
          </div>
        </div>
      </section>

      <section className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="panel p-4 lg:col-span-2">
          <h2 className="mb-2 text-sm uppercase tracking-wider text-slate-500">Live Price Stream</h2>
          <LivePriceChart data={history || []} />
        </div>

        <div className="panel p-4">
          <h2 className="mb-2 text-sm uppercase tracking-wider text-slate-500">Create Alert</h2>
          <div className="space-y-2">
            <input
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              value={alertName}
              onChange={(e) => setAlertName(e.target.value)}
            />
            <select className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm" value={alertType} onChange={(e) => setAlertType(e.target.value as typeof alertType)}>
              <option value="price_above">Price Above</option>
              <option value="price_below">Price Below</option>
              <option value="spread_above">Spread Above</option>
              <option value="spread_below">Spread Below</option>
            </select>
            <input
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              type="number"
              value={alertThreshold}
              onChange={(e) => setAlertThreshold(e.target.value)}
            />
            <select className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm" value={alertSeverity} onChange={(e) => setAlertSeverity(e.target.value as typeof alertSeverity)}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
            <button type="button" onClick={() => void createAlert()} className="w-full rounded-xl bg-ink px-3 py-2 text-sm font-medium text-white">
              Create Alert
            </button>
          </div>
        </div>
      </section>

      <section className="panel mt-4 p-4">
        <h2 className="mb-2 text-sm uppercase tracking-wider text-slate-500">Alert History ({symbol})</h2>
        <div className="max-h-72 space-y-2 overflow-y-auto">
          {alerts.length === 0 ? (
            <p className="text-sm text-slate-500">No triggered alerts yet.</p>
          ) : (
            alerts.map((alert) => (
              <div key={alert.id} className="rounded-xl border border-slate-200 bg-white/80 p-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{alert.rule_name}</span>
                  <span className="text-xs text-slate-500">{new Date(alert.triggered_at).toLocaleString()}</span>
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  {alert.rule_type} | value {alert.metric_value} | threshold {alert.threshold} | severity {alert.severity}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </main>
  );
}
