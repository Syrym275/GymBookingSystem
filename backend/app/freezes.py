"""Membership freeze: pause a membership for 7-21 days; the end date moves forward by the same days.

Endpoints (the member themselves, or reception / admin for any member):
  GET  /members/{member_id}/freezes                      allowance, current freeze and history
  POST /members/{member_id}/freezes                      freeze from a start date for N days
  POST /members/{member_id}/freezes/{freeze_id}/end      end early (or cancel before it starts)

Rules:
  * 7-21 days, starting today or up to 30 days ahead, and no later than the membership end date.
  * Freezes per paid period: monthly 1, quarterly 2, annual 3. Renewing (admin "extend") resets it.
  * One freeze at a time, and not over days with booked sessions (cancel them first).
  * Ending early returns the unused days; cancelling before the start returns all of them and
    does not use up a freeze.
Booking on frozen days is refused by the database trigger in sql/membership_freeze.sql (GB004).
All dates use the database clock. The member's row is locked while a freeze changes, the same
lock the booking trigger takes, so a booking and a freeze cannot slip past each other.
"""

import logging
from datetime import date, datetime, timedelta
from typing import Literal

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from psycopg.rows import dict_row
from pydantic import BaseModel, Field

from .audit import record
from .db import connect
from .models import CurrentUserResponse
from .security import current_user, ensure_member_access


router = APIRouter(prefix="/members", tags=["Membership freeze"])
logger = logging.getLogger(__name__)

MIN_DAYS = 7
MAX_DAYS = 21
MAX_START_AHEAD_DAYS = 30
FREEZES_PER_PLAN = {"monthly": 1, "quarterly": 2, "annual": 3}

FreezeState = Literal["scheduled", "active", "finished", "cancelled"]


class FreezeRequest(BaseModel):
    starts_on: date
    days: int = Field(ge=MIN_DAYS, le=MAX_DAYS)


class Freeze(BaseModel):
    freeze_id: int
    starts_on: date
    ends_on: date
    days: int
    state: FreezeState
    created_at: datetime


class FreezeOverview(BaseModel):
    membership_plan: str
    membership_expires_on: date
    allowed: int
    used: int
    remaining: int
    current: Freeze | None  # scheduled or running now
    history: list[Freeze]  # newest first
    min_days: int = MIN_DAYS
    max_days: int = MAX_DAYS
    max_start_ahead_days: int = MAX_START_AHEAD_DAYS
    today: date


def _state(row: dict, today: date) -> FreezeState:
    if row["status"] == "cancelled":
        return "cancelled"
    if today < row["starts_on"]:
        return "scheduled"
    if today <= row["ends_on"]:
        return "active"
    return "finished"


def _lock_member(cursor, member_id: int) -> dict:
    cursor.execute(
        """
        SELECT member_id, full_name, membership_plan, membership_expires_on, freeze_allowance_since,
               CURRENT_DATE AS today
        FROM members
        WHERE member_id = %s
        FOR UPDATE
        """,
        (member_id,),
    )
    member = cursor.fetchone()
    if member is None:
        raise HTTPException(status_code=404, detail="Member not found.")
    return member


def _overview(cursor, member: dict) -> FreezeOverview:
    today = member["today"]
    cursor.execute(
        """
        SELECT freeze_id, starts_on, ends_on, status, created_at,
               (status = 'active' AND created_at >= %s) AS counts
        FROM membership_freezes
        WHERE member_id = %s
        ORDER BY starts_on DESC, freeze_id DESC
        """,
        (member["freeze_allowance_since"], member["member_id"]),
    )
    rows = cursor.fetchall()
    history = [
        Freeze(
            freeze_id=row["freeze_id"],
            starts_on=row["starts_on"],
            ends_on=row["ends_on"],
            days=(row["ends_on"] - row["starts_on"]).days + 1,
            state=_state(row, today),
            created_at=row["created_at"],
        )
        for row in rows
    ]
    allowed = FREEZES_PER_PLAN.get(member["membership_plan"], 0)
    used = sum(1 for row in rows if row["counts"])
    current = next((f for f in history if f.state in ("scheduled", "active")), None)
    return FreezeOverview(
        membership_plan=member["membership_plan"],
        membership_expires_on=member["membership_expires_on"],
        allowed=allowed,
        used=used,
        remaining=max(allowed - used, 0),
        current=current,
        history=history,
        today=today,
    )


def _unavailable() -> HTTPException:
    """Call from an `except psycopg.Error` block: logs the database error (e.g. a missing table) for the backend log."""
    logger.exception("Membership freeze database query failed")
    return HTTPException(status_code=503, detail="Membership freeze is temporarily unavailable.")


@router.get("/{member_id}/freezes", response_model=FreezeOverview)
def get_freezes(member_id: int, user: CurrentUserResponse = Depends(current_user)) -> FreezeOverview:
    ensure_member_access(user, member_id)
    try:
        with connect(row_factory=dict_row) as connection:
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT member_id, membership_plan, membership_expires_on, freeze_allowance_since,
                           CURRENT_DATE AS today
                    FROM members WHERE member_id = %s
                    """,
                    (member_id,),
                )
                member = cursor.fetchone()
                if member is None:
                    raise HTTPException(status_code=404, detail="Member not found.")
                return _overview(cursor, member)
    except psycopg.Error:
        raise _unavailable() from None


@router.post("/{member_id}/freezes", response_model=FreezeOverview, status_code=201)
def create_freeze(
    member_id: int, input: FreezeRequest, user: CurrentUserResponse = Depends(current_user)
) -> FreezeOverview:
    ensure_member_access(user, member_id)
    try:
        with connect(row_factory=dict_row) as connection:  # one transaction: commits on success
            with connection.cursor() as cursor:
                member = _lock_member(cursor, member_id)
                today = member["today"]
                expires_on = member["membership_expires_on"]
                starts_on = input.starts_on
                ends_on = starts_on + timedelta(days=input.days - 1)

                if starts_on < today:
                    raise HTTPException(status_code=422, detail="A freeze cannot start in the past.")
                if starts_on > today + timedelta(days=MAX_START_AHEAD_DAYS):
                    raise HTTPException(
                        status_code=422,
                        detail=f"A freeze can start at most {MAX_START_AHEAD_DAYS} days from today.",
                    )
                if expires_on < today:
                    raise HTTPException(
                        status_code=409, detail="Your membership has ended. Renew it before freezing."
                    )
                if starts_on > expires_on:
                    raise HTTPException(
                        status_code=409,
                        detail=f"A freeze must start on or before your membership end date ({expires_on.isoformat()}).",
                    )

                overview = _overview(cursor, member)
                if overview.current is not None:
                    raise HTTPException(
                        status_code=409,
                        detail="You already have a freeze. End or cancel it before planning another one.",
                    )
                if overview.remaining <= 0:
                    raise HTTPException(
                        status_code=409,
                        detail=f"You have used all {overview.allowed} freezes for this membership period.",
                    )

                # Own sessions and accepted group sessions that have not ended yet.
                cursor.execute(
                    """
                    SELECT DISTINCT b.start_time::date AS day
                    FROM bookings b
                    WHERE b.status NOT IN ('cancelled', 'expired')
                      AND b.end_time > CURRENT_TIMESTAMP
                      AND b.start_time < (%(ends_on)s::date + 1)::timestamp
                      AND b.end_time > %(starts_on)s::timestamp
                      AND (
                          b.member_id = %(member_id)s
                          OR EXISTS (
                              SELECT 1 FROM booking_participants p
                              WHERE p.booking_id = b.booking_id
                                AND p.member_id = %(member_id)s
                                AND p.status = 'accepted'
                          )
                      )
                    ORDER BY day
                    """,
                    {"member_id": member_id, "starts_on": starts_on, "ends_on": ends_on},
                )
                busy_days = [row["day"].isoformat() for row in cursor.fetchall()]
                if busy_days:
                    raise HTTPException(
                        status_code=409,
                        detail=(
                            f"You have sessions booked during these dates: {', '.join(busy_days)}. "
                            "Cancel them or choose other dates."
                        ),
                    )

                cursor.execute(
                    "INSERT INTO membership_freezes (member_id, starts_on, ends_on) VALUES (%s, %s, %s) RETURNING freeze_id",
                    (member_id, starts_on, ends_on),
                )
                freeze_id = cursor.fetchone()["freeze_id"]
                cursor.execute(
                    """
                    UPDATE members
                    SET membership_expires_on = membership_expires_on + %s
                    WHERE member_id = %s
                    RETURNING membership_expires_on
                    """,
                    (input.days, member_id),
                )
                member["membership_expires_on"] = cursor.fetchone()["membership_expires_on"]
                record(
                    cursor,
                    "member.membership_frozen",
                    actor_user_id=user.user_id,
                    actor_email=user.email,
                    actor_role=user.role,
                    target_type="member",
                    target_id=member_id,
                    details={
                        "freeze_id": freeze_id,
                        "starts_on": starts_on.isoformat(),
                        "ends_on": ends_on.isoformat(),
                        "days": input.days,
                        "expires_on": member["membership_expires_on"].isoformat(),
                    },
                )
                return _overview(cursor, member)
    except psycopg.Error:
        raise _unavailable() from None


@router.post("/{member_id}/freezes/{freeze_id}/end", response_model=FreezeOverview)
def end_freeze(
    member_id: int, freeze_id: int, user: CurrentUserResponse = Depends(current_user)
) -> FreezeOverview:
    """Before the start (or on the first day): cancelled, all days back, does not count.
    Later: the freeze ends yesterday, so the member can book from today; unused days come back."""
    ensure_member_access(user, member_id)
    try:
        with connect(row_factory=dict_row) as connection:
            with connection.cursor() as cursor:
                member = _lock_member(cursor, member_id)
                today = member["today"]
                cursor.execute(
                    """
                    SELECT freeze_id, starts_on, ends_on, status
                    FROM membership_freezes
                    WHERE freeze_id = %s AND member_id = %s
                    FOR UPDATE
                    """,
                    (freeze_id, member_id),
                )
                freeze = cursor.fetchone()
                if freeze is None:
                    raise HTTPException(status_code=404, detail="Freeze not found.")
                if freeze["status"] != "active" or freeze["ends_on"] < today:
                    raise HTTPException(status_code=409, detail="This freeze has already ended.")

                if today <= freeze["starts_on"]:
                    returned = (freeze["ends_on"] - freeze["starts_on"]).days + 1
                    cursor.execute(
                        "UPDATE membership_freezes SET status = 'cancelled' WHERE freeze_id = %s",
                        (freeze_id,),
                    )
                    action = "member.freeze_cancelled"
                else:
                    new_end = today - timedelta(days=1)
                    returned = (freeze["ends_on"] - new_end).days
                    cursor.execute(
                        "UPDATE membership_freezes SET ends_on = %s WHERE freeze_id = %s",
                        (new_end, freeze_id),
                    )
                    action = "member.freeze_ended_early"

                cursor.execute(
                    """
                    UPDATE members
                    SET membership_expires_on = membership_expires_on - %s
                    WHERE member_id = %s
                    RETURNING membership_expires_on
                    """,
                    (returned, member_id),
                )
                member["membership_expires_on"] = cursor.fetchone()["membership_expires_on"]
                record(
                    cursor,
                    action,
                    actor_user_id=user.user_id,
                    actor_email=user.email,
                    actor_role=user.role,
                    target_type="member",
                    target_id=member_id,
                    details={
                        "freeze_id": freeze_id,
                        "days_returned": returned,
                        "expires_on": member["membership_expires_on"].isoformat(),
                    },
                )
                return _overview(cursor, member)
    except psycopg.Error:
        raise _unavailable() from None
