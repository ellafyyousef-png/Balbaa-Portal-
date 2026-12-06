# Mapping: ERP sales items export ("KPIS ... ITEMS.xlsx")

One row = one item line on an invoice (sale or return). Sample checked: 4,893 rows,
1,719 invoices, 2026/10/01 to 2026/10/04, one branch (البيطاش), one sheet named "General",
header on row 1, no title or totals rows. Cleaner: `data/scripts/clean_sales_items.py`
(all 4,893 sample rows pass).

| Excel column | Field | Type | Required | Example | Cleaning rule |
|---|---|---|---|---|---|
| كود | invoice_no | text | yes | 588503 | Invoice number; several lines share it |
| كود الصنف | item_code | text | yes | 17398 | Item key, join to item master |
| اسم الصنف | item_name | text | yes | CATAFAST 50MG 9 SACHET 5A2 | Keep raw. Trailing code (5A2) and "##" are warehouse codes; not used by branches, ignore |
| عبوات | packs | int | yes | 1 | Whole packs, negative on returns |
| اجزاء | parts | int | yes | 1 | Strips/units out of a pack |
| الكمية | quantity | decimal | yes | 0.3333 | = packs + parts / parts_per_pack. Used to derive parts_per_pack |
| تاريخ الصلاحية | expiry_month | date (month) | no | 2028/05 | "YYYY/MM" → first of month. Empty in 7% of rows |
| رقم التشغيلة | batch_no | text | no | | Always empty in sample |
| سعر البيع | unit_price | decimal | yes | 72 | Price per pack before discount |
| % الخصم | discount_pct | decimal | yes | 11 | 0–70 |
| المجموع | net_amount | decimal | yes | 64.08 | = quantity × unit_price × (1 − discount_pct/100). Verified on all rows |
| اجمالي الضريبة | tax_amount | decimal | yes | 0 | Always 0 in sample |
| المجموع شامل الضريبة | total_with_tax | decimal | yes | 64.08 | net + tax |
| مبيعات | line_type → is_return | bool | yes | مبيعات / [مرتجعات] | "[مرتجعات]" = return; quantity and amounts are negative |
| نوع البيع | sale_type | enum | yes | تعاقدات | نقدي، تعاقدات، آجلة، توصيل طلبات، كول سنتر توصيل، … |
| كود العميل | customer_code | text | no | 56077 | Empty on 18% of rows |
| اسم العميل | customer_name | text | no | next care 20% تحمل | Contract/insurer name or "walking customer". PERSONAL DATA |
| التليفونات المسجلة | customer_phones | text | no | 0155…, 15967 | Comma list. PERSONAL DATA, do not store in analytics tables |
| عميل تابع | sub_customer | text | no | khaled | PERSONAL DATA |
| اسم العرض | offer_name | text | no | MOVELEX 10% October Offer | Promotion applied |
| التاريخ + الوقت | sold_at | datetime | yes | 2026/10/04 23:51 | Combine, format YYYY/MM/DD HH:MM |
| القسم | department | text | yes | pushing list | Company/push group, "غير مخصص" = none |
| فئة التصنيف | category | text | yes | TABLETS + CAPSULES | Dosage form category |
| الرصيد الحالي | stock_packs, stock_parts | int, int | yes | "36 : 2" or 9 | Stock at export time, "packs : parts" or packs only. When summing, add packs and parts separately |
| ملاحظات | notes | text | no | مرتجعة من: 586923 - خطأ صرف | On returns holds original invoice + reason. May contain phones |
| الفرع | branch | text | yes | البيطاش | |
| المخزن | warehouse | text | yes | Main | |
| الجهاز المستخدم | device | text | yes | POS | |
| المستخدم | user | text | yes | مبيعـــــات | System user; collapse repeated letters (ـ) |
| البائع | seller | text | yes | د/ محروس رمضان | Pharmacist/seller |
| مسئول تلقي الطلبات | order_taker | text | no | محمد مجدي | Delivery/call-center orders only |

## Suggested tables for Backend
- `sales_invoice_lines` (all fields above except personal data), unique key: invoice_no + item_code + expiry_month + excel row order.
- `customers` (customer_code, customer_name, phones) kept separate and access-restricted.
- `items` (item_code, item_name, department, category) upserted from each import.
- `stock_snapshots` (item_code, branch, stock_packs, stock_parts, taken_at = export time).

## Parts per pack (no item master exists)
Derived from sales lines by `data/scripts/derive_parts_per_pack.py`:
parts_per_pack = parts / (quantity − packs), part_price = unit_price / parts_per_pack.
On the sample: 449 items sold by the part, all whole numbers, no item gave two different values.
Items never sold by the part have no value; their stock stays as packs + parts summed separately.
Each new import should refresh `items.parts_per_pack` and flag any conflict.

## Decisions from the owner (2026-11-29)
- Trailing codes in item names and "##" belong to the warehouse; branches ignore them.
- No item master; parts per pack comes from the sales data as above.

## Net sales (owner, 2026-11-29)
Net sales = sum of net_amount (المجموع) over all lines, returns included as negative lines. Returns are the only deduction; discount is already inside each line's amount and is not subtracted again.

## Import rules (owner, 2026-11-29)
- Exported every day. Each export covers from the start of the quarter up to that day (max ~3 months), so consecutive files overlap.
- Usually all branches in one file, sometimes one branch per file.
- Backend import must be idempotent: for every (branch, sale_date) present in the file, delete existing lines for that branch + date, then insert the file's lines, in one transaction. Re-importing the same file changes nothing; a single-branch file never touches other branches.
- Keep an `imports` table: file name, file hash, imported_at, branches, date range, row counts (clean / bad). Skip a file whose hash was already imported.
- Each quarter the ERP export resets. The portal keeps its own history (old quarters stay in our DB) unless the owner says otherwise.

## Open questions for the owner
1. Are there other sheets (purchases, full stock list, expiry)?

## Customers (owner, 2026-12-06)
كود العميل + اسم العميل are now kept (contracts, insurers, centers such as "next care") for the decision engine:
a `customers` table (code unique, latest name wins) and `customer_id` on each sales line. Empty code = walk-in, stored as NULL.
Phones (التليفونات المسجلة) and عميل تابع are still ignored. Both columns are optional; files uploaded before this change have no customers until re-uploaded.
