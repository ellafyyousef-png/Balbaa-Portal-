import { useCallback, useEffect, useRef, useState } from "react";

export type Period = "month" | "quarter";

/** Loads a dashboard for the chosen period and keeps both periods: once one is shown, the other is fetched in the
 * background, so switching month ↔ quarter is instant. A period not fetched yet shows the loading page (data null). */
export function usePeriodData<T>(period: Period, fetcher: (p: Period) => Promise<T>, key: string) {
  const cache = useRef<Partial<Record<Period, T>>>({});
  const current = useRef(period);
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    current.current = period;
    setFailed(false);
    setData(cache.current[period] ?? null);
    fetcher(period)
      .then((d) => {
        cache.current[period] = d;
        if (current.current === period) setData(d);
        const other: Period = period === "month" ? "quarter" : "month";
        if (!cache.current[other]) fetcher(other).then((x) => { cache.current[other] = x; }).catch(() => undefined);
      })
      .catch(() => { if (current.current === period && !cache.current[period]) setFailed(true); });
  }, [period, fetcher]);
  useEffect(load, [load]);
  const percent = useLoadPercent(!data && !failed, key + "_" + period);
  return { data, failed, load, percent };
}

/** The loading bar's percent. The server can't say how far a dashboard query is, so this estimates it from how
 * long the same screen took last time (kept in this browser), stops at 95% until the answer arrives, then 100%. */
export function useLoadPercent(loading: boolean, key: string): number {
  const [pct, setPct] = useState(0);
  useEffect(() => {
    if (!loading) return;
    const storeKey = "balbaa_load_ms_" + key;
    let expected = 1500;
    try { expected = Number(localStorage.getItem(storeKey)) || expected; } catch { /* private mode */ }
    const t0 = performance.now();
    setPct(0);
    const timer = window.setInterval(() => {
      const r = (performance.now() - t0) / expected;
      setPct(Math.min(95, Math.round(100 * (1 - Math.exp(-2.3 * r)))));  // ~90% at the expected time
    }, 100);
    return () => {
      window.clearInterval(timer);
      try { localStorage.setItem(storeKey, String(Math.round(performance.now() - t0))); } catch { /* ignore */ }
    };
  }, [loading, key]);
  return pct;
}
