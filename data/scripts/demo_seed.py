"""Fill a demo database with invented data so the portal can be shown end to end. Never point it at the real database.

Loads the invented branches, targets and sales sheets (from simulate_decision_engine.py --invoices), adds demo
users, and stores the simulation's measured decisions so the engine starts with a year of (invented) learning.

    DATABASE_URL=sqlite:///demo.db python data/scripts/demo_seed.py /path/to/folder-with-invented-sheets
"""
import datetime as dt
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "data" / "scripts"))

from sqlalchemy import select  # noqa: E402

from app.db import Base, SessionLocal, engine  # noqa: E402
from app.importers import import_branches, import_sales, import_targets  # noqa: E402
from app.models import Branch, Decision, Role, User  # noqa: E402
from app.security import hash_password  # noqa: E402
import simulate_decision_engine as sim  # noqa: E402

DEMO_USERS = [("1", "مسؤول النظام", Role.admin), ("100", "د. أيمن", Role.owner)]


def main(folder: Path) -> None:
    if "sqlite" not in str(engine.url) and "demo" not in str(engine.url):
        sys.exit("Refusing to seed a database that does not look like a demo one.")
    Base.metadata.create_all(engine)
    db = SessionLocal()
    for code, name, role in DEMO_USERS:
        if not db.scalar(select(User).where(User.employee_code == code)):
            db.add(User(employee_code=code, name=name, password_hash=hash_password("demo1234"), role=role, is_active=True))
    db.commit()
    print(import_branches(db, (folder / "branches_invented.xlsx").read_bytes()))
    print(import_targets(db, (folder / "targets_invented.xlsx").read_bytes()))
    r = import_sales(db, (folder / "sales_invented_14days.xlsx").read_bytes(), "sales_invented_14days.xlsx", None)
    print({k: v for k, v in r.items() if not isinstance(v, (list, dict))})

    obs, log = sim.main([])
    branches = {b.name: b.id for b in db.scalars(select(Branch))}
    owner = db.scalar(select(User).where(User.employee_code == "100"))
    rnd = random.Random(1)
    start = dt.date(2025, 12, 29)
    for o, row in zip(obs, log):
        bid = branches.get(f"فرع تجريبي {row[2] + 1:02d}")
        day = start + dt.timedelta(days=rnd.randrange(0, 320))
        db.add(Decision(user_id=owner.id, branch_id=bid, line=o.line, action=o.action, decided_on=day, gap_band=o.gap,
                        size_band=o.size, base_daily=1000, outcome_daily=round(1000 * (1 + o.uplift), 2), uplift=round(o.uplift, 4)))
    db.commit()
    print(f"stored {len(obs)} measured decisions")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
