"use client";

import { useEffect, useRef } from "react";

export function useRenderDiagnostics(label: string): void {
  const renderCountRef = useRef(0);
  const lastTsRef = useRef<number>(performance.now());

  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    renderCountRef.current += 1;
    const now = performance.now();
    const delta = now - lastTsRef.current;
    lastTsRef.current = now;
    if (renderCountRef.current <= 3 || delta > 120) {
      performance.mark(`aurus:${label}:render:${renderCountRef.current}`);
      // eslint-disable-next-line no-console
      console.debug(`[AurusDiagnostics] ${label} render #${renderCountRef.current} (+${delta.toFixed(1)}ms)`);
    }
  });
}

export function markInteraction(label: string): void {
  if (process.env.NODE_ENV !== "development") return;
  performance.mark(`aurus:${label}:interaction`);
}
