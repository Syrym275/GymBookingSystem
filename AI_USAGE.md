# AI usage

This file says which AI tools our team used, for what, and what we checked or changed. It follows the rules from our
Responsible-AI lecture: verify before you trust, protect your data, learn instead of copying, and be honest about
what the AI did.

**Rules for the whole team**

* No passwords, database connection strings or API keys were given to an AI tool. AI work on the code used a local
  test database with fictional data.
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

*To be completed by this member before submission.* What the history shows: commit `5bd7dc0` ("Add secure sessions and
trainer availability", 15 Nov) lists GitHub Copilot as a co-author. Please write which AI tools you used, for what,
and what you checked or changed.

## 24B031751 (GitHub: beq-sus)

*To be completed by this member before submission.*

## 24B031840 (GitHub: nursultanO6)

*To be completed by this member before submission.*

## 24B031959 (GitHub: Batyrzhan-Orunbay)

*To be completed by this member before submission.*
