"""undo a sales import: keep the lines a file replaced, and mark undone files

Revision ID: 0008
Revises: 0007
"""
import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("sales_imports", sa.Column("can_undo", sa.Boolean, nullable=False, server_default=sa.true()))
    op.add_column("sales_imports", sa.Column("undone_at", sa.DateTime(timezone=True)))
    # Files imported before this change replaced lines without keeping them, so they can't be undone.
    op.execute("UPDATE sales_imports SET can_undo = false")
    op.create_table(
        "sales_lines_replaced",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("import_id", sa.Integer, sa.ForeignKey("sales_imports.id"), nullable=False),
        sa.Column("replaced_by_id", sa.Integer, sa.ForeignKey("sales_imports.id"), nullable=False, index=True),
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
    op.drop_table("sales_lines_replaced")
    op.drop_column("sales_imports", "undone_at")
    op.drop_column("sales_imports", "can_undo")
