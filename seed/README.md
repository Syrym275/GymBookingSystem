# Demo data (seed)

The demo data is **fictional**. It has two parts.

## 1. Sample data, loaded by `migrate`

When `python -m scripts.migrate` runs on an **empty** database it also loads the sample data from
[`backend/sql/task09_reference.sql`](../backend/sql/task09_reference.sql):

| Table | Rows |
| --- | --- |
| `members` | 8 (names, plans, membership end dates) |
| `trainers` | 4 (price per session, specialization) |
| `halls` | 3 (capacity, hourly rate) |
| `bookings` | 31 (completed, confirmed, pending, cancelled, expired, no-show) |
| `payments` | 29 |

It never touches a database that already has data.

## 2. Demo logins, created by `seed_demo_accounts.py`

The sample members and trainers have no logins. This script adds four, so a new person can try every role:

| Role | Email | Linked to |
| --- | --- | --- |
| Member | `demo.member@pulsegym.demo` | sample member 1 (Aruzhan Bekova, annual plan) |
| Trainer | `demo.trainer@pulsegym.demo` | sample trainer 1 (Aigerim Sadykova) |
| Receptionist | `demo.reception@pulsegym.demo` | none |
| Admin | `demo.admin@pulsegym.demo` | none (the database allows only one admin) |

All four use the demo password printed by the script (`Demo2026!`). It is for a local demo only.

Run it from the `backend/` folder, after `migrate`, with `DATABASE_URL` pointing at **your own local** database:

```powershell
cd backend
.\.venv\Scripts\python.exe ..\seed\seed_demo_accounts.py
```

```bash
cd backend
.venv/bin/python ../seed/seed_demo_accounts.py
```

The script refuses to run when `DATABASE_URL` points at another computer, so it cannot create these logins on the
shared Azure database. It is safe to run twice: accounts that exist are left unchanged.
