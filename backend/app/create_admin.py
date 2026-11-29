"""Create the first admin user: python -m app.create_admin <employee_code> <name>"""
import getpass
import sys

from app.db import SessionLocal
from app.models import Role, User
from app.security import hash_password


def main() -> None:
    if len(sys.argv) != 3:
        sys.exit("usage: python -m app.create_admin <employee_code> <name>")
    code, name = sys.argv[1], sys.argv[2]
    password = getpass.getpass("Password: ")
    with SessionLocal() as db:
        db.add(User(employee_code=code, name=name, password_hash=hash_password(password), role=Role.admin))
        db.commit()
    print(f"Admin {code} created.")


if __name__ == "__main__":
    main()
