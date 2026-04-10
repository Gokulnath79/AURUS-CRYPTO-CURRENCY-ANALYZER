"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Bot, LineChart as LineChartIcon, Siren, TrendingUp } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type PriceResponse = {
  symbol: string;
  price: number;
  updated_at: string;
};

type SpreadResponse = {
  spread: number;
  updated_at: string;
};

type SentimentResponse = {
  signal: "bullish" | "bearish" | "neutral";
  fear_greed_index: number;
  counts: { bullish: number; bearish: number; neutral: number };
  processed_messages: number;
};

type AiSignalResponse = {
  signal: "bullish" | "bearish" | "neutral";
  confidence: number;
  probabilities: Record<string, number>;
};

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
          formatter={(value: number) => [`$${value.toFixed(2)}`, "Price"]}
        />
        <Line type="monotone" dataKey="price" stroke="#f26b38" dot={false} strokeWidth={2.5} />
      </LineChart>
    </ResponsiveContainer>
  );
}

const signalBadge: Record<string, string> = {
  bullish: "bg-emerald-100 text-emerald-800",
  bearish: "bg-rose-100 text-rose-800",
  neutral: "bg-slate-200 text-slate-700"
};

function buildOhlcv(history: HistoryPoint[], spread: number): Array<Record<string, number>> {
  if (history.length < 64) return [];
  const rows = history.slice(-80);
  const result: Array<Record<string, number>> = [];
  let prevClose = rows[0].price;

  for (let i = 0; i < rows.length; i += 1) {
    const close = rows[i].price;
    const open = prevClose;
    const high = Math.max(open, close) + spread * 0.5;
    const low = Math.min(open, close) - spread * 0.5;
    const volume = Math.max(100.0, Math.abs(close - open) * 1800.0 + spread * 1200.0);
    result.push({
      open,
      high,
      low,
      close,
      volume
    });
    prevClose = close;
  }
  return result;
}

export default function DashboardPage() {
  const [price, setPrice] = useState<PriceResponse | null>(null);
  const [spread, setSpread] = useState<SpreadResponse | null>(null);
  const [sentiment, setSentiment] = useState<SentimentResponse | null>(null);
  const [aiSignal, setAiSignal] = useState<AiSignalResponse | null>(null);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [alerts, setAlerts] = useState<AlertHistoryItem[]>([]);
  const [error, setError] = useState<string>("");
  const [creatingAlert, setCreatingAlert] = useState(false);
  const [mounted, setMounted] = useState(false);

  const [alertName, setAlertName] = useState("BTC spread surge");
  const [alertType, setAlertType] = useState<"price_above" | "price_below" | "spread_above" | "spread_below">(
    "spread_above"
  );
  const [alertThreshold, setAlertThreshold] = useState("100");
  const [alertSeverity, setAlertSeverity] = useState<"low" | "medium" | "high" | "critical">("high");

  useEffect(() => {
    let mounted = true;
    const loadMarket = async () => {
      try {
        const [priceRes, spreadRes] = await Promise.all([fetch("/api/price"), fetch("/api/spread")]);
        const priceJson = (await priceRes.json()) as PriceResponse;
        const spreadJson = (await spreadRes.json()) as SpreadResponse;
        if (!mounted) return;
        if (!priceRes.ok) throw new Error((priceJson as { detail?: string }).detail || "price fetch failed");
        if (!spreadRes.ok) throw new Error((spreadJson as { detail?: string }).detail || "spread fetch failed");

        setPrice(priceJson);
        setSpread(spreadJson);
        setHistory((prev) => {
          const next = [...prev, { t: priceJson.updated_at, price: priceJson.price }];
          return next.slice(-150);
        });
        setError("");
      } catch (err) {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : "Failed to load market data");
      }
    };

    void loadMarket();
    const timer = setInterval(() => void loadMarket(), 3000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    const loadSentiment = async () => {
      try {
        const response = await fetch("/api/sentiment");
        const body = (await response.json()) as SentimentResponse | { detail?: string };
        if (!response.ok) throw new Error(body.detail || "sentiment unavailable");
        if (mounted) setSentiment(body as SentimentResponse);
      } catch {
        if (mounted) setSentiment(null);
      }
    };
    void loadSentiment();
    const timer = setInterval(() => void loadSentiment(), 10000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    const loadAlerts = async () => {
      try {
        const response = await fetch("/api/alerts");
        const body = (await response.json()) as { items?: AlertHistoryItem[] };
        if (mounted) setAlerts(Array.isArray(body.items) ? body.items : []);
      } catch {
        if (mounted) setAlerts([]);
      }
    };
    void loadAlerts();
    const timer = setInterval(() => void loadAlerts(), 6000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    setMounted(true);
  }, []);

  const ohlcv = useMemo(() => buildOhlcv(history, spread?.spread ?? 1), [history, spread?.spread]);

  useEffect(() => {
    let mounted = true;
    const loadAiSignal = async () => {
      if (ohlcv.length < 64) return;
      try {
        const response = await fetch("/api/ai-signal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ohlcv })
        });
        const body = (await response.json()) as AiSignalResponse | { detail?: string };
        if (!response.ok) throw new Error(body.detail || "ai signal unavailable");
        if (mounted) setAiSignal(body as AiSignalResponse);
      } catch {
        if (mounted) setAiSignal(null);
      }
    };
    void loadAiSignal();
    const timer = setInterval(() => void loadAiSignal(), 15000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [ohlcv]);

  const priceDelta = useMemo(() => {
    if (history.length < 2) return 0;
    return history[history.length - 1].price - history[history.length - 2].price;
  }, [history]);

  async function createAlert() {
    const threshold = Number(alertThreshold);
    if (!Number.isFinite(threshold) || threshold <= 0) return;
    setCreatingAlert(true);
    try {
      await fetch("/api/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: alertName,
          symbol: "BTCUSD",
          rule_type: alertType,
          threshold,
          severity: alertSeverity,
          cooldown_seconds: 60,
          enabled: true
        })
      });
    } finally {
      setCreatingAlert(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-7xl px-4 pb-10 pt-6 md:px-8">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight [font-family:var(--font-title)] md:text-4xl">
            Aurus BTC Intelligence
          </h1>
          <p className="mt-2 text-sm text-slate-600 [font-family:var(--font-body)]">
            Live market telemetry, transformer signal, sentiment, and alert execution.
          </p>
        </div>
        <div className="rounded-full border border-slate-300 bg-white/70 px-3 py-1 text-xs uppercase tracking-widest text-slate-600">
          Real-time dashboard
        </div>
      </div>

      {error ? (
        <div className="panel mb-4 flex items-center gap-2 border-rose-200 bg-rose-50/80 p-3 text-sm text-rose-700">
          <AlertTriangle className="h-4 w-4" />
          {error}
        </div>
      ) : null}

      <section className="grid gap-4 md:grid-cols-4">
        <div className="panel p-4">
          <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wider text-slate-500">
            <TrendingUp className="h-4 w-4" />
            Live BTC Price
          </div>
          <div className="text-2xl font-semibold [font-family:var(--font-title)]">
            {price ? `$${price.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "--"}
          </div>
          <div className={`mt-1 text-xs ${priceDelta >= 0 ? "value-up" : "value-down"}`}>
            {priceDelta >= 0 ? "+" : ""}
            {priceDelta.toFixed(2)} from last tick
          </div>
        </div>

        <div className="panel p-4">
          <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wider text-slate-500">
            <LineChartIcon className="h-4 w-4" />
            Cross-exchange Spread
          </div>
          <div className="text-2xl font-semibold [font-family:var(--font-title)]">
            {spread ? spread.spread.toFixed(2) : "--"}
          </div>
          <div className="mt-1 text-xs text-slate-500">USD difference across exchanges</div>
        </div>

        <div className="panel p-4">
          <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wider text-slate-500">
            <Bot className="h-4 w-4" />
            AI Signal
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-3 py-1 text-sm font-medium ${signalBadge[aiSignal?.signal ?? "neutral"]}`}
            >
              {aiSignal?.signal ?? "waiting"}
            </span>
            <span className="text-sm text-slate-600">
              {aiSignal ? `${aiSignal.confidence.toFixed(1)}%` : "collecting candles"}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500">Transformer classifier on recent OHLCV windows</div>
        </div>

        <div className="panel p-4">
          <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wider text-slate-500">
            <Siren className="h-4 w-4" />
            Fear & Greed
          </div>
          <div className="text-2xl font-semibold [font-family:var(--font-title)]">
            {sentiment ? sentiment.fear_greed_index : "--"}
          </div>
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
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm uppercase tracking-wider text-slate-500">Live Price Stream</h2>
            <span className="text-xs text-slate-500">
              points: {history.length} | last: {price?.updated_at ? new Date(price.updated_at).toLocaleTimeString() : "--"}
            </span>
          </div>
          <div className="h-72 w-full">
            {mounted && <LivePriceChart data={history || []} />}
          </div>
        </div>

        <div className="panel p-4">
          <h2 className="mb-3 text-sm uppercase tracking-wider text-slate-500">Sentiment Snapshot</h2>
          {sentiment ? (
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span>Signal</span>
                <span className={`rounded-full px-2 py-0.5 text-xs ${signalBadge[sentiment.signal]}`}>
                  {sentiment.signal}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Bullish</span>
                <span>{sentiment.counts.bullish}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Bearish</span>
                <span>{sentiment.counts.bearish}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Neutral</span>
                <span>{sentiment.counts.neutral}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Processed</span>
                <span>{sentiment.processed_messages}</span>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Awaiting sentiment pipeline output.</p>
          )}
        </div>
      </section>

      <section className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="panel p-4">
          <h2 className="mb-3 text-sm uppercase tracking-wider text-slate-500">Create Alert Rule</h2>
          <div className="space-y-2">
            <input
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-tide"
              value={alertName}
              onChange={(event) => setAlertName(event.target.value)}
              placeholder="Rule name"
            />
            <select
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-tide"
              value={alertType}
              onChange={(event) => setAlertType(event.target.value as typeof alertType)}
            >
              <option value="price_above">Price Above</option>
              <option value="price_below">Price Below</option>
              <option value="spread_above">Spread Above</option>
              <option value="spread_below">Spread Below</option>
            </select>
            <input
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-tide"
              value={alertThreshold}
              onChange={(event) => setAlertThreshold(event.target.value)}
              placeholder="Threshold"
              type="number"
              min="0"
              step="0.1"
            />
            <select
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-tide"
              value={alertSeverity}
              onChange={(event) => setAlertSeverity(event.target.value as typeof alertSeverity)}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
            <button
              type="button"
              onClick={() => void createAlert()}
              disabled={creatingAlert}
              className="w-full rounded-xl bg-ink px-3 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              {creatingAlert ? "Submitting..." : "Create Alert"}
            </button>
          </div>
        </div>

        <div className="panel p-4 lg:col-span-2">
          <h2 className="mb-3 text-sm uppercase tracking-wider text-slate-500">Alert History</h2>
          <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
            {alerts.length === 0 ? (
              <p className="text-sm text-slate-500">No triggered alerts yet.</p>
            ) : (
              alerts.map((alert) => (
                <div key={alert.id} className="rounded-xl border border-slate-200 bg-white/80 p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{alert.rule_name}</span>
                    <span className="text-xs text-slate-500">{new Date(alert.triggered_at).toLocaleString()}</span>
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-1 text-xs text-slate-600 md:grid-cols-4">
                    <span>Rule: {alert.rule_type}</span>
                    <span>Value: {alert.metric_value?.toFixed?.(2) ?? alert.metric_value}</span>
                    <span>Threshold: {alert.threshold?.toFixed?.(2) ?? alert.threshold}</span>
                    <span className="capitalize">Severity: {alert.severity}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
