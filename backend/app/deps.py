from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Role, User
from app.security import decode_token

bearer = HTTPBearer(auto_error=False)


def get_current_user(
    request: Request,
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    unauthorized = HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    if creds is None:
        raise unauthorized
    got = decode_token(creds.credentials)
    user = db.get(User, got[0]) if got else None
    if user is None or not user.is_active:
        raise unauthorized
    if got[1] is not None:  # an admin viewing as this user: read only, and only while the admin is still an active admin
        viewer = db.get(User, got[1])
        if viewer is None or not viewer.is_active or viewer.role != Role.admin:
            raise unauthorized
        if request.method != "GET":
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Viewing as another user is read only")
        request.state.viewer = viewer
    return user
