import { Overview, ReportFileRow, reportFiles, salesOverview } from "../api";

// The Reports screen's data, fetched in the background once the admin panel has loaded,
// so the screen opens without waiting. Fetched again after every data refresh.
export type ReportsData = { month: Overview; quarter: Overview };
export type FilesData = { week: number; week_at: string[]; files: ReportFileRow[] };

let main: Promise<ReportsData> | null = null;
let mainDone: ReportsData | null = null;
let filesDone: FilesData | null = null;

export function prefetchReports(): Promise<ReportsData> {
  main = Promise.all([salesOverview("month"), salesOverview("quarter")]).then(([month, quarter]) => (mainDone = { month, quarter }));
  main.catch(() => { main = null; });
  reportFiles().then((f) => { filesDone = f; }, () => undefined);
  return main;
}

/** Ready data if the background fetch finished; null while it runs or if it never started. */
export const reportsReady = () => mainDone;
export const filesReady = () => filesDone;
export const rememberFiles = (f: FilesData) => { filesDone = f; };

/** The running or finished fetch, or a new one. */
export const reportsData = () => (mainDone ? Promise.resolve(mainDone) : main ?? prefetchReports());
