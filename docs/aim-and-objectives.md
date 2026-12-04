# Aim and objectives

## Problem and users

A gym sells personal-training sessions with its trainers and rents out its halls. When trainers and halls are
booked through separate calendars, chats and phone calls, two members can be confirmed for the same trainer or
the same hall at the same time. This leads to refunds, angry members and lost trust (our Lab 04 problem statement).
The people affected are the **members** who book, the **trainers** who teach, the **receptionists** who run the
front desk, and the **admin/manager** who runs the gym.

## Aim

Build a web system where gym members can book a trainer, a hall, or both, pay for it, and where trainers,
reception and the admin can run those bookings, so that **no trainer, hall or member is ever booked twice for the
same time**.

## Objectives

Each objective can be checked. The last column says how.

| # | Objective | How it is checked |
| --- | --- | --- |
| 1 | The database rejects a second active booking of the same trainer, the same hall, or the same member for an overlapping time. | Three exclusion constraints (`excl_trainer_no_overlap`, `excl_hall_no_overlap`, `excl_member_no_overlap` in `backend/sql/`); tests in `backend/tests/`; in the browser a second member cannot book a slot that is held. |
| 2 | A member can finish the whole journey: register, verify email, book a trainer, a hall, or a hall with a trainer, pay within a 15-minute hold, get a confirmation, and cancel up to 2 hours before the start. | Run the journey on the real backend (see the screenshots in [`docs/screenshots/`](screenshots/)); `backend/tests/test_combined_booking.py` and `test_cancellation_rule.py`. |
| 3 | Four role-based areas (member, trainer, receptionist, admin); each role sees and changes only what it needs. | `backend/tests/test_access_control.py`; the phone number of a member is never sent to trainers. |
| 4 | The interface is available in Russian, Kazakh and English. | `frontend/src/i18n/{en,ru,kz}.ts` have the same 993 keys; the language can be switched on every page. |
| 5 | Accounts and data are protected: hashed passwords, a sign-in lockout per email and per IP address, email verification, and an audit log of admin actions. | `backend/tests/` (221 automated tests, all passing); the admin **Audit log** page. |

Out of scope for the prototype (and listed as open items in the report): a real payment gateway, two-factor
sign-in, and a load test with 300 users.
