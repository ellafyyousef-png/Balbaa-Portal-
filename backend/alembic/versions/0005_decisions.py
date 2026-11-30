"""decisions taken by managers, for the decision engine

Revision ID: 0005
Revises: 0004
"""
import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "decisions",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("user_id", sa.Integer, sa.ForeignKey("users.id"), nullable=False, index=True),
        sa.Column("branch_id", sa.Integer, sa.ForeignKey("branches.id"), index=True),
        sa.Column("line", sa.String(20)),
        sa.Column("action", sa.String(30), nullable=False),
        sa.Column("note", sa.String(300)),
        sa.Column("decided_on", sa.Date, nullable=False, index=True),
        sa.Column("pace", sa.Numeric(7, 2)),
        sa.Column("gap_band", sa.String(10)),
        sa.Column("size_band", sa.String(10)),
        sa.Column("base_daily", sa.Numeric(14, 2)),
        sa.Column("outcome_daily", sa.Numeric(14, 2)),
        sa.Column("uplift", sa.Numeric(9, 4)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("decisions")
