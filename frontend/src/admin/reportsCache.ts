import { Overview, ReportFileRow, reportFiles, salesOverview } from "../api";
import { sharedFetch, sharedReady } from "../usePeriodData";

// The Reports screen's data, fetched in the background once the admin panel has loaded,
// so the screen opens without waiting. Fetched again after every data refresh.
export type ReportsData = { month: Overview; quarter: Overview };
export type FilesData = { week: number; week_at: string[]; files: ReportFileRow[] };

// Month and quarter come from the same shared copy the sales dashboard uses: one request each, not two.
let filesDone: FilesData | null = null;
const both = () => Promise.all([sharedFetch("sales", "month", salesOverview), sharedFetch("sales", "quarter", salesOverview)])
  .then(([month, quarter]) => ({ month, quarter }));

export function prefetchReports(): Promise<ReportsData> {
  reportFiles().then((f) => { filesDone = f; }, () => undefined);
  return both();
}

/** Ready data if the background fetch finished; null while it runs or if it never started. */
export const reportsReady = (): ReportsData | null => {
  const month = sharedReady<Overview>("sales", "month"), quarter = sharedReady<Overview>("sales", "quarter");
  return month && quarter ? { month, quarter } : null;
};
export const filesReady = () => filesDone;
export const rememberFiles = (f: FilesData) => { filesDone = f; };

/** The running or finished fetch, or a new one. */
export const reportsData = both;
