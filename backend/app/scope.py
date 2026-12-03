from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import GLOBAL_ROLES, Area, Branch, Role, User


def allowed_branch_ids(db: Session, user: User) -> list[int]:
    """Branch ids this user may see. Every data endpoint filters by this."""
    query = select(Branch.id)
    if user.role in GLOBAL_ROLES or user.role == Role.cosmetics_manager:
        pass  # the beauty manager sees beauty sales of every branch
    elif user.branch_id is not None:
        query = query.where(Branch.id == user.branch_id)
    elif user.area_id is not None:
        query = query.where(Branch.area_id == user.area_id)
    elif user.sector_id is not None:
        query = query.join(Area).where(Area.sector_id == user.sector_id)
    else:
        return []
    return sorted(db.scalars(query).all())
