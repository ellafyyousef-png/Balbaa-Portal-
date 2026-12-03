"""branch moves: which area a branch belonged to from which date

Revision ID: 0010
Revises: 0009
"""
import sqlalchemy as sa
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "branch_moves",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("branch_id", sa.Integer, sa.ForeignKey("branches.id"), nullable=False, index=True),
        sa.Column("from_area_id", sa.Integer, sa.ForeignKey("areas.id"), nullable=False),
        sa.Column("to_area_id", sa.Integer, sa.ForeignKey("areas.id"), nullable=False),
        sa.Column("start", sa.Date),
        sa.Column("at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("branch_moves")
