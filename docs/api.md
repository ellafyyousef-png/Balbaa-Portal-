# Balbaa Portal API

All endpoints except `/auth/login` and `/health` need `Authorization: Bearer <token>`.

## POST /auth/login
Request: `{"employee_code": "100", "password": "..."}`
Response 200: `{"access_token": "...", "token_type": "bearer"}` (valid 12 hours)
Errors: 401 wrong code or password, 403 user inactive.

## GET /auth/me
Response 200:
```json
{"id": 1, "employee_code": "100", "name": "...", "role": "area_manager",
 "sector_id": null, "area_id": 2, "branch_id": null, "allowed_branch_ids": [5, 6, 7]}
```
Errors: 401 missing/invalid/expired token or inactive user.

Roles: `admin`, `top_management`, `owner` (all branches), `sector_manager`, `area_manager`,
`branch_manager`, `cosmetics_manager`, `supervisor` (scope from branch_id > area_id > sector_id).
