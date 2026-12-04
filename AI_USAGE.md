# AI usage

This file says which AI tools our team used, for what, and what we checked or changed. It follows the rules from our
Responsible-AI lecture: verify before you trust, protect your data, learn instead of copying, and be honest about
what the AI did.

**Rules for the whole team**

* No real password, database connection string or API key is committed to this repository: `.env` files are ignored
  by Git and only `.env.example` files with placeholders are committed.
* Member 24B031832 gave no password, connection string or key to an AI tool; the AI work on the code used a local
  test database with fictional data. Every other member should add one sentence to their own section saying what
  data their AI tool could see.
* Each member is responsible for every line they commit, whether or not an AI helped write it.
* Every member commits from their own GitHub account.
* Each member writes (and can explain) their own section below.

## 24B031832 (GitHub: Syrym275)

**Tool:** Claude Code (Anthropic), in one long chat session, November to December 2026.

| Used for | What I checked or changed |
| --- | --- |
| The first React + TypeScript front end for the four roles (4 Nov) with a mock API that follows our database tables; the trainer area (12 Nov); the admin area, the Delete button and the trainer-application queue (19 Nov). | I ran the front end on my own computer and looked at the pages. Problems found and fixed: a blank page when the backend does not answer (the app now shows a message after 3 seconds; we checked this in a simulation with a stuck backend, not on a real failing server) and a build failure in the demo sign-up code. |
| Hall + trainer booking (26 Nov): front end, plus a small backend change (`backend/sql/combined_booking.sql`, `bookings.py`) so that one booking can hold a hall and a trainer. | Ran the new backend tests and browser runs against a real local PostgreSQL 16 database: the same trainer or hall cannot be booked twice, and a combined booking blocks both. I asked for the backend change to be small and separate so that it would not conflict with my teammates' work. |
| The 2-hour cancellation rule (30 Nov), on the server and on the screen. | Tests for refusing a late cancel (`test_cancellation_rule.py`), and a check in the browser that the button is disabled. A stale page (opened before the 2-hour limit) is still refused by the server. |
| Merging my teammates' branches and fixing conflicts (PR #7: i18n files, My bookings page). | I decided what goes to GitHub and merged the pull requests myself. After the merge I re-ran the tests and the build. |
| Fixing three outdated backend tests (4 Dec). | No application code changed; all 221 tests pass. |
| This end-term package: README, `docs/`, the seed script, the diagrams, the reports. | The ER diagram is drawn from the real database schema; the numbers (15 tables, 16 foreign keys, 221 tests) were counted from the repository and a real run. The competitor facts come from the public pages listed in `docs/competitor-analysis.md`; I could not open all of them directly, so please check them before relying on them. |

**Where the AI was wrong, and what we did.** A browser-test helper marked accounts as verified using the wrong
column (the timestamp `email_verified_at` instead of the boolean `email_verified` that the app checks), so the test
accounts were not really verified; a browser test gave a false result because React ignores clicks on a disabled
button, so the test was rewritten; the AI first said that only two SQL
statements build text with f-strings, which was wrong (about fifteen places do, all with constants, not user input),
so the statement was corrected to "spot-checked, not a full audit"; and the first claim that the blank-page fix
worked was only checked in a simulation, so we wrote it that way in our reports.

**Commits.** My commits are made with my own GitHub account. The first front-end commit (`36f2659`, 4 Nov) was
made with an AI co-author line; later commits have none.

## 24B031836 (GitHub: keneskhqn)

**Tools:** GitHub Copilot (code suggestions in the editor) and Claude Code (Anthropic). *Written from this member's
individual end-term report; the member should check and edit it.*

| Used for | What I checked or changed |
| --- | --- |
| Secure sessions and trainer availability (15 Nov): Copilot suggested code while I wrote it. Commit `5bd7dc0` lists GitHub Copilot as a co-author. | I read and understood every SQL query before keeping it, and checked the code with tests (`test_api.py`, `test_trainer_availability.py`). |
| Reviewing the project and planning the tasks for the next week with Claude Code. It pointed out that my email-only sign-in lockout lets anyone lock another person's account and has no limit per IP address. | I chose what to build, decided the limits (20 attempts per IP address, a freeze of 7 to 21 days, freezes per plan), wrote the code and the tests. |
| A list of edge cases for the sign-in lockout and the membership freeze tests (Claude Code). | I kept only the cases that match our rules and wrote the tests against our real SQL and error messages (`test_login_lockout.py`, `test_login_ip_lockout.py`, `test_membership_freeze.py`). |

## 24B031751 (GitHub: beq-sus)

**Tool:** Claude Code (Anthropic). *Written from this member's individual end-term report; the member should check and
edit it.*

| Used for | What I checked or changed |
| --- | --- |
| Email verification and password reset: code for one-time tokens, the emails and the new pages. | Checked that only a hash of the token is stored, that links expire and work once; wrote `test_password_reset.py`. |
| Admin area and audit log: backend endpoints and the changes that connect the admin pages to real data. | Opened every admin page with real data, created the admin with `create_admin.py`, wrote `test_admin.py`. |
| Slow pages after moving to Azure: possible causes and a first version of the connection pool. | Confirmed the cause myself, fixed the tests that broke, set the pool size through `.env`. |
| Group sessions: a plan, the SQL migration, the endpoints, the dialog and the translations. | Ran the migration on a temporary local database first, added the row lock, fixed a failing access-control test. |
| My bookings page: the idea of moving the row buttons into one menu. | Kept Pay as its own button, renamed "Slip" to "Info" in all three languages. |

## 24B031840 (GitHub: nursultanO6)

**Tool:** Codex (OpenAI). *Written from this member's individual end-term report; the member should check and edit it.*

| Used for | What I checked or changed |
| --- | --- |
| Automatic screening of trainer applications: Codex helped write the rules in `trainer_screening.py` (e-mail verified, name and specialization length, price within a limit) and connect them to the admin applications list in `admin.py`. | Checked that an application that fails a rule stays in the admin queue for a human decision. The price limits are set in `.env`. |
| The booking waitlist: Codex helped write the `booking_waitlist` table, `notify_available_waitlist` and the notification e-mail in `waitlist.py`. | Wrote 5 automated tests (`test_waitlist.py`) and tested it by hand with two member accounts: the second member joined the waitlist, the first cancelled, the second was notified and could book the slot. |
| A review of `expire_pending_bookings()` in `booking_hold.sql`. | I did not apply the suggestions, because the function already worked in my manual tests. |

## 24B031959 (GitHub: Batyrzhan-Orunbay)

**Tools:** Claude (chat) and Claude Code (in VS Code). *Written from this member's individual end-term report; the
member should check and edit it.*

| Used for | What I checked or changed |
| --- | --- |
| Landing page (contacts, trainer cards, map) and the FAQ section: ideas, a first version of the code, an FAQ drafted from the real rules of the site. | Decided what to add, checked the answers and the three languages in the browser, asked for the map background to follow the dark and light theme. |
| The RU / KZ / EN language switch and the drawn trainer portraits: ways to build a multi-language site, a first version of the i18n module and the dictionaries. | The idea was mine. I chose to translate the whole site and to draw portraits (we have no rights to real photos), tested every page in three languages, and merged my version with my teammates' new pages. |
| 10 basic backend tests and 10 admin tests: Claude helped to find risky places and drafted the tests; Claude Code read the real admin code. | Chose what to test, ran the tests. Test 6 failed (500 instead of 422 for a hall name made only of spaces); I checked that the bug was in the code, not in the test, and fixed it with the `required()` helper in `admin.py`. |
| Running the backend and PostgreSQL on a MacBook; Git explanations. | Installed everything, set `DATABASE_URL`, tested register, verify e-mail, book, pay and cancel myself. All commits and pushes are mine. |
| Front-end tests (20 Vitest tests) and their report. | They ran only on my computer and are **not** in the repository. |

**Problem found and fixed:** the first run of the Vitest tests failed because of a localStorage problem on Node 25; I sent
the error back and fixed the test setup myself.
