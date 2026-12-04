"""Areas are known by their area manager (owner, 2026-12-04): every screen shows the active area manager's name
for an area, and the stored area name only when the area has no manager. Imports still match the stored name."""
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Area, Role, User


def area_labels(db: Session) -> dict[int, str]:
    labels = {a.id: a.name for a in db.scalars(select(Area))}
    managed: set[int] = set()
    for aid, name in db.execute(select(User.area_id, User.name).where(
            User.role == Role.area_manager, User.is_active.is_(True), User.area_id.is_not(None)).order_by(User.id)):
        if aid in labels and aid not in managed:
            labels[aid] = name
            managed.add(aid)
    return labels
