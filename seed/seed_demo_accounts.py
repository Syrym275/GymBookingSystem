"""Create demo logins for a LOCAL database, so a new person can sign in and try every role.

The demo data itself (members, trainers, halls, bookings, payments) is loaded by
`python -m scripts.migrate` into an empty database (backend/sql/task09_reference.sql).
That data has no logins. This script adds four demo logins on top of it:

    member        demo.member@pulsegym.demo        (linked to sample member 1)
    trainer       demo.trainer@pulsegym.demo       (linked to sample trainer 1)
    receptionist  demo.reception@pulsegym.demo
    admin         demo.admin@pulsegym.demo         (there can be only one admin)

Run it from the backend/ folder, after migrate, with DATABASE_URL pointing at your own
local database:

    python ../seed/seed_demo_accounts.py

The demo password is the same for all four and is printed at the end. It is for local
demo use only. The script refuses to run against any database that is not on this
computer, so it can never create these logins on the shared Azure database.
It is safe to run more than once: accounts that exist are left unchanged.
"""

import os
import sys
from pathlib import Path

import psycopg
from psycopg.conninfo import conninfo_to_dict

# Make the backend package importable when the script is started from backend/.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from app.auth import hash_password  # noqa: E402

DEMO_PASSWORD = "Demo2026!"  # demo only; meets the password rules (8+ characters, a capital, a symbol)

ACCOUNTS = [
    # (role, email, name)
    ("admin", "demo.admin@pulsegym.demo", "Demo Admin"),
    ("receptionist", "demo.reception@pulsegym.demo", "Demo Receptionist"),
    ("trainer", "demo.trainer@pulsegym.demo", None),  # name comes from the linked trainer row
    ("member", "demo.member@pulsegym.demo", None),  # name comes from the linked member row
]


def is_local(url: str) -> bool:
    host = conninfo_to_dict(url).get("host")
    return host in (None, "", "localhost", "127.0.0.1", "::1") or str(host).startswith("/")


def first_unlinked(connection: psycopg.Connection, table: str, key: str) -> int | None:
    row = connection.execute(
        f"SELECT t.{key} FROM {table} t "  # table and key are fixed strings from this file
        f"WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.{key} = t.{key}) ORDER BY t.{key} LIMIT 1"
    ).fetchone()
    return row[0] if row else None


def main() -> int:
    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("[seed] DATABASE_URL is not set. Point it at your LOCAL database first (see README).")
    if not is_local(url):
        sys.exit("[seed] DATABASE_URL does not point at this computer. These demo logins are for a local "
                 "database only, so nothing was changed.")

    password_hash = hash_password(DEMO_PASSWORD)
    with psycopg.connect(url) as connection:
        if not connection.execute("SELECT to_regclass('public.users')").fetchone()[0]:
            sys.exit("[seed] The database has no users table. Run: python -m scripts.migrate")

        for role, email, name in ACCOUNTS:
            if connection.execute("SELECT 1 FROM users WHERE LOWER(email) = %s", (email,)).fetchone():
                print(f"[seed] {role:<12} {email}: already exists, left unchanged.")
                continue
            if role == "admin" and connection.execute("SELECT email FROM users WHERE role = 'admin'").fetchone():
                print(f"[seed] {role:<12} {email}: skipped, this database already has an admin (only one is allowed).")
                continue

            member_id = trainer_id = None
            if role == "member":
                member_id = first_unlinked(connection, "members", "member_id")
                if member_id is None:
                    print(f"[seed] {role:<12} {email}: skipped, every sample member already has a login.")
                    continue
            if role == "trainer":
                trainer_id = first_unlinked(connection, "trainers", "trainer_id")
                if trainer_id is None:
                    print(f"[seed] {role:<12} {email}: skipped, every sample trainer already has a login.")
                    continue

            connection.execute(
                """
                INSERT INTO users (email, password_hash, role, full_name, member_id, trainer_id,
                                   email_verified, email_verified_at)
                VALUES (%s, %s, %s, %s, %s, %s, TRUE, CURRENT_TIMESTAMP)
                """,
                (email, password_hash, role, name, member_id, trainer_id),
            )
            print(f"[seed] {role:<12} {email}: created.")

    print()
    print(f"[seed] Demo password for these logins: {DEMO_PASSWORD}  (local demo only)")
    print("[seed] Sign in at http://localhost:5173/login")
    return 0


if __name__ == "__main__":
    sys.exit(main())
