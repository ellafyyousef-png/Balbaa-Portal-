from pydantic import BaseModel

from app.models import Role


class LoginRequest(BaseModel):
    employee_code: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class MeResponse(BaseModel):
    id: int
    employee_code: str
    name: str
    role: Role
    sector_id: int | None
    area_id: int | None
    branch_id: int | None
    allowed_branch_ids: list[int]
