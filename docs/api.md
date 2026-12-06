# Balbaa Portal API

All endpoints except `/auth/login` and `/health` need `Authorization: Bearer <token>`.

## POST /auth/login
Request: `{"employee_code": "100", "password": "..."}`
Response 200: `{"access_token": "...", "token_type": "bearer"}` (valid 12 hours)
Errors: 401 wrong code or password, 403 user inactive.

## GET /auth/me
Response 200:
```json
{"id": 1, "employee_code": "100", "name": "...", "role": "area_manager",
 "sector_id": null, "area_id": 2, "branch_id": null, "allowed_branch_ids": [5, 6, 7]}
```
Errors: 401 missing/invalid/expired token or inactive user.

Roles: `admin`, `top_management`, `owner` (all branches), `sector_manager`, `area_manager`,
`branch_manager`, `cosmetics_manager`, `supervisor` (scope from branch_id > area_id > sector_id).

## PUT /auth/password (any signed-in user)
Body `{"current": "...", "new": "..."}`. 204 on success. 403 if `current` is wrong (also for a "view as" token), 422 if `new` is shorter than 8 characters. Logged in the change log as kind `mypw`.

## Forgot password (no sign-in; approved by an admin inside the portal, no SMS or email)
1. `POST /auth/forgot` `{"employee_code": "100"}` → 201 `{"id", "secret", "status": "pending"}`. 404 unknown code, 403 inactive.
   The browser keeps `id` + `secret`; only it can finish the reset. A new request cancels the user's open one.
2. `POST /auth/forgot/status` `{"id", "secret"}` → `{"status"}`: `pending` | `approved` | `rejected` | `used` | `cancelled` | `expired`
   (a request waits 24 h for the admin; after approval the user has 24 h). 404 wrong id/secret.
   `POST /auth/forgot/cancel` `{"id", "secret"}` → 204.
3. `POST /auth/forgot/reset` `{"id", "secret", "new"}` → 204. 409 unless approved (single use), 422 shorter than 8.
   Logged as kind `pwreset`.

Admin only: `GET /admin/password-requests` → waiting requests, oldest first
`[{"id", "code", "name", "role", "scope": {"level", "name"} | null, "at"}]`.
`POST /admin/password-requests/{id}/approve` and `/reject` → 204 (409 if no longer waiting). Logged as `pwok` / `pwno`.

## POST /admin/uploads/branches (admin only)
Multipart form, field `file` = branches .xlsx (columns in `data/mappings/admin_sheets.md`).
Creates or updates sectors, areas and branches. A branch is matched by code first, then by name.
Response: `{"created": 3, "updated": 1, "rows_bad": 0, "errors": [{"row": 5, "reason": "..."}]}`.
422 when the file can't be read or a column is missing. 403 for non-admins.

## POST /admin/uploads/users (admin only)
Multipart form, field `file` = users .xlsx (كود الموظف, الاسم, الدور, النطاق, كلمة المرور).
Creates or updates users by employee code. The plain password is bcrypt-hashed and never stored; an empty
password keeps an existing user's password (required for a new user, at least 4 characters).
النطاق names a sector (مدير قطاع), an area (مدير منطقة, سوبرفايزر تجميل) or a branch name/code (مدير فرع);
empty for roles that see every branch (incl. مدير التجميل). Users missing from the sheet are left unchanged.
An admin can't remove their own admin role. Response like branches: `{"created", "updated", "rows_bad", "errors"}`.

## POST /admin/uploads/targets (admin only)
Multipart form, field `file` = targets .xlsx (columns in `data/mappings/admin_sheets.md`): one row per branch code
and period (`2026-11` or `Q4 2026`), lines إجمالي المبيعات / Pushing list / Cosmo must sale / الكوزمتكس.
Each (branch, period) in the file replaces what was stored for it; an empty cell = no target for that line.
Response: `{"rows_ok": 58, "rows_bad": 0, "errors": [], "periods": ["2026-10", "2026-Q4"], "branches": 15,
"missing": 2}` (`missing` = branches with no total target for at least one of the file's periods).

## POST /admin/uploads/sellers (admin only)
Multipart form, field `file` = beauty sellers .xlsx (كود البائع, اسم البائع, كود الفرع). Creates or updates by seller code;
sellers missing from the sheet are left unchanged. Response like branches plus `no_sales`: names that match no seller
name in the loaded sales (sales sheets carry names only, so a spelling difference breaks the link).

## POST /admin/uploads/sales (admin only)
Multipart form, field `file` = ERP sales items .xlsx. Reads 16 columns only (`data/mappings/sales_items.md`).
- Same file again (same SHA-256) → `{"status": "skipped_duplicate", "import_id": 1}`, nothing changes.
- Otherwise, for every (branch, day) in the file, old lines are deleted and the file's lines inserted.
- Branch names are matched loosely (spaces, أ/ا, ة/ه, ى/ي, ـ). Unknown branches are skipped and listed.

Response:
```json
{"status": "imported", "import_id": 2, "rows_ok": 4890, "rows_bad": 3,
 "errors": [{"row": 17, "reason": "Bad value"}],
 "unknown_branches": [{"name": "فرع جديد", "rows": 120}],
 "date_from": "2026-10-01", "date_to": "2026-10-04", "days_replaced": 4}
```
`errors` shows at most 50 rows; `rows_bad` is the full count.

## GET /admin/uploads/history?limit=20 (admin only)
Sales files imported, newest first:
`[{"id": 3, "file_name": "KPIS.xlsx", "imported_at": "...", "imported_by": "Admin", "date_from": "2026-10-01",
"date_to": "2026-10-02", "rows_ok": 4, "rows_bad": 0, "unknown_branches": []}]`

## POST /admin/uploads/history/{id}/undo (admin only)
Takes a sales file out and puts back the days it replaced. → `{"status": "undone", "rows_removed", "rows_restored"}`. 409 if a newer file replaced some of its days, or it was undone already. The same file can be imported again afterwards. Logged as kind `undo`.
History rows now carry `status` (`imported` | `replaced` | `undone`) and `can_undo`. Files imported before migration 0008 can't be undone (their replaced lines weren't kept).

## GET /admin/uploads/templates/{kind} (admin only)
`kind` = sales | branches | users | targets | sellers. A blank .xlsx with the headers the upload reads (404 for another kind). The targets template uses `Cosmetics`; the older `الكوزمتكس` header is still read.

## GET /admin/uploads/sample/sales (admin only)
A small sales file for yesterday, 5 lines for each of the first 3 branches. The screen only previews it (`dry_run=true`) and never imports it.

## GET /admin/uploads/customers?top=5 (admin only)
Top customers (contracts, insurers, centers; walk-in left out) per branch over all stored sales.
```json
{"branches": [{"branch_id": 1, "branch": "B1", "from": "2026-10-01", "to": "2026-12-05",
  "customers": [{"code": "C9", "name": "next care", "net": 45210.5, "invoices": 312, "monthly": 20550.2, "last_day": "2026-12-05"}]}]}
```
`monthly` = net ÷ months of data for that branch. Sales upload results also return `customers` (distinct codes) and `walk_in_rows`.

## GET /admin/uploads/days?end=2026-10-14&days=14 (admin only)
How many branches have sales loaded on each day up to `end` (default today), oldest first:
`{"total_branches": 15, "days": [{"date": "2026-10-01", "branches_loaded": 15}, ...]}`

## Preview before importing: `?dry_run=true`
Both upload endpoints accept `?dry_run=true`. The file is read and checked exactly like a real import, then
nothing is saved. Sales preview returns `"status": "preview"` plus `days_already_loaded` (days that importing
would replace), `branches`, `sellers` and `net_sales` (string, sum of المجموع incl. returns).

## GET /sales/overview?period=month|quarter (any signed-in user)
Sales vs target for the user's scope, up to the newest loaded day (`through`). Per branch and line
(`total`, `pushing`, `must`, `cosmetics`): `sales` (period to date), `target` (null = none; a quarter without its own
row = sum of its months), `month_sales` and `last_same_days` (this month to date vs the same days last month).
Plus `period` (start, end, days, elapsed), `month` and `daily` (scope totals per day). 403 if the user has no branches.
`sellers`: one row per (branch, seller name) with sales in the period: `branch_id`, `name`, `invoices` (distinct
sale invoices), `items` (sale lines; returns left out of both), and `lines.<line>` = `sales`, `month_sales`,
`last_same_days`. The screen works out share of branch, AVT (total / invoices), NOI/T (items / invoices) and growth.
Line rules (owner, 2026-11-30): pushing = القسم "pushing list"; must = القسم "cosmo must sales" (counted in pieces);
cosmetics = فئة التصنيف one of: medical cosmetics, صبغات, برفان, مستحضرات تجميل, مستلزمات اطفال.
`lines`: the lines this user may see. Beauty roles (cosmetics_manager, supervisor) get `["cosmetics", "must"]` only;
the other line keys are left out of `branches`, `daily` and `sellers` for them.

## Admin › Users tab: `/admin/accounts` (admin only)
- `GET /admin/accounts` → `users` (`code`, `name`, `role`, `active`, `scope` = `{level, id, name}` or null, `issue` =
  `no_password` | `scope_missing` | `scope_unknown` (scope at a level the role doesn't use) | null), `scopes`
  (`sector` / `area` / `branch` lists of `{id, name}`), `scope_level` (role → level it needs) and `min_password`.
- `POST /admin/accounts` `{code, name, role, scope_id, password, active}` → 201 user. 409 if the code is used.
- `PATCH /admin/accounts/{code}` `{name, role, scope_id, active, password?}`; an empty password keeps the old one.
- `PUT /admin/accounts/{code}/password` `{password}`.
- `DELETE /admin/accounts/{code}` → 204. Upload history keeps the file with no uploader. 409 if the user has recorded decisions (switch them off instead).
An admin can't remove their own admin role, switch themselves off or delete themselves (422).

Area names: every response shows an area by its active area manager's name (`app/area_names.py`), and the stored
area name only when the area has no manager. Uploaded sheets still match areas by the stored name.

## Admin › Branches tab: `/admin/structure` (admin only)
- `GET /admin/structure?month=YYYY-MM` → `months` (the 3 months up to the newest sales day), `month`, `sectors`
  (→ `areas`: `id`, `name`, `manager` = the active area manager's name or null → `branches`: `id`, `code`, `name`, `target` = month total-line target or null, `has_sales`,
  `manager` = the active branch manager's name or null), and
  `unlisted`: names the sales importer couldn't match (`name`, `files`, `last_file`, `last_date`), minus names that are branches now.
- `POST /admin/structure/branches` `{code, name, area_id}` → 201. 409 if the code or name is used.
- `PATCH /admin/structure/branches/{id}` `{code, name}`.
- `POST /admin/structure/branches/{id}/move` `{area_id, start?}`: without `start` the branch moves with all its history;
  with `start` (a date) the days before it stay with the old area (table `branch_moves`, migration 0010). 422 for the
  same area, an unknown area, or a date on or before the branch's last dated move.
- `POST /admin/structure/branches/{id}/move/undo`: cancels the latest move; the branch goes back to the area it came
  from with all its days. 404 when there is none. Logged as kind `unmove`. Each branch in `GET /admin/structure`
  carries `move: {start, from}` (latest move, `start` null = all history) or `null`.
- Sales and beauty overviews: a branch moved inside the period comes back as one row per area. Each row has `id`
  (branch), `row` (unique key: the branch id, or `id@first-day` for later rows), `from` / `until` (its days, null =
  open), sales counted on those days only, and targets split by the share of days. Sellers and advisors carry `row` too.

## GET /admin/structure/targets?period=YYYY-MM|YYYY-Qn (admin only)
Read-only grid for the Targets tab. `periods` = this month, next month, this quarter (from the newest sales day).
`rows`: per branch `name`, `area`, `sector_id`, `lines.<line>` = `{value, source}` where source is `sheet`,
`months` (quarter worked out as the sum of its three months) or `missing`.

## GET /admin/structure/overview (admin only)
Counts for the Overview tab: `through` (newest sales day), `month`, `branches`, `periods` (the 3 months plus the
quarter, each `{period, days_loaded, days}`), `users_with_issues`, `no_target` (branches with no total target this
month) and `unlisted` (branch names in sales files that aren't branches).
## Decisions (decision engine)

Managers' actions on weak branch lines are recorded, measured and learned from (`backend/app/engine`).
Actions: `push_line`, `transfer_stock`, `extra_seller`, `cross_sell`, `call_manager`, `team_review`, or `custom` (a note).

- `POST /decisions` `{action, branch_id, line}` or `{action: "custom", note}` → 201 decision. Stores the line's pace,
  gap band (deep < 80, mid < 90, light), branch size band and average daily sales of the last 7 days.
- `GET /decisions` → the user's decisions for the latest data day. `DELETE /decisions/{id}` → 204 (own, not yet measured).
- `GET /decisions/recommend?limit=6` → `{through, learned_from, items: [{branch_id, branch, area, line, action, pace,
  expected_uplift, evidence, basis: "learned"|"rule", gain}]}`. First fills outcomes of decisions with 7 later days
  loaded (uplift = daily sales after / before − 1), learns the effect of each action per line × gap × size (thin cells
  shrink to their parent, then to the starting rule), then OR-Tools CP-SAT picks the best set: up to 2 actions per branch,
  1 per branch line, at most 6 stock transfers and 4 extra sellers.

Simulation with invented data: `python data/scripts/simulate_decision_engine.py --report out/report.md --invoices out/sales.xlsx`.

## GET /admin/structure/log?limit=20 (admin only)
Recent admin changes, newest first: `at`, `by` (admin name), `kind` (`upload` | `add` | `edit` | `pw` | `del` | `on` |
`off` | `addB` | `editB` | `move` | `unmove`), `subject` (file, account or branch name) and `detail` (upload kind, or the new
"sector · area" for a move, plus " · start date" for a move from a date). Written by the uploads, accounts and structure endpoints (table `admin_log`, migration 0006).

## POST /admin/accounts/{code}/view-as (admin only)
Returns `{access_token}`: a 1-hour, read-only token for that user, so the admin sees the portal exactly as they do.
Any non-GET request with it gets 403, and it stops working if the admin is switched off. 422 for admins, switched-off
accounts and accounts with an issue (no scope / no password).

## Admin › Settings › Line rules: `/admin/settings/line-rules` (admin only)
Which sales lines count toward each target line. `pushing` and `must` match the department column (القسم), `cosmetics` the category column (فئة التصنيف); exact match, case and outer spaces ignored.
- `GET` → `{"rules": {"pushing": [...], "must": [...], "cosmetics": [...]}, "defaults": {...}, "columns": {"pushing": "department", ...}, "seen": {"department": [{"name", "rows"}], "category": [...]}}`. `seen` = values in the last ~3 months of sales, most rows first (max 60).
- `PUT` body `{"pushing": [...], "must": [...], "cosmetics": [...]}` → same as GET. Names are trimmed and de-duplicated; each line needs 1–40 names (422 otherwise). Logged as kind `rules`, subject = the lines that changed.
- The sales overview and decisions use the saved rules (each process re-reads them at most once a minute).

## Admin › Settings › Daily upload deadline: `/admin/settings/upload-deadline` (admin only)
- `GET` → `{"hour": 12, "default": 12}`. `PUT` body `{"hour": 0..23}` → same shape (422 outside 0–23). Logged as kind `deadline`.
- The screen compares it with the browser's local hour: before it, a missing file for today is "due"; after it, it is an issue (Overview + Daily upload tab badge).

## GET /beauty/overview?period=month|quarter (admin, owner, top management, beauty manager, beauty supervisor)
The beauty screen. Lines: `cosmetics`, `must` (pieces) and `tsf` (Threesixfive, pieces: item name contains the word), counted by the admin's line rules. Advisors = the beauty sellers sheet, matched to sales lines by seller name. The beauty supervisor sees their area; the others see every branch. Other roles get 403.
- `branches[]`: id, name, area_id, area, sector_id, sector, `lines.{cosmetics,must}` = `{sales, target, month_sales, last_same_days, advisors}` (advisors = the part sold by beauty advisors in the period), and `kpi` = cosmetics sale lines only: `inv` (invoices), `items` (lines), `ksales`, and the same for advisors as `a_inv`, `a_items`, `a_ksales`. AVT = ksales/inv, NOI/T = items/inv, RSP = ksales/items.
- `daily[]`: date, each line and its advisors' part (`a_cosmetics`, `a_must`, `a_tsf`).
- `advisors[]`: code, name, branch_id, `lines.{cosmetics,must}`, inv, items, ksales; one row per branch the advisor sold in, plus registered advisors of the scope with no sales yet (zeros). Sorted by cosmetics sales.
- `through`, `period`, `month` as in `/sales/overview`.

## Reports

- `POST /reports/xlsx` (any signed-in user): turns a table into an Excel file. Body `{file_name, title, subtitle,
  rtl, groups: [{label, span}], columns: [..], kinds: ["text"|"num"|"pct"], rows: [[..]], total_last}`. The
  screen builds the table from `GET /sales/overview` in the viewer's language and scope, so a report matches the
  dashboards; `pct` values are percents (87.5 = 87.5%). Returns the .xlsx with the name in `filename*`.
  Optional `group_by: [col, ..]` (text columns, outer first, e.g. sector then area) and `ratios: [{num, den, change}|null]`
  (per column: a percent is `num/den`, or `num/den − 1` with `change`). Layout (owner, 2026-12-04): a table grouped
  this way with one column group per sales line becomes a Report sheet with the logo, a PivotTable (sector > area >
  branch down, line across, the number columns as sums and each ratio as a calculated field) and slicers for
  sector, area, branch and line, plus a Data sheet with one row per branch and line (the sent total row is left out;
  the pivot makes its own totals and is rebuilt by Excel on open). Other tables get a Summary sheet: rows grouped by
  `group_by` with a formula total per group, percents coloured (≥100% green, ≥90% amber, else red; a change: ≥0
  green, else red).
- Scheduled reports (nothing is sent anywhere; the file lands in the user's recent files):
  - `GET /reports/schedules` → `{today, schedules: [{report: "month"|"quarter", next, due, through}]}`. `month` runs
    on the 1st for the month just ended; `quarter` runs each Sunday, quarter to Saturday. Days are Cairo days.
    `due` is the run date when a file is owed (only the newest missed run), `through` the last day it covers.
  - `PUT /reports/schedules/{report}` body `{on: bool}` → same shape. A schedule turned on mid-period starts at the next run.
  - The Reports screen makes each due run: `GET /sales/overview?period=..&through={through}`, then `POST /reports/xlsx`
    with `schedule: {report, run: due}`. A run already made (e.g. from a second tab) or switched off → 409, nothing saved.
- `POST /reports/pdf` (any signed-in user): the same body as `/reports/xlsx`, written as a PDF (A4 landscape, font
  Readex Pro). With `rtl` the Arabic is shaped and the first column sits on the right; headings repeat on every
  page. Kept in recent files like the Excel ones (name ends in `.pdf`).
