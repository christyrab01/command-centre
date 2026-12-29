/** Past readings for the history graphs. */
import { useEffect, useMemo, useState } from "react";
import { bridge, type Past, type PastSeries } from "./bridge";
import { useUI } from "./ui";

export const EMPTY: Past = { step: 1, at: [], average: {}, peak: {} };

/** Adds newer points to what is already here and lets old ones go. The last
 *  point is still filling up, so a newer copy replaces it. */
export function merge(old: Past, next: Past, from: number): Past {
  if (!old.at.length || old.step !== next.step) return next;
  const start = old.at.findIndex((t) => t >= from);
  const cut = next.at.length ? old.at.findIndex((t) => t >= next.at[0]) : -1;
  const a = start < 0 ? old.at.length : start;
  const b = Math.max(a, cut < 0 ? old.at.length : cut);
  const join = (x: Past["average"], y: Past["average"]) =>
    Object.fromEntries(Object.keys(y).map((k) => [k, [...(x[k as PastSeries] ?? []).slice(a, b), ...y[k as PastSeries]!]])) as Past["average"];
  return { step: next.step, at: [...old.at.slice(a, b), ...next.at], average: join(old.average, next.average), peak: join(old.peak, next.peak) };
}

export function usePast(range: number, series: PastSeries[]) {
  const [past, setPast] = useState<Past | null>(null);
  const visible = useUI((s) => s.window.visible);
  const key = series.join();
  useEffect(() => setPast(null), [range, key]);
  useEffect(() => {
    if (!visible) return;
    let here = true;
    let timer = 0;
    let have = EMPTY;
    const read = async () => {
      const from = Math.floor(Date.now() / 1000) - range;
      try {
        const next = await bridge.history(range, have.at.at(-1) ?? 0, series);
        if (!here) return;
        have = merge(have, next, from);
        setPast(have);
      } catch { /* keep what is drawn and try again next time */ }
      // A step of ten seconds needs no look every second.
      if (here) timer = window.setTimeout(read, Math.min(30_000, Math.max(1000, have.step * 500)));
    };
    void read();
    return () => { here = false; clearTimeout(timer); };
  }, [range, key, visible]);
  return past;
}

export interface Summary { average: number | null; peak: number | null }

export function useSummary(past: Past | null, s: PastSeries): Summary {
  return useMemo(() => {
    const avg = (past?.average[s] ?? []).filter((v) => v !== null);
    const top = (past?.peak[s] ?? []).filter((v) => v !== null);
    if (!avg.length) return { average: null, peak: null };
    return { average: avg.reduce((a, b) => a + b, 0) / avg.length, peak: Math.max(...top) };
  }, [past, s]);
}
