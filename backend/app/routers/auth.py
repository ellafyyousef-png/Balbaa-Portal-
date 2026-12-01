from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.models import User
from pydantic import BaseModel

from app.audit import log
from app.importers import MIN_PASSWORD
from app.schemas import LoginRequest, MeResponse, TokenResponse
from app.scope import allowed_branch_ids
from app.security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    user = db.scalar(select(User).where(User.employee_code == body.employee_code.strip()))
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong employee code or password")
    if not user.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "User is inactive")
    return TokenResponse(access_token=create_access_token(user.id))


@router.get("/me", response_model=MeResponse)
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> MeResponse:
    return MeResponse(
        id=user.id,
        employee_code=user.employee_code,
        name=user.name,
        role=user.role,
        sector_id=user.sector_id,
        area_id=user.area_id,
        branch_id=user.branch_id,
        allowed_branch_ids=allowed_branch_ids(db, user),
    )


class OwnPassword(BaseModel):
    current: str
    new: str


@router.put("/password", status_code=status.HTTP_204_NO_CONTENT)
def change_own_password(body: OwnPassword, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> None:
    """Change the signed-in user's own password. A "view as" token can't reach this (read-only)."""
    if not user.password_hash or not verify_password(body.current, user.password_hash):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Current password is wrong")
    if len(body.new) < MIN_PASSWORD:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Password shorter than {MIN_PASSWORD} characters")
    user.password_hash = hash_password(body.new)
    log(db, user, "mypw", user.name)
