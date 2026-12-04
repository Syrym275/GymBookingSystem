# ER diagram

![ER diagram of the core tables](er-diagram.png)

The picture shows the nine core tables with their primary keys (PK), foreign keys (FK) and unique columns (UK).
The editable source is [`er-diagram.svg`](er-diagram.svg). It was drawn from the real schema: the database that
`python -m scripts.migrate` builds has **15 tables, 16 foreign keys, 25 CHECK constraints, 3 exclusion constraints**
and 3 triggers on `bookings`.

## The tables

| Table | What it stores | Foreign keys |
| --- | --- | --- |
| `members` | Gym members, plan and membership end date, QR token | none |
| `trainers` | Trainer profiles, price per session, availability, approval | none |
| `halls` | Halls, capacity, hourly rate | none |
| `bookings` | A booking of a trainer, a hall, or both (`booking_type`), with start, end, status and price | `member_id`, `trainer_id`, `hall_id` |
| `payments` | Payment attempts for a booking (simulated gateway) | `booking_id` |
| `users` | Logins and roles (member, trainer, receptionist, admin) | `member_id`, `trainer_id` |
| `booking_waitlist` | Members waiting for a taken time | `member_id`, `trainer_id`, `hall_id` |
| `booking_participants` | Members who joined a group session | `booking_id`, `member_id` |
| `membership_freezes` | Periods when a membership is frozen | `member_id` |
| `user_sessions` | Hashed session tokens | `user_id` |
| `email_verification_tokens` | One-time email verification links | `user_id` |
| `password_reset_tokens` | One-time password reset links | `user_id` |
| `audit_log` | Who did what and when (admin actions, sign-ins) | `actor_user_id` |
| `login_lockouts` | Failed sign-ins per email | none |
| `login_ip_lockouts` | Failed sign-ins per IP address | none |

## Rules the database enforces on `bookings`

* `excl_trainer_no_overlap`, `excl_hall_no_overlap`, `excl_member_no_overlap`: no two pending or confirmed bookings
  of the same trainer, hall or member may overlap in time.
* A trigger limits a member to 2 unpaid (pending) bookings and checks that the membership is valid on the booking date.
* A booking is for a trainer, a hall, or both (a hall rental has no trainer; a training session has no hall).

## All 15 tables (generated from the database)

GitHub draws the block below automatically. It lists every column.

```mermaid
erDiagram
  audit_log {
    bigint audit_id PK
    int actor_user_id FK
    varchar actor_email
    varchar actor_role
    varchar action
    varchar target_type
    int target_id
    jsonb details
    timestamp created_at
  }
  booking_participants {
    int booking_id PK,FK
    int member_id PK,FK
    varchar status
    timestamp invited_at
    timestamp responded_at
  }
  booking_waitlist {
    int waitlist_id PK
    int member_id FK
    varchar booking_type
    int trainer_id FK
    int hall_id FK
    timestamp start_time
    timestamp end_time
    varchar status
    timestamp created_at
    timestamp notified_at
  }
  bookings {
    int booking_id PK
    int member_id FK
    varchar booking_type
    int trainer_id FK
    int hall_id FK
    timestamp start_time
    timestamp end_time
    varchar status
    numeric price_kzt
    timestamp created_at
    timestamp payment_expires_at
  }
  email_verification_tokens {
    int token_id PK
    int user_id FK
    character token_hash UK
    timestamp expires_at
    timestamp used_at
    timestamp created_at
  }
  halls {
    int hall_id PK
    varchar hall_name UK
    smallint capacity
    numeric hourly_rate_kzt
    bool is_active
  }
  login_ip_lockouts {
    varchar ip PK
    int failed_count
    timestamp window_started_at
    timestamp locked_until
  }
  login_lockouts {
    varchar email PK
    int failed_count
    timestamp window_started_at
    timestamp locked_until
  }
  members {
    int member_id PK
    varchar full_name
    varchar email UK
    varchar phone UK
    varchar qr_code_token UK
    varchar membership_plan
    date membership_expires_on
    timestamp created_at
    timestamp freeze_allowance_since
  }
  membership_freezes {
    int freeze_id PK
    int member_id FK
    date starts_on
    date ends_on
    varchar status
    timestamp created_at
  }
  password_reset_tokens {
    int token_id PK
    int user_id FK
    character token_hash UK
    timestamp expires_at
    timestamp used_at
    timestamp created_at
  }
  payments {
    int payment_id PK
    int booking_id FK
    numeric amount_kzt
    varchar method
    varchar payment_status
    varchar provider_txn_ref UK
    timestamp created_at
  }
  trainers {
    int trainer_id PK
    varchar full_name
    varchar specialization
    numeric session_price_kzt
    bool is_active
    varchar availability_status
    varchar availability_note
    timestamp availability_break_until
    timestamp availability_updated_at
    timestamp approved_at
  }
  user_sessions {
    int session_id PK
    int user_id FK
    character token_hash UK
    timestamp expires_at
    timestamp created_at
  }
  users {
    int user_id PK
    varchar email UK
    varchar password_hash
    varchar role
    int member_id FK,UK
    bool is_active
    timestamp created_at
    int trainer_id FK,UK
    bool email_verified
    timestamp email_verified_at
    varchar full_name
  }
    users |o--o{ audit_log : "actor_user_id"
    bookings ||--o{ booking_participants : "booking_id"
    members ||--o{ booking_participants : "member_id"
    halls |o--o{ booking_waitlist : "hall_id"
    members ||--o{ booking_waitlist : "member_id"
    trainers |o--o{ booking_waitlist : "trainer_id"
    halls |o--o{ bookings : "hall_id"
    members ||--o{ bookings : "member_id"
    trainers |o--o{ bookings : "trainer_id"
    users ||--o{ email_verification_tokens : "user_id"
    members ||--o{ membership_freezes : "member_id"
    users ||--o{ password_reset_tokens : "user_id"
    bookings ||--o{ payments : "booking_id"
    users ||--o{ user_sessions : "user_id"
    members |o--o| users : "member_id"
    trainers |o--o| users : "trainer_id"
```
