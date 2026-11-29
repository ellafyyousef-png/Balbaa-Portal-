import enum

from sqlalchemy import Boolean, Enum, ForeignKey, String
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
