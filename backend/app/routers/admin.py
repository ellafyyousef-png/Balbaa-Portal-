import datetime as dt

from fastapi import APIRouter, Depends, HTTPException, Query, Response, UploadFile, status
from sqlalchemy import distinct, func, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.importers import (SheetError, import_branches, import_sales, import_sellers, import_targets, import_users,
                           undo_sales_import)
from app import jobs
from app.audit import log
from app.templates import FILE_NAMES, sample_sales, template
from app.models import Branch, Customer, Role, SalesImport, SalesLine, User

MAX_UPLOAD_BYTES = 50 * 1024 * 1024


def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != Role.admin:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admins only")
    return user


router = APIRouter(prefix="/admin/uploads", tags=["admin"])


async def _read(file: UploadFile) -> bytes:
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "File is larger than 50 MB")
    return content


def _logged(db: Session, admin: User, file: UploadFile, kind: str, dry_run: bool, result: dict) -> dict:
    """Log a real (not preview) import that saved something."""
    if not dry_run and result.get("status") != "skipped_duplicate":
        log(db, admin, "upload", file.filename or "upload.xlsx", kind)
    return result


@router.post("/branches")
async def upload_branches(file: UploadFile, dry_run: bool = False, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> dict:
    try:
        return _logged(db, admin, file, "branches", dry_run, import_branches(db, await _read(file), dry_run))
    except SheetError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc


@router.post("/users")
async def upload_users(file: UploadFile, dry_run: bool = False, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> dict:
    try:
        return _logged(db, admin, file, "users", dry_run, import_users(db, await _read(file), admin.id, dry_run))
    except SheetError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc


@router.post("/targets")
async def upload_targets(file: UploadFile, dry_run: bool = False, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> dict:
    try:
        return _logged(db, admin, file, "targets", dry_run, import_targets(db, await _read(file), dry_run))
    except SheetError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc


@router.post("/sellers")
async def upload_sellers(file: UploadFile, dry_run: bool = False, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> dict:
    try:
        return _logged(db, admin, file, "sellers", dry_run, import_sellers(db, await _read(file), dry_run))
    except SheetError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc


@router.post("/sales")
async def upload_sales(file: UploadFile, dry_run: bool = False, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> dict:
    try:
        return _logged(db, admin, file, "sales", dry_run, import_sales(db, await _read(file), file.filename or "upload.xlsx", admin.id, dry_run))
    except SheetError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc


@router.get("/history")
def upload_history(
    limit: int = Query(20, ge=1, le=200), db: Session = Depends(get_db), _: User = Depends(require_admin)
) -> list[dict]:
    """Sales files imported, newest first. status: imported | replaced (a newer file overwrote some or all of its
    days) | undone. can_undo: the file's lines are all still there and the lines it replaced were kept."""
    rows = db.execute(
        select(SalesImport, User.name)
        .outerjoin(User, User.id == SalesImport.imported_by_id)
        .order_by(SalesImport.id.desc())
        .limit(limit)
    ).all()
    ids = [imp.id for imp, _ in rows]
    present = dict(db.execute(
        select(SalesLine.import_id, func.count()).where(SalesLine.import_id.in_(ids)).group_by(SalesLine.import_id)
    ).all()) if ids else {}

    def state(imp: SalesImport) -> str:
        if imp.undone_at:
            return "undone"
        return "replaced" if present.get(imp.id, 0) < imp.rows_ok else "imported"

    out = []
    for imp, by in rows:
        st = state(imp)
        out.append({
            "id": imp.id, "file_name": imp.file_name, "imported_at": imp.imported_at, "imported_by": by,
            "date_from": imp.date_from, "date_to": imp.date_to, "rows_ok": imp.rows_ok, "rows_bad": imp.rows_bad,
            "unknown_branches": imp.unknown_branches.split(", ") if imp.unknown_branches else [],
            "status": st, "can_undo": st == "imported" and imp.can_undo,
        })
    return out


@router.post("/history/{import_id}/undo")
def undo_upload(import_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> dict:
    """Take a sales file out and put back the days it replaced."""
    imp = db.get(SalesImport, import_id)
    if imp is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Import not found")
    present = db.scalar(select(func.count()).select_from(SalesLine).where(SalesLine.import_id == imp.id))
    if imp.undone_at or not imp.can_undo or present < imp.rows_ok:
        raise HTTPException(status.HTTP_409_CONFLICT, "This file can't be undone: a newer file replaced its days, or it was undone already")
    back = undo_sales_import(db, imp)
    log(db, admin, "undo", imp.file_name)
    return {"status": "undone", "rows_removed": present, "rows_restored": back}


XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


@router.get("/templates/{kind}")
def upload_template(kind: str, _: User = Depends(require_admin)) -> Response:
    """A blank sheet with the headers the upload expects."""
    if kind not in FILE_NAMES:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown template")
    return Response(template(kind), media_type=XLSX,
                    headers={"Content-Disposition": f'attachment; filename="{FILE_NAMES[kind]}"'})


@router.get("/sample/sales")
def upload_sample(db: Session = Depends(get_db), _: User = Depends(require_admin)) -> Response:
    """A small sales file to try the preview with (never imported by the screen)."""
    return Response(sample_sales(db), media_type=XLSX, headers={"Content-Disposition": 'attachment; filename="sample_sales.xlsx"'})


@router.get("/customers")
def customers_summary(
    top: int = Query(5, ge=1, le=50),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> dict:
    """Top customers (contracts, insurers, centers) per branch over all stored sales, with their usual monthly pull
    (net ÷ months of data for that branch) and their last purchase day. Walk-in sales (no customer code) are left out."""
    span = {b: (lo, hi) for b, lo, hi in db.execute(
        select(SalesLine.branch_id, func.min(SalesLine.sale_date), func.max(SalesLine.sale_date)).group_by(SalesLine.branch_id))}
    rows = db.execute(
        select(SalesLine.branch_id, Customer.code, Customer.name, func.sum(SalesLine.net_amount),
               func.count(distinct(SalesLine.invoice_no)), func.max(SalesLine.sale_date))
        .join(Customer, Customer.id == SalesLine.customer_id)
        .group_by(SalesLine.branch_id, Customer.code, Customer.name)).all()
    names = dict(db.execute(select(Branch.id, Branch.name)).all())
    by_branch: dict[int, list] = {}
    for b, code, name, net, invoices, last in rows:
        lo, hi = span[b]
        months = max(1.0, ((hi - lo).days + 1) / 30.4)
        by_branch.setdefault(b, []).append({
            "code": code, "name": name, "net": round(float(net), 2), "invoices": invoices,
            "monthly": round(float(net) / months, 2), "last_day": last})
    return {"branches": [
        {"branch_id": b, "branch": names.get(b), "from": span[b][0], "to": span[b][1],
         "customers": sorted(c, key=lambda x: -x["net"])[:top]}
        for b, c in sorted(by_branch.items(), key=lambda kv: names.get(kv[0]) or "")]}


@router.get("/days")
def upload_days(
    end: dt.date | None = None,
    days: int = Query(14, ge=1, le=120),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> dict:
    """For each day up to `end` (default today): how many branches have sales loaded."""
    end = end or dt.date.today()
    start = end - dt.timedelta(days=days - 1)
    counts = dict(db.execute(
        select(SalesLine.sale_date, func.count(distinct(SalesLine.branch_id)))
        .where(SalesLine.sale_date.between(start, end))
        .group_by(SalesLine.sale_date)
    ).all())
    total = db.scalar(select(func.count(Branch.id))) or 0
    return {
        "total_branches": total,
        "days": [
            {"date": d, "branches_loaded": counts.get(d, 0)}
            for d in (start + dt.timedelta(days=i) for i in range(days))
        ],
    }


# ---------- Background upload jobs (the Uploads tab uses these: percent bar, keeps running across tabs) ----------

_IMPORTERS = {
    "branches": lambda db, c, name, admin, dry, p: import_branches(db, c, dry, progress=p),
    "users": lambda db, c, name, admin, dry, p: import_users(db, c, admin.id, dry, progress=p),
    "targets": lambda db, c, name, admin, dry, p: import_targets(db, c, dry, progress=p),
    "sellers": lambda db, c, name, admin, dry, p: import_sellers(db, c, dry, progress=p),
    "sales": lambda db, c, name, admin, dry, p: import_sales(db, c, name, admin.id, dry, progress=p),
}


@router.post("/{kind}/jobs", status_code=status.HTTP_202_ACCEPTED)
async def start_upload_job(kind: str, file: UploadFile, dry_run: bool = False, db: Session = Depends(get_db),
                           admin: User = Depends(require_admin)) -> dict:
    if kind not in _IMPORTERS:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown sheet")
    content, name, admin_id = await _read(file), file.filename or "upload.xlsx", admin.id

    def work(db: Session, progress) -> dict:
        me = db.get(User, admin_id)
        result = _IMPORTERS[kind](db, content, name, me, dry_run, progress)
        if not dry_run and result.get("status") != "skipped_duplicate":
            log(db, me, "upload", name, kind)
        return result

    return jobs.start(admin_id, kind, name, dry_run, db.get_bind(), work)


@router.get("/jobs/{job_id}")
def upload_job(job_id: str, admin: User = Depends(require_admin)) -> dict:
    job = jobs.get(job_id, admin.id)
    if job is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such upload")
    return job
