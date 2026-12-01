from sqlalchemy.orm import Session

from app.models import AdminLog, User


def log(db: Session, actor: User, kind: str, subject: str, detail: str | None = None) -> None:
    """Record one admin change and commit it."""
    db.add(AdminLog(actor_id=actor.id, kind=kind, subject=subject[:255], detail=detail[:255] if detail else None))
    db.commit()
