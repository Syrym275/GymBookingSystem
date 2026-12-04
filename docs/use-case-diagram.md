# Use-case diagram

![Use-case diagram](use-case-diagram.png)

The editable source is [`use-case-diagram.svg`](use-case-diagram.svg). There are **4 actors** (each is a login role)
and **21 use cases**. Every use case is a screen or action that exists in the code.

| Actor | Use case | Where it is in the code |
| --- | --- | --- |
| Member | Register and verify email | `frontend/src/pages/Register.tsx`, `backend/app/auth.py`, `backend/app/verification.py` |
| Member | Book a trainer, a hall, or both | `frontend/src/pages/member/BookSession.tsx`, `backend/app/bookings.py` |
| Member | Pay for a booking (15-minute hold) | `frontend/src/pages/member/Payment.tsx`, `backend/app/payments.py` |
| Member | Cancel a booking (2-hour rule) | `frontend/src/pages/member/MyBookings.tsx`, `backend/app/bookings.py` |
| Member | Join the waitlist or a group session | `frontend/src/pages/member/Groups.tsx`, `backend/app/waitlist.py`, `backend/app/groups.py` |
| Member | Freeze the membership | `frontend/src/components/FreezeCard.tsx`, `backend/app/freezes.py` |
| Trainer | Apply to become a trainer | `frontend/src/pages/Register.tsx`, `backend/app/auth.py` |
| Trainer | View schedule and clients | `frontend/src/pages/trainer/Schedule.tsx`, `Clients.tsx` |
| Trainer | Mark attendance | `frontend/src/pages/trainer/Status.tsx`, `backend/app/bookings.py` |
| Trainer | Set availability | `frontend/src/pages/trainer/Status.tsx`, `backend/app/trainer_status.py` |
| Trainer | View statistics | `frontend/src/pages/trainer/Stats.tsx` |
| Receptionist | Look up a member | `frontend/src/pages/reception/MemberLookup.tsx` |
| Receptionist | Create a booking for a member | `frontend/src/pages/reception/NewBooking.tsx` |
| Receptionist | See today's sessions and unpaid bookings | `frontend/src/pages/reception/Today.tsx`, `Unpaid.tsx` |
| Receptionist | Search all bookings | `frontend/src/pages/reception/AllBookings.tsx` |
| Admin | Approve or reject trainer applications | `frontend/src/pages/admin/Trainers.tsx`, `backend/app/admin.py` |
| Admin | Manage trainers, halls and members | `frontend/src/pages/admin/{Trainers,Halls,Members}.tsx` |
| Admin | Create staff accounts | `frontend/src/pages/admin/Staff.tsx` |
| Admin | Change a booking status (refund) | `frontend/src/pages/admin/Bookings.tsx`, `backend/app/admin.py` |
| Admin | View reports and export CSV | `frontend/src/pages/admin/Reports.tsx`, `Bookings.tsx` |
| Admin | View the audit log | `frontend/src/pages/admin/Audit.tsx`, `backend/app/audit.py` |
