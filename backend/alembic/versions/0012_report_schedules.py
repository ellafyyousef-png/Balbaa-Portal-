"""report schedules: ready-made reports made automatically into the user's recent files

Revision ID: 0012
Revises: 0011
"""
import sqlalchemy as sa
from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "report_schedules",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("user_id", sa.Integer, sa.ForeignKey("users.id"), nullable=False, index=True),
        sa.Column("report", sa.String(20), nullable=False),
        sa.Column("since", sa.Date, nullable=False),
        sa.Column("last_run", sa.Date, nullable=True),
        sa.UniqueConstraint("user_id", "report"),
    )


def downgrade() -> None:
    op.drop_table("report_schedules")
