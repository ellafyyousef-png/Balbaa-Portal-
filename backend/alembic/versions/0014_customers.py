"""customers: customer code + name per sales line (contracts, insurers, centers); no phones

Revision ID: 0014
Revises: 0013
"""
import sqlalchemy as sa
from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "customers",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("code", sa.String(50), nullable=False, unique=True),
        sa.Column("name", sa.String(255)),
    )
    for table in ("sales_lines", "sales_lines_replaced"):
        op.add_column(table, sa.Column("customer_id", sa.Integer, sa.ForeignKey("customers.id")))
        op.create_index(f"ix_{table}_customer_id", table, ["customer_id"])


def downgrade() -> None:
    for table in ("sales_lines", "sales_lines_replaced"):
        op.drop_index(f"ix_{table}_customer_id", table)
        op.drop_column(table, "customer_id")
    op.drop_table("customers")
