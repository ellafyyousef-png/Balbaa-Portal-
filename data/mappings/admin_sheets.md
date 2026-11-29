# Admin sheets

The admin uploads these sheets. Header row 1, one sheet per file. Fake samples in `data/samples/*_fake.xlsx`
(built by `data/scripts/make_admin_samples.py`).

## Branches (`branches_fake.xlsx`): the whole structure
| Column | Field | Notes |
|---|---|---|
| كود الفرع | branches.code | unique, text |
| اسم الفرع | branches.name | must match the branch name in sales exports |
| المنطقة | areas.name | created if new |
| القطاع | sectors.name | created if new |

## Users (`users_fake.xlsx`)
| Column | Field | Notes |
|---|---|---|
| كود الموظف | users.employee_code | unique, digits only |
| الاسم | users.name | |
| الدور | users.role | see role values below |
| النطاق | sector / area / branch name | empty for roles that see everything |
| كلمة المرور | users.password_hash | plain text in the sheet; hashed with bcrypt on upload, plain text never stored. No SMS. |

Role values: مسؤول النظام=admin, المالك=owner, الإدارة العليا=top_management, مدير قطاع=sector_manager,
مدير منطقة=area_manager, مدير فرع=branch_manager, مدير التجميل=cosmetics_manager, سوبرفايزر تجميل=supervisor.

## Beauty sellers (`beauty_sellers_fake.xlsx`)
| Column | Field | Notes |
|---|---|---|
| كود البائع | beauty_sellers.code | unique |
| اسم البائع | beauty_sellers.name | |
| كود الفرع | beauty_sellers.branch_code | must exist in the branches sheet |

Shifts are not tracked (owner, 2026-11-30).

## Beauty roles (owner, 2026-11-30)
- مدير التجميل sees beauty (cosmetics) sales of all branches; النطاق empty.
- سوبرفايزر تجميل works like an area manager: النطاق = an area name, sees only that area's beauty sales.
- Sales sheets have no seller code: sellers are matched to beauty sellers by name.
