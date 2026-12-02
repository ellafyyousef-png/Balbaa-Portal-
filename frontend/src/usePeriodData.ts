import { useCallback, useEffect, useRef, useState } from "react";

export type Period = "month" | "quarter";

/** Loads a dashboard for the chosen period and keeps both periods: once one is shown, the other is fetched in the
 * background, so switching month ↔ quarter is instant. A period not fetched yet shows the loading page (data null). */
export function usePeriodData<T>(period: Period, fetcher: (p: Period) => Promise<T>) {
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
  return { data, failed, load };
}
