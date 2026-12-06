import enum

import datetime as dt
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, Enum, ForeignKey, Integer, LargeBinary, Numeric, String, Text, UniqueConstraint, func, true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


class Role(str, enum.Enum):
    admin = "admin"
    top_management = "top_management"
    owner = "owner"
    sector_manager = "sector_manager"
    area_manager = "area_manager"
    branch_manager = "branch_manager"
    cosmetics_manager = "cosmetics_manager"
    supervisor = "supervisor"


# Roles that see every branch.
GLOBAL_ROLES = {Role.admin, Role.top_management, Role.owner}


class Sector(Base):
    __tablename__ = "sectors"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100), unique=True)
    areas: Mapped[list["Area"]] = relationship(back_populates="sector")


class Area(Base):
    __tablename__ = "areas"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100), unique=True)
    sector_id: Mapped[int] = mapped_column(ForeignKey("sectors.id"))
    sector: Mapped[Sector] = relationship(back_populates="areas")
    branches: Mapped[list["Branch"]] = relationship(back_populates="area")


class Branch(Base):
    __tablename__ = "branches"
    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str | None] = mapped_column(String(50), unique=True)
    name: Mapped[str] = mapped_column(String(100), unique=True)
    area_id: Mapped[int] = mapped_column(ForeignKey("areas.id"))
    area: Mapped[Area] = relationship(back_populates="branches")


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    employee_code: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(150))
    password_hash: Mapped[str] = mapped_column(String(100))
    role: Mapped[Role] = mapped_column(Enum(Role, name="user_role"))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    # Scope: the most specific one set wins (branch > area > sector).
    sector_id: Mapped[int | None] = mapped_column(ForeignKey("sectors.id"))
    area_id: Mapped[int | None] = mapped_column(ForeignKey("areas.id"))
    branch_id: Mapped[int | None] = mapped_column(ForeignKey("branches.id"))


class SalesImport(Base):
    """One uploaded sales file. file_hash stops the same file being imported twice."""
    __tablename__ = "sales_imports"
    id: Mapped[int] = mapped_column(primary_key=True)
    file_name: Mapped[str] = mapped_column(String(255))
    file_hash: Mapped[str] = mapped_column(String(64), unique=True)
    imported_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    imported_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    date_from: Mapped[dt.date | None] = mapped_column(Date)
    date_to: Mapped[dt.date | None] = mapped_column(Date)
    rows_ok: Mapped[int] = mapped_column(Integer, default=0)
    rows_bad: Mapped[int] = mapped_column(Integer, default=0)
    unknown_branches: Mapped[str | None] = mapped_column(String(2000))
    # Undo (Daily upload tab): the lines this file replaced are kept until a later file replaces part of this one.
    can_undo: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())
    undone_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))


class Customer(Base):
    """A customer from the sales sheet (كود العميل / اسم العميل): contracts, insurers, centers. No phones kept."""
    __tablename__ = "customers"
    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(50), unique=True)
    name: Mapped[str | None] = mapped_column(String(255))


class _SalesLineColumns:
    """The ERP sales columns, shared by live lines and lines a newer file replaced."""
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id"), index=True)
    sale_date: Mapped[dt.date] = mapped_column(Date, index=True)
    sold_at: Mapped[dt.datetime] = mapped_column(DateTime)
    invoice_no: Mapped[str] = mapped_column(String(50))
    item_code: Mapped[str] = mapped_column(String(50), index=True)
    item_name: Mapped[str] = mapped_column(String(255))
    packs: Mapped[int] = mapped_column(Integer)
    parts: Mapped[int] = mapped_column(Integer)
    quantity: Mapped[Decimal] = mapped_column(Numeric(14, 4))
    unit_price: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    net_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    is_return: Mapped[bool] = mapped_column(Boolean)
    sale_type: Mapped[str | None] = mapped_column(String(100))
    department: Mapped[str | None] = mapped_column(String(150))
    category: Mapped[str | None] = mapped_column(String(150))
    stock_packs: Mapped[int | None] = mapped_column(Integer)
    stock_parts: Mapped[int | None] = mapped_column(Integer)
    seller_name: Mapped[str | None] = mapped_column(String(150))
    # Contract / insurer / center (e.g. "next care"); empty for walk-in customers.
    customer_id: Mapped[int | None] = mapped_column(ForeignKey("customers.id"), index=True)


class SalesLine(_SalesLineColumns, Base):
    """One invoice line from the ERP sales export (16 columns, see data/mappings/sales_items.md)."""
    __tablename__ = "sales_lines"
    id: Mapped[int] = mapped_column(primary_key=True)
    import_id: Mapped[int] = mapped_column(ForeignKey("sales_imports.id"))


class ReplacedSalesLine(_SalesLineColumns, Base):
    """A line a newer file replaced, kept so that newer file can be undone. Only kept while that file can still be
    undone: once a later file replaces part of it, these rows are dropped (see importers.import_sales)."""
    __tablename__ = "sales_lines_replaced"
    id: Mapped[int] = mapped_column(primary_key=True)
    import_id: Mapped[int] = mapped_column(ForeignKey("sales_imports.id"))
    replaced_by_id: Mapped[int] = mapped_column(ForeignKey("sales_imports.id"), index=True)


class UnlistedSalesDay(Base):
    """Size of the sales a file had for a branch name that isn't in the list: one row per (file, name, day).
    The newest file that is not undone wins for each (name, day), as with live sales lines."""
    __tablename__ = "unlisted_sales_days"
    id: Mapped[int] = mapped_column(primary_key=True)
    import_id: Mapped[int] = mapped_column(ForeignKey("sales_imports.id"), index=True)
    name: Mapped[str] = mapped_column(String(150))
    sale_date: Mapped[dt.date] = mapped_column(Date)
    rows: Mapped[int] = mapped_column(Integer)
    net_amount: Mapped[Decimal] = mapped_column(Numeric(16, 2))


class Target(Base):
    """One target figure: branch × period × line. period is 'YYYY-MM' (month) or 'YYYY-Qn' (quarter).
    A missing quarter is the sum of its months (worked out when read, not stored)."""
    __tablename__ = "targets"
    __table_args__ = (UniqueConstraint("branch_id", "period", "line"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id"), index=True)
    period: Mapped[str] = mapped_column(String(7), index=True)
    line: Mapped[str] = mapped_column(String(20))  # total | pushing | must | cosmetics | tsf
    value: Mapped[Decimal] = mapped_column(Numeric(14, 2))


class BeautySeller(Base):
    """Beauty (cosmetics) seller. Sales sheets carry the seller's name only, so sales link here by name."""
    __tablename__ = "beauty_sellers"
    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(50), unique=True)
    name: Mapped[str] = mapped_column(String(150))
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id"), index=True)


class Decision(Base):
    """An action a manager took on a branch line (or their own note when action is 'custom').
    base_daily is the line's average daily sales in the 7 days up to the decision; outcome_daily and uplift
    are filled once 7 more days of sales are loaded. The decision engine learns from these rows."""
    __tablename__ = "decisions"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    branch_id: Mapped[int | None] = mapped_column(ForeignKey("branches.id"), index=True)
    line: Mapped[str | None] = mapped_column(String(20))
    action: Mapped[str] = mapped_column(String(30))
    note: Mapped[str | None] = mapped_column(String(300))
    decided_on: Mapped[dt.date] = mapped_column(Date, index=True)
    pace: Mapped[float | None] = mapped_column(Numeric(7, 2))
    gap_band: Mapped[str | None] = mapped_column(String(10))
    size_band: Mapped[str | None] = mapped_column(String(10))
    base_daily: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    outcome_daily: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    uplift: Mapped[float | None] = mapped_column(Numeric(9, 4))
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class BranchMove(Base):
    """One move of a branch to another area. start=None moves all history; a date keeps the days before it
    with the old area. Branch.area_id always holds the current area; app/area_history.py builds the timeline."""
    __tablename__ = "branch_moves"
    id: Mapped[int] = mapped_column(primary_key=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id"), index=True)
    from_area_id: Mapped[int] = mapped_column(ForeignKey("areas.id"))
    to_area_id: Mapped[int] = mapped_column(ForeignKey("areas.id"))
    start: Mapped[dt.date | None] = mapped_column(Date)
    at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ReportFile(Base):
    """An Excel report made on the Reports screen, kept so it can be downloaded again from "Recent files"."""
    __tablename__ = "report_files"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(160))
    title: Mapped[str] = mapped_column(String(200))
    custom: Mapped[bool] = mapped_column(Boolean, default=False)
    size: Mapped[int] = mapped_column(Integer)
    content: Mapped[bytes] = mapped_column(LargeBinary)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class AdminLog(Base):
    """One change made in the admin panel, for the Overview tab's "recent changes" list.
    kind: upload | add | edit | pw | del | on | off | addB | editB | move | unmove | mypw | rules | deadline | pwok | pwno | pwreset. The screen turns kind + subject into a sentence."""
    __tablename__ = "admin_log"
    id: Mapped[int] = mapped_column(primary_key=True)
    at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    kind: Mapped[str] = mapped_column(String(20))
    subject: Mapped[str] = mapped_column(String(255))
    detail: Mapped[str | None] = mapped_column(String(255))


class AppSetting(Base):
    """Admin-editable settings as JSON text, one row per key (line_rules, upload_deadline_hour)."""
    __tablename__ = "app_settings"
    key: Mapped[str] = mapped_column(String(50), primary_key=True)
    value: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class ReportSchedule(Base):
    """A ready-made report a user turned on to be made automatically. No sending: the file lands in the user's
    "Recent files". report: month (on the 1st, for the month just ended) | quarter (each Sunday, quarter to Saturday).
    since: the day it was turned on (Cairo); last_run: the newest run that already has its file."""
    __tablename__ = "report_schedules"
    __table_args__ = (UniqueConstraint("user_id", "report"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    report: Mapped[str] = mapped_column(String(20))
    since: Mapped[dt.date] = mapped_column(Date)
    last_run: Mapped[dt.date | None] = mapped_column(Date, nullable=True)


class PasswordRequest(Base):
    """Forgot password, inside the portal only (no SMS or email): the user asks, an admin approves, then the
    same browser sets a new password. secret_hash = sha256 of the random secret that only that browser holds.
    status: pending | approved | rejected | used | cancelled (a newer request replaces an open one)."""
    __tablename__ = "password_requests"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    secret_hash: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(12), default="pending", index=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=lambda: dt.datetime.now(dt.timezone.utc))
    decided_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    decided_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
