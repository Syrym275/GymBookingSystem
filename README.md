# Gym Booking System (PulseGym)

| | |
| --- | --- |
| Lecture day and time | Friday 9:00–12:00 |
| Group number and name | Group 8 |
| Team number | 8 |
| Project name | Gym Booking System (PulseGym) |

## Team

| Student ID | GitHub username | My contribution |
| --- | --- | --- |
| 24B031832 | Syrym275 | First React/TypeScript front end for all four roles; trainer area; admin area and the trainer-application queue; hall + trainer booking; 2-hour cancellation rule; merging branches; README, docs, diagrams and demo seed for the end-term. |
| 24B031751 | beq-sus | Email verification and email-domain check; trainer registration; password reset; Azure PostgreSQL setup; single admin account, trainer approval and audit log; group sessions; trainer emails; faster pages on Azure. |
| 24B031840 | nursultanO6 | PostgreSQL login and registration; payment timer and slot hold; receptionist booking integration; trainer double-booking fix (exclusion constraint) and attendance rules; cancelling paid bookings; automated trainer screening; waitlist notifications. |
| 24B031959 | Batyrzhan-Orunbay | Landing page (contacts, trainer cards, map) and FAQ; RU/KZ/EN language switch and trainer portraits; 20 backend tests (10 basic, 10 admin) and a fix for names made of spaces; macOS start script. |
| 24B031836 | keneskhqn | Backend scaffold (FastAPI, SQL schema, first tests); bookings, payments and trainers on PostgreSQL; secure sessions and role access checks; password change and strong-password rules; sign-in lockout per email and per IP address; membership freeze. |

## What the system does

Members book personal training sessions or rent halls, pay, and get a confirmation. Gym staff run the gym from their own areas.

* **Member:** register and verify email; book a **trainer**, a **hall**, or a **hall with a free trainer**; pay within a 15-minute hold; cancel up to 2 hours before the start; join a waitlist or a group session; freeze the membership.
* **Trainer:** schedule, clients, history, statistics, availability, attendance.
* **Receptionist:** today's sessions, unpaid bookings, member lookup, create a booking for a member.
* **Admin:** bookings, payments, trainers (approve or reject sign-ups), halls, members, reports, staff accounts, audit log.

The database refuses to book the same trainer, hall or member twice for overlapping times.

## Quick start (local database, no Azure needed)

You need: **Node.js 18+**, **Python 3.12+** and a local **PostgreSQL 16** (13 or newer works; the `btree_gist` extension that ships with PostgreSQL is used).
Tested on Linux with PostgreSQL 16.15, Python 3.13 and Node 22. Use your own local PostgreSQL password where it says `YOUR_LOCAL_PASSWORD`.

**1. Create an empty database**

```bash
psql -U postgres -c "CREATE DATABASE pulsegym"
```

**2. Backend: install, create tables and demo data, add demo logins, start**

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
export DATABASE_URL="postgresql://postgres:YOUR_LOCAL_PASSWORD@127.0.0.1:5432/pulsegym"
.venv/bin/python -m scripts.migrate
.venv/bin/python ../seed/seed_demo_accounts.py
.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

On Windows PowerShell use `python -m venv .venv`, `.\.venv\Scripts\python.exe` and `$env:DATABASE_URL = "..."` instead (see the detailed steps below).

**3. Frontend (second terminal)**

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173/login>. Sign in with a demo login (the password is printed by the seed script):

| Role | Email | Password |
| --- | --- | --- |
| Member | `demo.member@pulsegym.demo` | `Demo2026!` |
| Trainer | `demo.trainer@pulsegym.demo` | `Demo2026!` |
| Receptionist | `demo.reception@pulsegym.demo` | `Demo2026!` |
| Admin | `demo.admin@pulsegym.demo` | `Demo2026!` |

Without SMTP settings the backend prints e-mails (the verification link, trainer notices) in its own terminal instead of sending them, so a newly registered account gets its verification link there. The four demo logins are already verified.

These are demo accounts for a local database only. The seed script refuses to run against a database on another computer. More about the demo data: [`seed/README.md`](seed/README.md).

Run the automated tests (no database needed, they use mocks): `cd backend`, `.venv/bin/pip install -r requirements-dev.txt`, `.venv/bin/python -m unittest discover -s tests`. All 221 pass.

## Status of the 4 demo components

| Component | Status | What is done | Code |
| --- | --- | --- | --- |
| 5 or more functions | Works | Register with email verification; book a trainer, a hall, or both; pay with a 15-minute hold; cancel with the 2-hour rule; waitlist; group sessions; membership freeze; trainer schedule, statistics and availability; reception tools; admin tools. | [`BookSession.tsx`](frontend/src/pages/member/BookSession.tsx), [`bookings.py`](backend/app/bookings.py), [`payments.py`](backend/app/payments.py) |
| Multi-language | Works | Russian, Kazakh and English (993 texts each); switch on every page. Error messages sent by the server are English only. | [`i18n/`](frontend/src/i18n) |
| Search | Works | Admin: bookings (member, phone, BK number), members, audit log; reception: member lookup; trainer: clients. | [`admin/Bookings.tsx`](frontend/src/pages/admin/Bookings.tsx), [`reception/MemberLookup.tsx`](frontend/src/pages/reception/MemberLookup.tsx) |
| Admin panel | Works | Overview, bookings, payments, trainers (approve sign-ups), halls, members, reports, staff accounts, audit log. Known limits: one shared admin login, no two-factor sign-in. | [`pages/admin/`](frontend/src/pages/admin), [`admin.py`](backend/app/admin.py) |

Screenshots are in [`docs/screenshots/`](docs/screenshots).

## Project layout

There is no folder named `src/`. The source code is in two folders: [`frontend/`](frontend) (the web app) and [`backend/`](backend) (the API, the database scripts and the tests).

| Folder or file | What it is |
| --- | --- |
| `frontend/` | The web app (React, TypeScript, Vite). This is the front-end part of the source code. |
| `backend/` | The API (FastAPI, `backend/app`), SQL migrations (`backend/sql`) and tests (`backend/tests`). This is the back-end part of the source code. |
| `seed/` | Demo logins and notes on the demo data ([`seed/README.md`](seed/README.md)). |
| `docs/` | Aim and objectives, competitor analysis, SWOT, use-case diagram, ER diagram, architecture diagram, screenshots. |
| `AI_USAGE.md` | Which AI tools we used and what we checked. |
| `.env.example`, `backend/.env.example` | Names of the environment variables. No real values. |

Documents: [aim and objectives](docs/aim-and-objectives.md), [competitor analysis](docs/competitor-analysis.md), [SWOT](docs/swot.md), [use-case diagram](docs/use-case-diagram.md), [ER diagram](docs/er-diagram.md), [architecture diagram](docs/architecture-diagram.png).

---

# Detailed setup with the shared Azure database (team)

The commands below are for Windows PowerShell, starting in the project folder. The team works on one shared PostgreSQL database on Azure. If you only want to try the system, use the quick start above.

**You need:** Node.js 18+, Python 3.12+, and the database connection string (ask the team).

## 1. Database connection string

```
postgresql://ADMIN_USER:PASSWORD@YOURSERVER.postgres.database.azure.com:5432/pulsegym?sslmode=require
```

- Your PC's IP must be added in Azure → server → **Networking** → **Add current client IP address** → **Save**.
- Never commit this string. It contains the password.

**Setting up a new Azure server?** In **Server parameters**, add `BTREE_GIST` to `azure.extensions`. In **Networking**, add your IP. Under **Databases**, create `pulsegym`.

## 2. First-time setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:DATABASE_URL = "YOUR_CONNECTION_STRING"
.\.venv\Scripts\python.exe -m scripts.migrate
```

```powershell
cd ..\frontend
npm.cmd install
```

The `migrate` command creates or updates the tables. It never deletes data. **Run it again after every `git pull`.** On the shared database, one person running it is enough. Until someone does, sign-in fails with `column u.full_name does not exist`.

## 3. Run the app

**Terminal 1 (backend):**

```powershell
cd backend
$env:DATABASE_URL = "YOUR_CONNECTION_STRING"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

**Terminal 2 (frontend):**

```powershell
cd frontend
npm.cmd run dev
```

Open http://localhost:5173. To check that the backend works, open http://127.0.0.1:8000/trainers. It should list trainers.

**Tip:** to stop retyping `DATABASE_URL`, create `backend/start-dev.ps1` with the `$env:DATABASE_URL = ...` and `uvicorn` lines from terminal 1, then start the backend with `.\start-dev.ps1`. Git ignores that file, so your password stays private.

## 4. Use the app

1. **Register** at http://localhost:5173/register. Use a real email domain, a phone like `+77011234567`, and a password like `Secret12!` (8+ characters, 1 capital, 1 symbol).
2. **Verify your email.** Without mail settings, the link is printed in terminal 1. Copy it into the browser. You can't book until the email is verified.
3. **Log in, book and pay.**

On the shared database the demo login buttons do not work: create a real account. (On a local database you can use the demo logins from the quick start.)

## 5. The admin account

There is exactly **one** admin login. The database enforces this, so a second admin can't be created. Because everyone shares the Azure database, the admin is created **once**, by one person, and the team signs in with that same account.

Check whether it already exists (this changes nothing):

```powershell
cd backend
$env:DATABASE_URL = "YOUR_CONNECTION_STRING"
.\.venv\Scripts\python.exe -m scripts.create_admin --show
```

- **It already exists:** ask the teammate who created it for the email and password.
- **There is none yet:** run `.\.venv\Scripts\python.exe -m scripts.create_admin`. It asks for an email, a name and a password (8+ characters, 1 capital, 1 symbol). If an admin already exists, it stops and changes nothing.
- **Password lost:** run `.\.venv\Scripts\python.exe -m scripts.create_admin --reset-password`.

Sign in at http://localhost:5173/login with the admin email. The admin area covers everything:

| Page | What the admin does there |
| --- | --- |
| Overview | This week's bookings, revenue, no-show rate, and a to-do list (pending trainers, unpaid bookings, expiring memberships) |
| Trainers | **Approve or reject trainer sign-ups** (no more pgAdmin queries), add, edit, deactivate, delete never-booked trainers |
| Halls | Add, edit, deactivate, delete never-booked halls |
| Members | All member data, change a plan, extend a membership |
| Bookings, Payments | Every booking and payment attempt, change a booking's status (cancelling a paid booking refunds it) |
| Reports | Popular trainers and hours, unpaid bookings |
| Staff accounts | Create receptionist logins (and logins for trainer profiles) with a first password, deactivate accounts |
| Audit log | Who did what and when: sign-ins, failed sign-ins, sign-ups, every admin change |

A trainer who signs up stays hidden from members until the admin approves them on the **Trainers** page.

## Sending real emails (optional)

Set these in terminal 1 before starting uvicorn. For Gmail, use an [app password](https://myaccount.google.com/apppasswords), not your normal password:

```powershell
$env:SMTP_HOST = "smtp.gmail.com"
$env:SMTP_PORT = "587"
$env:SMTP_USER = "your.address@gmail.com"
$env:SMTP_PASSWORD = "your16letterapppassword"
$env:EMAIL_FROM = "PulseGym <your.address@gmail.com>"
```

All settings are listed in `backend/.env.example`.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `/trainers` says `catalogue is temporarily unavailable` | The backend can't reach the database. Check the errors below. |
| `timeout expired` | Add your IP in Azure → **Networking**. |
| `database "..." does not exist` | Wrong database name at the end of `DATABASE_URL`. |
| `password authentication failed` | Wrong password. If it contains `@ : / # ?`, URL-encode them (`@` becomes `%40`). |
| `column ... does not exist` or `relation ... does not exist` | Run `.\.venv\Scripts\python.exe -m scripts.migrate`. |
| `btree_gist is not allow-listed` | Azure → **Server parameters** → `azure.extensions` → tick `BTREE_GIST`, then run migrate again. |
| Login shows a JSON error | The backend isn't running, or `DATABASE_URL` isn't set in its terminal. |
| `npm.ps1 cannot be loaded` | Use `npm.cmd` instead of `npm`. |

To see the exact database error, run this in the backend terminal:

```powershell
.\.venv\Scripts\python.exe -c "import os, psycopg; print(psycopg.connect(os.environ['DATABASE_URL'], connect_timeout=15).execute('SELECT count(*) FROM trainers').fetchone())"
```

## Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m unittest discover -s tests
```
