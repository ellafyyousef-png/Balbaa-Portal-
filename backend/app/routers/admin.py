from fastapi import APIRouter, Depends, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.importers import SheetError, import_branches, import_sales
from app.models import Role, User

MAX_UPLOAD_BYTES = 50 * 1024 * 1024


def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != Role.admin:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admins only")
    return user


router = APIRouter(prefix="/admin/uploads", tags=["admin"])


async def _read(file: UploadFile) -> bytes:
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "File is larger than 50 MB")
    return content


@router.post("/branches")
async def upload_branches(file: UploadFile, db: Session = Depends(get_db), _: User = Depends(require_admin)) -> dict:
    try:
        return import_branches(db, await _read(file))
    except SheetError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc


@router.post("/sales")
async def upload_sales(file: UploadFile, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> dict:
    try:
        return import_sales(db, await _read(file), file.filename or "upload.xlsx", admin.id)
    except SheetError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc
