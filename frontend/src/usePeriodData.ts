import { useCallback, useEffect, useRef, useState } from "react";
import { getToken } from "./api";

export type Period = "month" | "quarter";

// Dashboard answers shared by every screen in this tab (sales dashboard, Reports, beauty), kept until the data
// changes: a refresh or an upload calls dropShared(), and signing out clears them.
const shared = new Map<string, Promise<unknown>>();
const ready = new Map<string, unknown>();

/** The cached answer for key+period, or one fetch shared by everyone who asks while it runs. */
// Keyed by the signed-in token too, so another account or "view as" never sees these numbers.
const slot = (key: string, period: Period) => (getToken() ?? "") + "|" + key + ":" + period;
export function sharedFetch<T>(key: string, period: Period, fetcher: (p: Period) => Promise<T>): Promise<T> {
  const k = slot(key, period);
  let p = shared.get(k) as Promise<T> | undefined;
  if (!p) {
    p = fetcher(period).then((d) => { if (shared.get(k) === p) ready.set(k, d); return d; });
    p.catch(() => { if (shared.get(k) === p) shared.delete(k); });
    shared.set(k, p);
  }
  return p;
}
export const sharedReady = <T,>(key: string, period: Period) => (ready.get(slot(key, period)) as T | undefined) ?? null;
/** Fetch both periods in the background (after sign-in, after a refresh). */
export function prefetchPeriods<T>(key: string, fetcher: (p: Period) => Promise<T>) {
  sharedFetch(key, "month", fetcher).catch(() => undefined);
  sharedFetch(key, "quarter", fetcher).catch(() => undefined);
}
/** The data changed: the next ask fetches again; what's on screen stays until then. */
export function dropShared(key?: string) {
  for (const k of [...shared.keys()]) if (!key || k.includes("|" + key + ":")) shared.delete(k);
}
export function clearShared() { shared.clear(); ready.clear(); }

/** Loads a dashboard for the chosen period. Both periods come from the shared cache and are fetched once, so
 * switching month ↔ quarter, or coming back to the screen, needs no new request. Not fetched yet → data null. */
export function usePeriodData<T>(period: Period, fetcher: (p: Period) => Promise<T>, key: string) {
  const current = useRef(period);
  const [data, setData] = useState<T | null>(() => sharedReady<T>(key, period));
  const [failed, setFailed] = useState(false);

  const fetchNow = useCallback((force: boolean) => {
    current.current = period;
    setFailed(false);
    if (force) dropShared(key);
    const have = sharedReady<T>(key, period);
    if (have) setData(have); else setData(null);
    sharedFetch(key, period, fetcher)
      .then((d) => {
        if (current.current === period) setData(d);
        prefetchPeriods(key, fetcher);
      })
      .catch(() => { if (current.current === period && !sharedReady(key, period)) setFailed(true); });
  }, [period, fetcher, key]);
  useEffect(() => fetchNow(false), [fetchNow]);
  const load = useCallback(() => fetchNow(true), [fetchNow]);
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
