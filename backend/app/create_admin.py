"""Admin accounts from the server's command line.

  python -m app.create_admin <employee_code> <name>   create a new admin
  python -m app.create_admin --reset <employee_code>  set a new password for an existing admin (and switch it on)
"""
import getpass
import sys

from sqlalchemy import select

from app.db import SessionLocal
from app.importers import MIN_PASSWORD
from app.models import Role, User
from app.security import hash_password

USAGE = "usage: python -m app.create_admin <employee_code> <name>\n       python -m app.create_admin --reset <employee_code>"


def ask_password() -> str:
    pw = getpass.getpass("Password: ")
    if len(pw) < MIN_PASSWORD:
        sys.exit(f"Password must be at least {MIN_PASSWORD} characters.")
    if getpass.getpass("Repeat password: ") != pw:
        sys.exit("The two passwords don't match.")
    return pw


def main(argv: list[str]) -> None:
    if len(argv) == 2 and argv[0] == "--reset":
        with SessionLocal() as db:
            user = db.scalar(select(User).where(User.employee_code == argv[1]))
            if user is None or user.role != Role.admin:
                sys.exit(f"No admin with code {argv[1]}.")
            user.password_hash = hash_password(ask_password())
            user.is_active = True
            db.commit()
        print(f"New password set for admin {argv[1]}.")
        return
    if len(argv) != 2 or argv[0].startswith("-"):
        sys.exit(USAGE)
    code, name = argv
    with SessionLocal() as db:
        if db.scalar(select(User).where(User.employee_code == code)):
            sys.exit(f"Code {code} is already used. To reset an admin's password use --reset.")
        db.add(User(employee_code=code, name=name, password_hash=hash_password(ask_password()), role=Role.admin))
        db.commit()
    print(f"Admin {code} created.")


if __name__ == "__main__":
    main(sys.argv[1:])
