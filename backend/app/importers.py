"""Read admin Excel uploads. Mappings: data/mappings/admin_sheets.md and sales_items.md."""
import datetime as dt
from collections import defaultdict
from collections.abc import Callable
import hashlib
import re
import io
from decimal import Decimal, InvalidOperation

import pandas as pd
from sqlalchemy import delete, func, insert, literal, select, update
from sqlalchemy.orm import Session

from app.models import (GLOBAL_ROLES, Area, BeautySeller, Branch, Customer, ReplacedSalesLine, Role, SalesImport, SalesLine, Sector, UnlistedSalesDay,
                        Target, User, _SalesLineColumns)
from app.normalize import clean_text, name_key, person_key
from app.security import hash_password

Progress = Callable[[int], None] | None  # called with 0..100 while a sheet is imported

MAX_ERRORS_SHOWN = 50


class SheetError(ValueError):
    """The file can't be read at all (wrong format or missing columns)."""


def _tick(progress: Progress, pct: int) -> None:
    if progress is not None:
        progress(max(0, min(100, int(pct))))


def read_sheet(content: bytes, required: list[str]) -> pd.DataFrame:
    try:  # calamine reads a 10 MB sheet about 6 times faster than openpyxl, with the same text values
        df = pd.read_excel(io.BytesIO(content), dtype=str, engine="calamine")
    except Exception:  # noqa: BLE001 - fall back to openpyxl before calling the file bad
        try:
            df = pd.read_excel(io.BytesIO(content), dtype=str)
        except Exception as exc:  # noqa: BLE001 - any read failure means a bad file
            raise SheetError("Can't read the file. Upload an .xlsx file.") from exc
    df.columns = [clean_text(c) or "" for c in df.columns]
    missing = [c for c in required if c not in df.columns]
    if missing:
        raise SheetError(f"Missing columns: {', '.join(missing)}")
    return df


# ---------- Branches sheet ----------

BRANCH_COLS = ["كود الفرع", "اسم الفرع", "المنطقة", "القطاع"]


def import_branches(db: Session, content: bytes, dry_run: bool = False, progress: Progress = None) -> dict:
    df = read_sheet(content, BRANCH_COLS)
    _tick(progress, 50)
    sectors = {s.name: s for s in db.scalars(select(Sector))}
    areas = {a.name: a for a in db.scalars(select(Area))}
    by_code = {b.code: b for b in db.scalars(select(Branch)) if b.code}
    by_name = {b.name: b for b in db.scalars(select(Branch))}
    created = updated = 0
    errors, seen = [], set()

    for i, rec in enumerate(df.to_dict("records"), start=2):
        code, name, area_name, sector_name = (clean_text(rec[c]) for c in BRANCH_COLS)
        if not all([code, name, area_name, sector_name]):
            errors.append({"row": i, "reason": "Empty required cell"})
            continue
        if code in seen:
            errors.append({"row": i, "reason": f"Branch code {code} repeated"})
            continue
        seen.add(code)

        sector = sectors.get(sector_name)
        if sector is None:
            sector = sectors[sector_name] = Sector(name=sector_name)
            db.add(sector)
        area = areas.get(area_name)
        if area is None:
            area = areas[area_name] = Area(name=area_name, sector=sector)
            db.add(area)
        elif area.sector is not sector:
            area.sector = sector

        branch = by_code.get(code) or by_name.get(name)
        other = by_name.get(name)
        if other is not None and branch is not other:
            errors.append({"row": i, "reason": f"Branch name {name} used by another code"})
            continue
        if branch is None:
            branch = Branch(code=code, name=name, area=area)
            db.add(branch)
            created += 1
        elif (branch.code, branch.name, branch.area) != (code, name, area):
            by_name.pop(branch.name, None)
            branch.code, branch.name, branch.area = code, name, area
            updated += 1
        by_code[code] = by_name[name] = branch

    db.rollback() if dry_run else db.commit()
    return {"dry_run": dry_run, "created": created, "updated": updated, "rows_bad": len(errors),
            "errors": errors[:MAX_ERRORS_SHOWN]}


# ---------- Users sheet ----------

USER_COLS = ["كود الموظف", "الاسم", "الدور", "النطاق", "كلمة المرور"]
ROLE_NAMES = {
    "مسؤول النظام": Role.admin, "المالك": Role.owner, "الإدارة العليا": Role.top_management,
    "مدير قطاع": Role.sector_manager, "مدير منطقة": Role.area_manager, "مدير فرع": Role.branch_manager,
    "مدير التجميل": Role.cosmetics_manager, "سوبرفايزر تجميل": Role.supervisor, "مشرف التجميل": Role.supervisor,
}
ROLE_KEYS = {name_key(k): v for k, v in ROLE_NAMES.items()} | {r.value: r for r in Role}
# Which level the النطاق cell names, per role. Roles not listed see every branch: النطاق stays empty.
SCOPE_LEVEL = {
    Role.sector_manager: "sector", Role.area_manager: "area", Role.supervisor: "area",
    Role.branch_manager: "branch",
}
MIN_PASSWORD = 8  # design: at least 8 characters (owner, 2026-12-01)


def import_users(db: Session, content: bytes, uploader_id: int | None, dry_run: bool = False, progress: Progress = None) -> dict:
    """Create or update users by employee code. A plain password is hashed here and never stored.
    An empty password keeps an existing user's password. Users missing from the sheet are left as they are."""
    df = read_sheet(content, USER_COLS)
    sectors = {name_key(x.name): x.id for x in db.scalars(select(Sector))}
    areas = {name_key(x.name): x.id for x in db.scalars(select(Area))}
    branches = {name_key(x.name): x.id for x in db.scalars(select(Branch))}
    branches |= {name_key(x.code): x.id for x in db.scalars(select(Branch)) if x.code}
    lookup = {"sector": sectors, "area": areas, "branch": branches}
    users = {u.employee_code: u for u in db.scalars(select(User))}
    created = updated = 0
    errors, seen = [], set()

    for i, rec in enumerate(df.to_dict("records"), start=2):
        code, name, role_raw, scope_raw = (clean_text(rec[c]) for c in USER_COLS[:4])
        password = rec["كلمة المرور"]
        password = None if password is None or str(password).lower() == "nan" else str(password).strip() or None

        def bad(reason: str) -> None:
            errors.append({"row": i, "reason": reason})

        if not code or not name or not role_raw:
            bad("Empty required cell"); continue
        if code.endswith(".0"):  # Excel turned the code into a number
            code = code[:-2]
        if not code.isdigit():
            bad(f"Employee code {code} must be digits only"); continue
        if code in seen:
            bad(f"Employee code {code} repeated"); continue
        seen.add(code)
        role = ROLE_KEYS.get(name_key(role_raw))
        if role is None:
            bad(f"Unknown role {role_raw}"); continue

        scope = {"sector_id": None, "area_id": None, "branch_id": None}
        level = SCOPE_LEVEL.get(role)
        if level:
            if not scope_raw:
                bad(f"Scope is required for {role_raw}"); continue
            found = lookup[level].get(name_key(scope_raw))
            if found is None:
                bad(f"Unknown {level} {scope_raw}"); continue
            scope[f"{level}_id"] = found

        user = users.get(code)
        if user is not None and user.id == uploader_id and role != Role.admin:
            bad("You can't remove your own admin role"); continue
        if password is not None and len(password) < MIN_PASSWORD:
            bad(f"Password shorter than {MIN_PASSWORD} characters"); continue
        if user is None and password is None:
            bad("Password is required for a new user"); continue

        # dry run: skip bcrypt (slow) since nothing is saved.
        new_hash = None if password is None else ("x" if dry_run else hash_password(password))
        if user is None:
            db.add(User(employee_code=code, name=name, role=role, password_hash=new_hash, is_active=True, **scope))
            created += 1
            continue
        before = (user.name, user.role, user.sector_id, user.area_id, user.branch_id, user.is_active)
        user.name, user.role, user.is_active = name, role, True
        user.sector_id, user.area_id, user.branch_id = scope["sector_id"], scope["area_id"], scope["branch_id"]
        if new_hash is not None:
            user.password_hash = new_hash
        if new_hash is not None or before != (user.name, user.role, user.sector_id, user.area_id, user.branch_id, True):
            updated += 1

    db.rollback() if dry_run else db.commit()
    return {"dry_run": dry_run, "created": created, "updated": updated, "rows_bad": len(errors),
            "errors": errors[:MAX_ERRORS_SHOWN]}


# ---------- Beauty sellers sheet ----------

SELLER_COLS = ["كود البائع", "اسم البائع", "كود الفرع"]


def import_sellers(db: Session, content: bytes, dry_run: bool = False, progress: Progress = None) -> dict:
    """Create or update beauty sellers by code. Sellers missing from the sheet are left as they are."""
    df = read_sheet(content, SELLER_COLS)
    by_code = {b.code: b.id for b in db.scalars(select(Branch)) if b.code}
    sellers = {x.code: x for x in db.scalars(select(BeautySeller))}
    sales_names = {person_key(n) for n in db.scalars(select(SalesLine.seller_name).distinct()) if n}
    created = updated = 0
    errors, seen, no_sales = [], set(), []

    for i, rec in enumerate(df.to_dict("records"), start=2):
        code, name, branch_code = (clean_text(rec[c]) for c in SELLER_COLS)
        code = code[:-2] if code and code.endswith(".0") else code
        branch_code = branch_code[:-2] if branch_code and branch_code.endswith(".0") else branch_code
        if not all([code, name, branch_code]):
            errors.append({"row": i, "reason": "Empty required cell"}); continue
        if code in seen:
            errors.append({"row": i, "reason": f"Seller code {code} repeated"}); continue
        if branch_code not in by_code:
            errors.append({"row": i, "reason": f"Unknown branch code {branch_code}"}); continue
        seen.add(code)
        if sales_names and person_key(name) not in sales_names:
            no_sales.append(name)
        seller = sellers.get(code)
        if seller is None:
            db.add(BeautySeller(code=code, name=name, branch_id=by_code[branch_code]))
            created += 1
        elif (seller.name, seller.branch_id) != (name, by_code[branch_code]):
            seller.name, seller.branch_id = name, by_code[branch_code]
            updated += 1

    db.rollback() if dry_run else db.commit()
    return {"dry_run": dry_run, "created": created, "updated": updated, "rows_bad": len(errors),
            "errors": errors[:MAX_ERRORS_SHOWN], "no_sales": no_sales[:MAX_ERRORS_SHOWN]}


# ---------- Targets sheet ----------

TARGET_KEY_COLS = ["كود الفرع", "الفترة"]
# "Cosmetics" stays English like the other two (owner, 2026-12-01); the older Arabic header is still read.
TARGET_LINES = {"إجمالي المبيعات": "total", "Pushing list": "pushing", "Cosmo must sale": "must", "Cosmetics": "cosmetics",
                "TSF": "tsf", "الكوزمتكس": "cosmetics"}
_QUARTER_WORDS = {"الاول": 1, "الأول": 1, "الثاني": 2, "الثالث": 3, "الرابع": 4}


def parse_period(raw) -> str | None:
    """'2026-11', '11/2026', '2026-11-01 00:00:00' -> '2026-11'; 'Q4 2026', '2026-Q4', 'الربع الرابع 2026' -> '2026-Q4'."""
    s = clean_text(raw)
    if not s:
        return None
    year = re.search(r"(20\d\d)", s)
    if not year:
        return None
    y = year.group(1)
    q = re.search(r"[Qq]\s*([1-4])", s)
    if q is None and "الربع" in s:
        n = next((v for k, v in _QUARTER_WORDS.items() if k in s), None)
        q = n and str(n)
    elif q is not None:
        q = q.group(1)
    if q:
        return f"{y}-Q{q}"
    rest = s.replace(y, " ", 1)
    m = re.match(r"^\D*(\d{1,2})\b", rest)
    if m and 1 <= int(m.group(1)) <= 12:
        return f"{y}-{int(m.group(1)):02d}"
    return None


def import_targets(db: Session, content: bytes, dry_run: bool = False, progress: Progress = None) -> dict:
    """Replace targets by (branch, period): each row sets that branch's lines for that period.
    An empty line cell means no target for that line."""
    df = read_sheet(content, TARGET_KEY_COLS)
    line_cols = [c for c in TARGET_LINES if c in df.columns]
    if not line_cols:
        raise SheetError("Missing columns: " + ", ".join(list(TARGET_LINES)[:5]))
    by_code = {b.code: b.id for b in db.scalars(select(Branch)) if b.code}
    rows, errors, seen = [], [], set()

    for i, rec in enumerate(df.to_dict("records"), start=2):
        code = clean_text(rec["كود الفرع"])
        if code and code.endswith(".0"):
            code = code[:-2]
        period = parse_period(rec["الفترة"])
        if not code or not clean_text(rec["الفترة"]):
            errors.append({"row": i, "reason": "Empty required cell"}); continue
        if code not in by_code:
            errors.append({"row": i, "reason": f"Unknown branch code {code}"}); continue
        if period is None:
            errors.append({"row": i, "reason": f"Bad period {clean_text(rec['الفترة'])}"}); continue
        if (code, period) in seen:
            errors.append({"row": i, "reason": f"Branch {code} repeated for {period}"}); continue
        try:
            values = {TARGET_LINES[c]: _dec(rec[c]) for c in line_cols if clean_text(rec[c])}
        except InvalidOperation:
            errors.append({"row": i, "reason": "Bad value"}); continue
        if any(v < 0 for v in values.values()):
            errors.append({"row": i, "reason": "Negative target"}); continue
        seen.add((code, period))
        rows.append((by_code[code], period, values))

    for branch_id, period, values in rows:
        db.execute(delete(Target).where(Target.branch_id == branch_id, Target.period == period))
        if values:
            db.execute(insert(Target), [
                {"branch_id": branch_id, "period": period, "line": ln, "value": v} for ln, v in values.items()
            ])

    periods = sorted({p for _, p, _ in rows})
    covered = {(b, p) for b, p, v in rows if "total" in v}
    all_branches = list(by_code.values())
    missing = len({b for b in all_branches for p in periods if (b, p) not in covered})
    db.rollback() if dry_run else db.commit()
    return {"dry_run": dry_run, "rows_ok": len(rows), "rows_bad": len(errors), "errors": errors[:MAX_ERRORS_SHOWN],
            "periods": periods, "branches": len({b for b, _, _ in rows}), "missing": missing}


# ---------- Sales sheet (16 columns) ----------

SALES_COLS = {
    "كود": "invoice_no",
    "كود الصنف": "item_code",
    "اسم الصنف": "item_name",
    "عبوات": "packs",
    "اجزاء": "parts",
    "الكمية": "quantity",
    "سعر البيع": "unit_price",
    "المجموع": "net_amount",
    "مبيعات": "line_type",
    "نوع البيع": "sale_type",
    "القسم": "department",
    "فئة التصنيف": "category",
    "الرصيد الحالي": "stock_raw",
    "الفرع": "branch",
    "البائع": "seller_name",
}
# Date and time come as one column "التاريخ + الوقت" or two columns "التاريخ" and "الوقت".
DATETIME_COL, DATE_COL, TIME_COL = "التاريخ + الوقت", "التاريخ", "الوقت"
RETURN_MARK = "مرتجعات"
# Optional (older test files lack them). Empty code = walk-in customer.
CUSTOMER_CODE_COL, CUSTOMER_NAME_COL = "كود العميل", "اسم العميل"


def _dec(v) -> Decimal:
    return Decimal(clean_text(v).replace(",", ""))


def _int(v) -> int:
    d = _dec(v)
    if d != d.to_integral_value():
        raise InvalidOperation
    return int(d)


def _stock(v) -> tuple[int | None, int | None]:
    s = clean_text(v)
    if not s:
        return None, None
    packs, _, parts = s.partition(":")
    return _int(packs), (_int(parts) if parts.strip() else 0)


def _sold_at(raw: str) -> dt.datetime:
    s = clean_text(raw).replace("-", "/")
    for fmt in ("%Y/%m/%d %H:%M", "%Y/%m/%d %H:%M:%S", "%Y/%m/%d"):
        try:
            return dt.datetime.strptime(s, fmt)
        except ValueError:
            pass
    raise ValueError


LINE_COLS = list(_SalesLineColumns.__annotations__)


def undo_sales_import(db: Session, imp: SalesImport) -> int:
    """Take one file's lines out and put back the lines it replaced. Returns how many lines came back."""
    db.execute(delete(SalesLine).where(SalesLine.import_id == imp.id))
    kept = ReplacedSalesLine.replaced_by_id == imp.id
    back = db.scalar(select(func.count()).select_from(ReplacedSalesLine).where(kept))
    db.execute(insert(SalesLine).from_select(
        ["import_id", *LINE_COLS],
        select(ReplacedSalesLine.import_id, *[getattr(ReplacedSalesLine, c) for c in LINE_COLS])
        .where(kept)))
    db.execute(delete(ReplacedSalesLine).where(kept))
    imp.undone_at = dt.datetime.now(dt.timezone.utc)
    imp.can_undo = False
    imp.file_hash = f"undone:{imp.id}"  # the same file can be imported again
    db.commit()
    return back


def import_sales(db: Session, content: bytes, file_name: str, user_id: int | None, dry_run: bool = False,
                 progress: Progress = None) -> dict:
    file_hash = hashlib.sha256(content).hexdigest()
    old = db.scalar(select(SalesImport).where(SalesImport.file_hash == file_hash))
    if old is not None:
        return {"status": "skipped_duplicate", "import_id": old.id, "dry_run": dry_run}

    _tick(progress, 2)
    df = read_sheet(content, list(SALES_COLS))
    _tick(progress, 20)
    if DATETIME_COL in df.columns:
        stamps = df[DATETIME_COL]
    elif DATE_COL in df.columns and TIME_COL in df.columns:
        stamps = df[DATE_COL].fillna("") + " " + df[TIME_COL].fillna("")
    else:
        raise SheetError(f"Missing columns: {DATETIME_COL}")
    df = df.rename(columns=SALES_COLS)
    for col in (CUSTOMER_CODE_COL, CUSTOMER_NAME_COL):
        if col not in df.columns:
            df[col] = None

    branches = {name_key(b.name): b.id for b in db.scalars(select(Branch))}
    lines, errors, unknown = [], [], {}
    unlisted_days: dict[tuple[str, dt.date], tuple[int, Decimal]] = {}
    total = max(1, len(df))
    for i, (rec, stamp) in enumerate(zip(df.to_dict("records"), stamps), start=2):
        if i % 5000 == 0:
            _tick(progress, 20 + 40 * i / total)  # checking the rows: 20 -> 60
        try:
            branch_name = clean_text(rec["branch"])
            if not branch_name:
                raise ValueError("Empty branch")
            branch_id = branches.get(name_key(branch_name))
            if branch_id is None:
                unknown[branch_name] = unknown.get(branch_name, 0) + 1
                try:  # keep the size (lines and net per day) so the admin can judge the name before adding it
                    key = (branch_name[:150], _sold_at(stamp).date())
                    n, net = unlisted_days.get(key, (0, Decimal(0)))
                    unlisted_days[key] = (n + 1, net + _dec(rec["net_amount"]))
                except (ValueError, InvalidOperation, AttributeError):
                    pass
                continue
            for f in ("invoice_no", "item_code", "item_name"):
                if not clean_text(rec[f]):
                    raise ValueError(f"Empty {f}")
            sold_at = _sold_at(stamp)
            stock_packs, stock_parts = _stock(rec["stock_raw"])
            lines.append({
                "branch_id": branch_id,
                "sale_date": sold_at.date(),
                "sold_at": sold_at,
                "invoice_no": clean_text(rec["invoice_no"]),
                "item_code": clean_text(rec["item_code"]),
                "item_name": clean_text(rec["item_name"]),
                "packs": _int(rec["packs"]),
                "parts": _int(rec["parts"]),
                "quantity": _dec(rec["quantity"]),
                "unit_price": _dec(rec["unit_price"]),
                "net_amount": _dec(rec["net_amount"]),
                "is_return": RETURN_MARK in (clean_text(rec["line_type"]) or ""),
                "sale_type": clean_text(rec["sale_type"]),
                "department": clean_text(rec["department"]),
                "category": clean_text(rec["category"]),
                "stock_packs": stock_packs,
                "stock_parts": stock_parts,
                "seller_name": clean_text(rec["seller_name"]),
                "customer_code": (clean_text(rec[CUSTOMER_CODE_COL]) or "")[:50] or None,
                "customer_name": (clean_text(rec[CUSTOMER_NAME_COL]) or "")[:255] or None,
            })
        except (ValueError, InvalidOperation, AttributeError) as exc:
            reason = str(exc) if isinstance(exc, ValueError) and str(exc) else "Bad value"
            errors.append({"row": i, "reason": reason})

    customers = len({ln["customer_code"] for ln in lines} - {None})
    walk_in = sum(1 for ln in lines if ln["customer_code"] is None)
    dates = [ln["sale_date"] for ln in lines]
    imp = SalesImport(
        file_name=file_name[:255], file_hash=file_hash, imported_by_id=user_id,
        date_from=min(dates, default=None), date_to=max(dates, default=None),
        rows_ok=len(lines), rows_bad=len(errors),
        unknown_branches=", ".join(unknown)[:2000] or None,
    )
    db.add(imp)
    db.flush()

    # Replace by (branch, day): a newer file overwrites those days only. The old lines are kept aside so this
    # file can be undone; files it replaced (even partly) can no longer be undone, so their kept lines go.
    pairs = {(ln["branch_id"], ln["sale_date"]) for ln in lines}
    by_day: dict[dt.date, list[int]] = defaultdict(list)
    for branch_id, day in pairs:
        by_day[day].append(branch_id)
    _tick(progress, 60)
    if dry_run:  # the preview only counts the days already loaded; nothing is written
        loaded = db.execute(select(SalesLine.branch_id, SalesLine.sale_date).where(
            SalesLine.sale_date.between(min(by_day, default=dt.date.min), max(by_day, default=dt.date.min)),
            SalesLine.branch_id.in_({b for b, _ in pairs})).distinct())
        already = sum(1 for r in loaded if (r.branch_id, r.sale_date) in pairs)
        db.rollback()
    else:
        # One statement per day (for all its branches) instead of one per branch and day.
        already, victims = 0, set()
        for n, (day, bids) in enumerate(sorted(by_day.items()), start=1):
            where = (SalesLine.sale_date == day, SalesLine.branch_id.in_(bids))
            victims.update(db.scalars(select(SalesLine.import_id).where(*where).distinct()))
            db.execute(insert(ReplacedSalesLine).from_select(
                ["replaced_by_id", "import_id", *LINE_COLS],
                select(literal(imp.id), SalesLine.import_id, *[getattr(SalesLine, c) for c in LINE_COLS]).where(*where)))
            already += len(set(db.scalars(select(SalesLine.branch_id).where(*where).distinct())))
            db.execute(delete(SalesLine).where(*where))
            _tick(progress, 60 + 15 * n / len(by_day))  # replacing the days: 60 -> 75
        if victims:
            db.execute(delete(ReplacedSalesLine).where(ReplacedSalesLine.replaced_by_id.in_(victims)))
            db.execute(update(SalesImport).where(SalesImport.id.in_(victims)).values(can_undo=False))
        if unlisted_days:
            db.execute(insert(UnlistedSalesDay), [{"import_id": imp.id, "name": n, "sale_date": d, "rows": c, "net_amount": v}
                                                  for (n, d), (c, v) in unlisted_days.items()])
        customer_ids = _save_customers(db, lines)
        for ln in lines:
            ln["customer_id"] = customer_ids.get(ln.pop("customer_code"))
            ln.pop("customer_name")
        chunk = 5000
        for k in range(0, len(lines), chunk):
            db.execute(insert(SalesLine), [{**ln, "import_id": imp.id} for ln in lines[k:k + chunk]])
            _tick(progress, 75 + 25 * (k + chunk) / len(lines))  # saving: 75 -> 100
        db.commit()
    _tick(progress, 100)

    return {
        "status": "preview" if dry_run else "imported",
        "dry_run": dry_run,
        "import_id": None if dry_run else imp.id,
        "rows_ok": len(lines),
        "rows_bad": len(errors),
        "errors": errors[:MAX_ERRORS_SHOWN],
        "unknown_branches": [{"name": n, "rows": c} for n, c in unknown.items()],
        "date_from": imp.date_from,
        "date_to": imp.date_to,
        "days_replaced": len(pairs),
        "days_already_loaded": already,
        "branches": len({b for b, _ in pairs}),
        "sellers": len({ln["seller_name"] for ln in lines if ln["seller_name"]}),
        "net_sales": str(sum((ln["net_amount"] for ln in lines), Decimal(0))),
        "customers": customers,
        "walk_in_rows": walk_in,
    }


def _save_customers(db: Session, lines: list[dict]) -> dict[str, int]:
    """Add new customer codes and refresh changed names (latest file wins). Returns code -> id."""
    names: dict[str, str | None] = {}
    for ln in lines:
        if ln["customer_code"]:
            names[ln["customer_code"]] = ln["customer_name"] or names.get(ln["customer_code"])
    if not names:
        return {}
    known = {c.code: c for c in db.scalars(select(Customer).where(Customer.code.in_(names)))}
    for code, name in names.items():
        c = known.get(code)
        if c is None:
            db.add(Customer(code=code, name=name))
        elif name and c.name != name:
            c.name = name
    db.flush()
    return dict(db.execute(select(Customer.code, Customer.id).where(Customer.code.in_(names))).all())
