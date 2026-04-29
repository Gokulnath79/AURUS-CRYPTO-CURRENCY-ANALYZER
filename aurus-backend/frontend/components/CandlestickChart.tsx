"use client";

import { useEffect, useRef, useState } from "react";
import {
  ColorType,
  CrosshairMode,
  LineSeries,
  createChart,
  type IChartApi,
  type LineData,
} from "lightweight-charts";

type PricePoint = {
  timestamp: number;
  time: number;
  price: number;
};

export default function CandlestickChart({
  points,
  currency,
  theme,
}: {
  points: PricePoint[];
  currency: string;
  theme: "dark" | "light";
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<any>(null);
  const currencyRef = useRef(currency);
  const fittedForRangeRef = useRef<{ first: number; count: number } | null>(null);
  const [tooltip, setTooltip] = useState<{ x: number; y: number; text: string } | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      width: containerRef.current.clientWidth,
      height: 340,
      layout: {
        background: { type: ColorType.Solid, color: theme === "dark" ? "#0a1327" : "#f8fbff" },
        textColor: theme === "dark" ? "#a7b9de" : "#335082",
      },
      grid: {
        vertLines: { color: theme === "dark" ? "#182743" : "#dbe7ff" },
        horzLines: { color: theme === "dark" ? "#1a2a48" : "#dbe7ff" },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: {
        borderColor: theme === "dark" ? "#2c426a" : "#b9caea",
        scaleMargins: { top: 0.08, bottom: 0.18 },
      },
      timeScale: {
        borderColor: theme === "dark" ? "#2c426a" : "#b9caea",
        timeVisible: true,
        rightOffset: 6,
      },
    });

    const series = chart.addSeries(LineSeries, {
      color: theme === "dark" ? "#48e6de" : "#2970ff",
      lineWidth: 3,
      priceLineVisible: true,
      lastValueVisible: true,
    });

    chartRef.current = chart;
    seriesRef.current = series;

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.point) {
        setTooltip(null);
        return;
      }

      const item = param.seriesData.get(series) as { value?: number } | undefined;
      const value = item?.value;
      if (typeof value !== "number") {
        setTooltip(null);
        return;
      }

      const date = new Date(Number(param.time) * 1000);
      setTooltip({
        x: param.point.x + 10,
        y: Math.max(10, param.point.y - 10),
        text: `${date.toLocaleString()} | ${new Intl.NumberFormat(undefined, {
          style: "currency",
          currency: currencyRef.current,
          maximumFractionDigits: value < 1 ? 6 : 2,
        }).format(value)}`,
      });
    });

    const observer = new ResizeObserver(() => {
      if (!containerRef.current || !chartRef.current) return;
      chartRef.current.applyOptions({ width: containerRef.current.clientWidth });
    });
    observer.observe(containerRef.current);

    return () => {
      observer.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  useEffect(() => {
    currencyRef.current = currency;
  }, [currency]);

  useEffect(() => {
    if (!chartRef.current) return;
    chartRef.current.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: theme === "dark" ? "#0a1327" : "#f8fbff" },
        textColor: theme === "dark" ? "#a7b9de" : "#335082",
      },
      grid: {
        vertLines: { color: theme === "dark" ? "#182743" : "#dbe7ff" },
        horzLines: { color: theme === "dark" ? "#1a2a48" : "#dbe7ff" },
      },
      rightPriceScale: {
        borderColor: theme === "dark" ? "#2c426a" : "#b9caea",
        scaleMargins: { top: 0.08, bottom: 0.18 },
      },
      timeScale: {
        borderColor: theme === "dark" ? "#2c426a" : "#b9caea",
        timeVisible: true,
        rightOffset: 6,
      },
    });
    if (seriesRef.current) {
      seriesRef.current.applyOptions({ color: theme === "dark" ? "#48e6de" : "#2970ff" });
    }
  }, [theme]);

  useEffect(() => {
    if (!seriesRef.current) return;
    if (!points || points.length === 0) return;

    let ordered = true;
    for (let i = 1; i < points.length; i += 1) {
      if (points[i - 1].time > points[i].time) {
        ordered = false;
        break;
      }
    }

    const normalized: LineData[] = (ordered ? points : [...points].sort((a, b) => a.time - b.time))
      .map((c) => ({
        time: c.time as LineData["time"],
        value: c.price,
      }));

    if (normalized.length === 0) return;
    seriesRef.current.setData(normalized);

    const firstPoint = normalized[0];
    const firstTime = typeof firstPoint.time === "number" ? firstPoint.time : Number(firstPoint.time);
    const prior = fittedForRangeRef.current;
    if (!prior || prior.first !== firstTime || prior.count !== normalized.length) {
      chartRef.current?.timeScale().fitContent();
      fittedForRangeRef.current = { first: firstTime, count: normalized.length };
    }
  }, [points]);

  return (
    <div
      className={`relative h-[340px] w-full overflow-hidden rounded-xl border pb-2 pr-2 ${
        theme === "dark"
          ? "border-slate-700/80 bg-slate-950/70"
          : "border-slate-200 bg-white"
      }`}
    >
      <div ref={containerRef} className="h-[340px] w-full" />
      {tooltip ? (
        <div
          className={`pointer-events-none absolute z-20 rounded-lg border px-2 py-1 text-xs shadow-lg ${
            theme === "dark"
              ? "border-slate-600 bg-slate-900/92 text-slate-100"
              : "border-slate-200 bg-white/96 text-slate-700"
          }`}
          style={{ left: tooltip.x, top: tooltip.y }}
        >
          {tooltip.text}
        </div>
      ) : null}
    </div>
  );
}
