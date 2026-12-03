"""branch code, sales imports and sales lines

Revision ID: 0002
Revises: 0001
"""
import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("branches", sa.Column("code", sa.String(50), unique=True))
    op.create_table(
        "sales_imports",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("file_name", sa.String(255), nullable=False),
        sa.Column("file_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("imported_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("imported_by_id", sa.Integer, sa.ForeignKey("users.id")),
        sa.Column("date_from", sa.Date),
        sa.Column("date_to", sa.Date),
        sa.Column("rows_ok", sa.Integer, nullable=False, server_default="0"),
        sa.Column("rows_bad", sa.Integer, nullable=False, server_default="0"),
        sa.Column("unknown_branches", sa.String(2000)),
    )
    op.create_table(
        "sales_lines",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("import_id", sa.Integer, sa.ForeignKey("sales_imports.id"), nullable=False),
        sa.Column("branch_id", sa.Integer, sa.ForeignKey("branches.id"), nullable=False, index=True),
        sa.Column("sale_date", sa.Date, nullable=False, index=True),
        sa.Column("sold_at", sa.DateTime, nullable=False),
        sa.Column("invoice_no", sa.String(50), nullable=False),
        sa.Column("item_code", sa.String(50), nullable=False, index=True),
        sa.Column("item_name", sa.String(255), nullable=False),
        sa.Column("packs", sa.Integer, nullable=False),
        sa.Column("parts", sa.Integer, nullable=False),
        sa.Column("quantity", sa.Numeric(14, 4), nullable=False),
        sa.Column("unit_price", sa.Numeric(14, 2), nullable=False),
        sa.Column("net_amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("is_return", sa.Boolean, nullable=False),
        sa.Column("sale_type", sa.String(100)),
        sa.Column("department", sa.String(150)),
        sa.Column("category", sa.String(150)),
        sa.Column("stock_packs", sa.Integer),
        sa.Column("stock_parts", sa.Integer),
        sa.Column("seller_name", sa.String(150)),
    )


def downgrade() -> None:
    op.drop_table("sales_lines")
    op.drop_table("sales_imports")
    op.drop_column("branches", "code")
