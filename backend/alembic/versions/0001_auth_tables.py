"""auth tables: sectors, areas, branches, users

Revision ID: 0001
Revises:
"""
import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

ROLES = (
    "admin", "top_management", "owner", "sector_manager", "area_manager",
    "branch_manager", "cosmetics_manager", "supervisor",
)


def upgrade() -> None:
    op.create_table(
        "sectors",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("name", sa.String(100), nullable=False, unique=True),
    )
    op.create_table(
        "areas",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("name", sa.String(100), nullable=False, unique=True),
        sa.Column("sector_id", sa.Integer, sa.ForeignKey("sectors.id"), nullable=False),
    )
    op.create_table(
        "branches",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("name", sa.String(100), nullable=False, unique=True),
        sa.Column("area_id", sa.Integer, sa.ForeignKey("areas.id"), nullable=False),
    )
    op.create_table(
        "users",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("employee_code", sa.String(50), nullable=False, unique=True, index=True),
        sa.Column("name", sa.String(150), nullable=False),
        sa.Column("password_hash", sa.String(100), nullable=False),
        sa.Column("role", sa.Enum(*ROLES, name="user_role"), nullable=False),
        sa.Column("is_active", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("sector_id", sa.Integer, sa.ForeignKey("sectors.id")),
        sa.Column("area_id", sa.Integer, sa.ForeignKey("areas.id")),
        sa.Column("branch_id", sa.Integer, sa.ForeignKey("branches.id")),
    )


def downgrade() -> None:
    op.drop_table("users")
    op.drop_table("branches")
    op.drop_table("areas")
    op.drop_table("sectors")
    sa.Enum(name="user_role").drop(op.get_bind(), checkfirst=True)
