// The only place that talks to the backend (see docs/api.md).
const BASE = import.meta.env.VITE_API_BASE ?? "/api";
const TOKEN_KEY = "balbaa_token";

export type Me = {
  id: number;
  employee_code: string;
  name: string;
  role: string;
  sector_id: number | null;
  area_id: number | null;
  branch_id: number | null;
  allowed_branch_ids: number[];
};

export class ApiError extends Error {
  constructor(public status: number, public detail?: string) {
    super(`HTTP ${status}`);
  }
}

// An admin's read-only "view as" token (see /admin/accounts/{code}/view-as) wins while it is set.
const VIEW_KEY = "balbaa_view", VIEW_NAME = "balbaa_view_name";

export function getToken(): string | null {
  return sessionStorage.getItem(VIEW_KEY) ?? localStorage.getItem(TOKEN_KEY) ?? sessionStorage.getItem(TOKEN_KEY);
}

export function viewingAs(): string | null {
  return sessionStorage.getItem(VIEW_KEY) ? sessionStorage.getItem(VIEW_NAME) ?? "" : null;
}

export function startViewAs(token: string, name: string) {
  sessionStorage.setItem(VIEW_KEY, token);
  sessionStorage.setItem(VIEW_NAME, name);
}

export function stopViewAs() {
  sessionStorage.removeItem(VIEW_KEY);
  sessionStorage.removeItem(VIEW_NAME);
}

export function saveToken(token: string, remember: boolean) {
  clearToken();
  (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let res: Response;
  try {
    res = await fetch(BASE + path, { ...init, headers });
  } catch {
    throw new ApiError(0); // backend not reachable
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(res.status, typeof body?.detail === "string" ? body.detail : undefined);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export function login(employee_code: string, password: string) {
  return request<{ access_token: string; token_type: string }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ employee_code, password }),
  });
}

export function me() {
  return request<Me>("/auth/me");
}

export type RowError = { row: number; reason: string };

export type BranchesResult = { dry_run?: boolean; created: number; updated: number; rows_bad: number; errors: RowError[]; no_sales?: string[] };

type SalesCounts = {
  rows_ok: number; rows_bad: number; errors: RowError[];
  unknown_branches: { name: string; rows: number }[];
  date_from: string | null; date_to: string | null; days_replaced: number;
  days_already_loaded: number; branches: number; sellers: number; net_sales: string;
};

export type SalesResult =
  | { status: "skipped_duplicate"; import_id: number; dry_run?: boolean }
  | ({ status: "imported"; import_id: number } & SalesCounts)
  | ({ status: "preview"; import_id: null } & SalesCounts);

// dry_run=true reads and checks the file exactly like a real import, then saves nothing.
export type TargetsResult = { dry_run?: boolean; rows_ok: number; rows_bad: number; errors: RowError[]; periods: string[]; branches: number; missing: number };

export function uploadSheet<K extends "sales" | "branches" | "users" | "targets" | "sellers">(kind: K, file: File, dryRun = false) {
  const body = new FormData();
  body.append("file", file);
  return request<K extends "sales" ? SalesResult : K extends "targets" ? TargetsResult : BranchesResult>(
    `/admin/uploads/${kind}${dryRun ? "?dry_run=true" : ""}`, { method: "POST", body });
}

export type UploadJob = {
  id: string; kind: string; file_name: string; dry_run: boolean; state: "running" | "done" | "failed"; percent: number;
  result: unknown; error: { status: number; detail: string } | null;
};
/** Start a check (dryRun) or an import in the background; the server answers at once with the job. */
export function startUploadJob(kind: "sales" | "branches" | "users" | "targets" | "sellers", file: File, dryRun = false) {
  const body = new FormData();
  body.append("file", file);
  return request<UploadJob>(`/admin/uploads/${kind}/jobs${dryRun ? "?dry_run=true" : ""}`, { method: "POST", body });
}
export const uploadJob = (id: string) => request<UploadJob>(`/admin/uploads/jobs/${id}`);

export type ImportRow = {
  id: number; file_name: string; imported_at: string; imported_by: string | null;
  date_from: string | null; date_to: string | null; rows_ok: number; rows_bad: number; unknown_branches: string[];
  status: "imported" | "replaced" | "undone"; can_undo: boolean;
};

export type DaysResult = { total_branches: number; days: { date: string; branches_loaded: number }[] };

export function uploadHistory() {
  return request<ImportRow[]>("/admin/uploads/history?limit=20");
}

export const undoUpload = (id: number) =>
  request<{ status: "undone"; rows_removed: number; rows_restored: number }>(`/admin/uploads/history/${id}/undo`, { method: "POST" });

export function uploadDays(end?: string, days = 14) {
  return request<DaysResult>(`/admin/uploads/days?days=${days}${end ? "&end=" + end : ""}`);
}

export type LineKey = "total" | "pushing" | "must" | "cosmetics";
export type LineFig = { sales: number; target: number | null; month_sales: number; last_same_days: number };
export type OverviewBranch = {
  id: number; row: string; from: string | null; until: string | null; name: string; area_id: number; area: string; sector_id: number; sector: string;
  lines?: Record<LineKey, LineFig>;
};
export type Overview = {
  through: string | null;
  /** Lines this user may see; beauty roles get only "cosmetics" and "must" and the other keys are left out. */
  lines?: LineKey[];
  period?: { kind: "month" | "quarter" | "day"; key: string; start: string; end: string; days: number; elapsed: number };
  month?: { days: number; elapsed: number };
  branches: OverviewBranch[];
  daily?: ({ date: string } & Record<LineKey, number>)[];
  sellers?: OverviewSeller[];
};
export type OverviewSeller = {
  branch_id: number; row: string; name: string; invoices: number; items: number;
  lines: Record<LineKey, { sales: number; month_sales: number; last_same_days: number }>;
};

export function salesOverview(period: "month" | "quarter" | "day", through?: string) {
  return request<Overview>(`/sales/overview?period=${period}` + (through ? `&through=${through}` : ""));
}

// ---------- Admin › Users tab (docs/api.md: /admin/accounts)
export type ScopeLevel = "sector" | "area" | "branch";
export type UserIssue = "no_password" | "scope_missing" | "scope_unknown";
export type Account = {
  code: string; name: string; role: string; active: boolean;
  scope: { level: ScopeLevel; id: number; name: string } | null; issue: UserIssue | null;
};
export type AccountsResult = {
  users: Account[]; scopes: Record<ScopeLevel, { id: number; name: string }[]>;
  scope_level: Record<string, ScopeLevel>; min_password: number;
};
export type AccountIn = { name: string; role: string; scope_id: number | null; active: boolean; password?: string };

export const listAccounts = () => request<AccountsResult>("/admin/accounts");
export const addAccount = (code: string, body: AccountIn) =>
  request<Account>("/admin/accounts", { method: "POST", body: JSON.stringify({ code, ...body }) });
export const editAccount = (code: string, body: AccountIn) =>
  request<Account>(`/admin/accounts/${code}`, { method: "PATCH", body: JSON.stringify(body) });
export const setAccountPassword = (code: string, password: string) =>
  request<Account>(`/admin/accounts/${code}/password`, { method: "PUT", body: JSON.stringify({ password }) });
export const deleteAccount = (code: string) => request<void>(`/admin/accounts/${code}`, { method: "DELETE" });

// ---------- Admin › Branches tab (docs/api.md: /admin/structure)
export type StructBranch = { id: number; code: string | null; name: string; target: number | null; has_sales: boolean; manager: string | null; move: { start: string | null; from: number } | null };
export type StructureResult = {
  month: string; months: string[];
  sectors: { id: number; name: string; areas: { id: number; name: string; manager: string | null; branches: StructBranch[] }[] }[];
  unlisted: {
    name: string; rows: number | null; net: number | null; last_date: string | null; last_file: string;
    hint: { kind: "second" | "typo"; branch: string } | null;
  }[];
};
export const getStructure = (month?: string) => request<StructureResult>("/admin/structure" + (month ? "?month=" + month : ""));
export const addBranch = (body: { code: string; name: string; area_id: number }) =>
  request("/admin/structure/branches", { method: "POST", body: JSON.stringify(body) });
export const editBranch = (id: number, body: { code: string; name: string }) =>
  request(`/admin/structure/branches/${id}`, { method: "PATCH", body: JSON.stringify(body) });
export const moveBranch = (id: number, area_id: number, start: string | null) =>
  request(`/admin/structure/branches/${id}/move`, { method: "POST", body: JSON.stringify({ area_id, start }) });
export const undoMove = (id: number) => request(`/admin/structure/branches/${id}/move/undo`, { method: "POST" });

// ---------- Admin › Targets tab (docs/api.md: /admin/structure/targets)
export type TargetCell = { value: number | null; source: "sheet" | "months" | "missing" };
export type TargetGrid = {
  period: string; periods: string[]; sectors: { id: number; name: string }[];
  rows: { id: number; name: string; area: string; sector_id: number; lines: Record<LineKey, TargetCell> }[];
};
export const getTargets = (period?: string) => request<TargetGrid>("/admin/structure/targets" + (period ? "?period=" + period : ""));

// ---------- Admin › Overview tab (docs/api.md: /admin/structure/overview)
export type AdminOverview = {
  through: string | null; month: string; branches: number;
  periods: { period: string; days_loaded: number; days: number }[];
  users_with_issues: number; no_target: number; unlisted: number;
};
export const getAdminOverview = () => request<AdminOverview>("/admin/structure/overview");
// Decision engine: recommended actions for weak branch lines, and the decisions the user took.
export type Rec = {
  branch_id: number; branch: string; area: string; line: LineKey; action: string; pace: number;
  expected_uplift: number; evidence: number; basis: "learned" | "rule"; gain: number;
};
export type Decision = { id: number; action: string; branch_id: number | null; line: LineKey | null; note: string | null; decided_on: string; uplift: number | null };
export const recommend = () => request<{ through: string | null; learned_from: number; items: Rec[] }>("/decisions/recommend");
export const myDecisions = () => request<Decision[]>("/decisions");
export const recordDecision = (body: { action: string; branch_id?: number; line?: LineKey; note?: string }) =>
  request<Decision>("/decisions", { method: "POST", body: JSON.stringify(body) });
export const undoDecision = (id: number) => request<void>(`/decisions/${id}`, { method: "DELETE" });
export type LogRow = { at: string; by: string | null; kind: string; subject: string; detail: string | null };
export const getChangeLog = (limit = 12) => request<LogRow[]>(`/admin/structure/log?limit=${limit}`);
export const viewAsToken = (code: string) =>
  request<{ access_token: string }>(`/admin/accounts/${code}/view-as`, { method: "POST" });

// ---------- Settings › My account (docs/api.md: PUT /auth/password)
export const changeOwnPassword = (current: string, next: string) =>
  request<void>("/auth/password", { method: "PUT", body: JSON.stringify({ current, new: next }) });

// ---------- Settings › Line rules (docs/api.md: /admin/settings/line-rules)
export type RuleLine = "pushing" | "must" | "cosmetics" | "tsf";
export type LineRules = Record<RuleLine, string[]>;
export type LineRulesResult = {
  rules: LineRules; defaults: LineRules; columns: Record<RuleLine, "department" | "category" | "item_name">;
  seen: Record<"department" | "category" | "item_name", { name: string; rows: number }[]>;
};
export const getLineRules = () => request<LineRulesResult>("/admin/settings/line-rules");
export const saveLineRules = (rules: LineRules) =>
  request<LineRulesResult>("/admin/settings/line-rules", { method: "PUT", body: JSON.stringify(rules) });

// ---------- Settings › Daily upload deadline (docs/api.md: /admin/settings/upload-deadline)
export type Deadline = { hour: number; default: number };
export const getDeadline = () => request<Deadline>("/admin/settings/upload-deadline");
export const saveDeadline = (hour: number) =>
  request<Deadline>("/admin/settings/upload-deadline", { method: "PUT", body: JSON.stringify({ hour }) });

// ---------- Daily upload › Templates and the sample file (docs/api.md: /admin/uploads/templates, /sample/sales)
async function fetchFile(path: string): Promise<Blob> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(BASE + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  } catch {
    throw new ApiError(0);
  }
  if (!res.ok) throw new ApiError(res.status);
  return res.blob();
}

export async function downloadTemplate(kind: string, fileName: string) {
  const url = URL.createObjectURL(await fetchFile(`/admin/uploads/templates/${kind}`));
  const a = document.createElement("a");
  a.href = url; a.download = fileName; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- Reports (docs/api.md: POST /reports/xlsx, /reports/pdf): the screen builds the table, the server writes the file.
export type ReportTable = {
  file_name: string; title: string; subtitle: string; rtl: boolean; groups: { label: string; span: number }[];
  columns: string[]; kinds: ("text" | "num" | "pct")[]; rows: (string | number | null)[][]; total_last: boolean; custom?: boolean;
  schedule?: { report: ScheduledReport; run: string };
  // Excel only: columns that group the rows (sector, then area) and, per column, the ratio behind a percent column.
  group_by?: number[]; ratios?: ({ num: number; den: number; change?: boolean } | null)[];
};
// Scheduled reports: nothing is sent; a due run is made into "Recent files" when the Reports screen opens.
export type ScheduledReport = "month" | "quarter";
export type ReportSchedule = { report: ScheduledReport; next: string; due: string | null; through: string | null };
export type ReportSchedules = { today: string; schedules: ReportSchedule[] };
export const reportSchedules = () => request<ReportSchedules>("/reports/schedules");
export const switchSchedule = (report: ScheduledReport, on: boolean) =>
  request<ReportSchedules>(`/reports/schedules/${report}`, { method: "PUT", body: JSON.stringify({ on }) });
export type ReportFileRow = { id: number; name: string; title: string; custom: boolean; size: number; created_at: string };
export const reportFiles = () => request<{ week: number; week_at: string[]; files: ReportFileRow[] }>("/reports/files");
function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function downloadReportFile(f: ReportFileRow) {
  saveBlob(await fetchFile(`/reports/files/${f.id}`), f.name);
}
export type ReportFormat = "xlsx" | "pdf";
export async function downloadReport(table: ReportTable, save = true, format: ReportFormat = "xlsx") {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(BASE + "/reports/" + format, { method: "POST", body: JSON.stringify(table),
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  } catch {
    throw new ApiError(0);
  }
  if (!res.ok) throw new ApiError(res.status);
  if (save) saveBlob(await res.blob(), table.file_name + "." + format);
}

export async function sampleSalesFile(): Promise<File> {
  return new File([await fetchFile("/admin/uploads/sample/sales")], "sample_sales.xlsx");
}

// ---------- Beauty screen (docs/api.md: GET /beauty/overview)
export type BeautyLine = "cosmetics" | "must" | "tsf";
export type BeautyFig = { sales: number; target: number | null; month_sales: number; last_same_days: number; advisors: number };
export type BeautyBranch = {
  id: number; row: string; from: string | null; until: string | null; name: string; area_id: number; area: string; sector_id: number; sector: string;
  lines?: Record<BeautyLine, BeautyFig>;
  kpi?: { inv: number; items: number; ksales: number; a_inv: number; a_items: number; a_ksales: number };
};
export type BeautyAdvisor = { code: string; name: string; branch_id: number; row: string; lines: Record<BeautyLine, number>; inv: number; items: number; ksales: number };
export type BeautyOverview = {
  through: string | null;
  period?: { kind: "month" | "quarter" | "day"; key: string; start: string; end: string; days: number; elapsed: number };
  month?: { days: number; elapsed: number };
  branches: BeautyBranch[];
  daily?: ({ date: string } & Record<string, number>)[];
  advisors: BeautyAdvisor[];
};
export const beautyOverview = (period: "month" | "quarter") => request<BeautyOverview>(`/beauty/overview?period=${period}`);

// ---------- Forgot password: the request goes to the admin inside the portal (no SMS or email).
export type ForgotStatus = "pending" | "approved" | "rejected" | "used" | "cancelled" | "expired";
export type ForgotProof = { id: number; secret: string };

export function forgotAsk(employee_code: string) {
  return request<ForgotProof & { status: ForgotStatus }>("/auth/forgot", { method: "POST", body: JSON.stringify({ employee_code }) });
}

export function forgotStatus(p: ForgotProof) {
  return request<{ status: ForgotStatus }>("/auth/forgot/status", { method: "POST", body: JSON.stringify(p) });
}

export function forgotCancel(p: ForgotProof) {
  return request<void>("/auth/forgot/cancel", { method: "POST", body: JSON.stringify(p) });
}

export function forgotReset(p: ForgotProof, password: string) {
  return request<void>("/auth/forgot/reset", { method: "POST", body: JSON.stringify({ ...p, new: password }) });
}

export type PasswordRequestRow = { id: number; code: string; name: string; role: string; scope: { level: string; name: string } | null; at: string };

export function passwordRequests() {
  return request<PasswordRequestRow[]>("/admin/password-requests");
}

export function decidePasswordRequest(id: number, ok: boolean) {
  return request<void>(`/admin/password-requests/${id}/${ok ? "approve" : "reject"}`, { method: "POST" });
}
