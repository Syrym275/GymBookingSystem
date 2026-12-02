"""Member waitlist requests and availability emails."""
from datetime import datetime
from html import escape
import logging

import psycopg
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from psycopg.rows import dict_row
from pydantic import BaseModel, Field, model_validator

from .db import connect
from .mailer import OutgoingEmail, send_email
from .models import CurrentUserResponse
from .security import current_user
from .verification import ensure_email_verified

router = APIRouter(prefix="/waitlist", tags=["Waitlist"])
logger = logging.getLogger(__name__)


class WaitlistRequest(BaseModel):
    booking_type: str
    trainer_id: int | None = Field(default=None, gt=0)
    hall_id: int | None = Field(default=None, gt=0)
    start_time: datetime
    end_time: datetime

    @model_validator(mode="after")
    def validate_request(self):
        expected = {
            "training": (self.trainer_id is not None and self.hall_id is None),
            "hall_rental": (self.trainer_id is None and self.hall_id is not None),
            "combined": (self.trainer_id is not None and self.hall_id is not None),
        }
        if self.booking_type not in expected or not expected[self.booking_type]:
            raise ValueError("Choose a valid booking type and resource.")
        if self.end_time <= self.start_time:
            raise ValueError("The end time must be after the start time.")
        if self.start_time <= datetime.now():
            raise ValueError("Waitlist times must be in the future.")
        return self


class WaitlistItem(WaitlistRequest):
    waitlist_id: int
    status: str
    created_at: datetime
    notified_at: datetime | None = None


def notify_available_waitlist(cursor, booking: dict | None = None, member_id: int | None = None) -> list[dict]:
    """Mark matching, currently-free requests notified in the same transaction.

    With a released booking, narrow the search to overlapping requests. Without
    one, reconcile current availability for a member's older pending requests.
    """
    conditions = ["w.status = 'waiting'"]
    params = []
    if booking is not None:
        resource = "(w.trainer_id = %s OR w.hall_id = %s)" if booking["booking_type"] == "combined" else (
            "w.trainer_id = %s" if booking["trainer_id"] is not None else "w.hall_id = %s"
        )
        params.extend([booking["trainer_id"], booking["hall_id"]] if booking["booking_type"] == "combined" else (
            [booking["trainer_id"]] if booking["trainer_id"] is not None else [booking["hall_id"]]
        ))
        conditions.append(resource)
        # A request overlaps a released booking when request.start < released.end
        # and request.end > released.start.
        conditions.extend(["w.start_time < %s", "w.end_time > %s"])
        params.extend([booking["end_time"], booking["start_time"]])
    if member_id is not None:
        conditions.append("w.member_id = %s")
        params.append(member_id)
    cursor.execute(
        f"""
        SELECT w.waitlist_id, w.member_id, w.booking_type, w.start_time, w.end_time,
               m.full_name, u.email, t.full_name AS trainer_name, h.hall_name
        FROM booking_waitlist w
        JOIN members m ON m.member_id = w.member_id
        JOIN users u ON u.member_id = m.member_id AND u.role = 'member' AND u.is_active = TRUE
        LEFT JOIN trainers t ON t.trainer_id = w.trainer_id
        LEFT JOIN halls h ON h.hall_id = w.hall_id
        WHERE {' AND '.join(conditions)}
          AND (w.trainer_id IS NULL OR EXISTS (
              SELECT 1 FROM trainers wt WHERE wt.trainer_id = w.trainer_id
                AND wt.is_active = TRUE AND wt.availability_status <> 'off'
                AND (wt.availability_status <> 'break' OR wt.availability_break_until IS NULL
                     OR wt.availability_break_until <= w.start_time)
          ))
          AND (w.hall_id IS NULL OR EXISTS (
              SELECT 1 FROM halls wh WHERE wh.hall_id = w.hall_id AND wh.is_active = TRUE
          ))
          AND NOT EXISTS (
              SELECT 1 FROM bookings b
              WHERE b.status NOT IN ('cancelled', 'expired')
                AND b.start_time < w.end_time AND b.end_time > w.start_time
                AND (b.member_id = w.member_id
                  OR (w.trainer_id IS NOT NULL AND b.trainer_id = w.trainer_id)
                  OR (w.hall_id IS NOT NULL AND b.hall_id = w.hall_id)
                  OR b.booking_id IN (
                      SELECT bp.booking_id FROM booking_participants bp
                      WHERE bp.member_id = w.member_id AND bp.status = 'accepted'
                  ))
          )
        ORDER BY w.created_at, w.waitlist_id
        FOR UPDATE OF w
        """,
        params,
    )
    rows = cursor.fetchall()
    event = f"release booking {booking.get('booking_id', 'unknown')}" if booking is not None else f"reconcile member {member_id}"
    logger.info("Waitlist availability check (%s): %d eligible request(s)", event, len(rows))
    if rows:
        ids = [row["waitlist_id"] for row in rows]
        cursor.execute(
            "UPDATE booking_waitlist SET status = 'notified', notified_at = CURRENT_TIMESTAMP WHERE waitlist_id = ANY(%s)",
            (ids,),
        )
    return rows


def send_availability_email(item: dict) -> None:
    when = f"{item['start_time']:%a, %d %b %Y %H:%M}–{item['end_time']:%H:%M}"
    resource = item.get("trainer_name") or item.get("hall_name") or "your requested session"
    subject = f"Waitlist update: {when} is available"
    text = f"Hi {item['full_name']},\n\nThe time you requested on the waitlist is now available: {resource}, {when}. Sign in and book it soon; availability can change.\n\nGym Booking"
    body = escape(text).replace("\n", "<br>")
    try:
        send_email(OutgoingEmail(item["email"], subject, text, f"<p>{body}</p>"))
        logger.info("Waitlist notification %s handed to the configured email backend", item.get("waitlist_id"))
    except Exception:
        logger.exception("Could not send waitlist notification %s", item.get("waitlist_id"))
        # Keep it retryable. The member's next waitlist refresh will reconcile
        # availability and try again after a transient mail failure.
        try:
            with connect() as connection:
                connection.execute(
                    "UPDATE booking_waitlist SET status = 'waiting', notified_at = NULL WHERE waitlist_id = %s AND status = 'notified'",
                    (item["waitlist_id"],),
                )
        except psycopg.Error:
            logger.exception("Could not reset failed waitlist notification %s", item.get("waitlist_id"))


@router.get("", response_model=list[WaitlistItem])
def list_waitlist(background: BackgroundTasks, user: CurrentUserResponse = Depends(current_user)):
    if user.role != "member":
        raise HTTPException(status_code=403, detail="Only members can view a waitlist.")
    try:
        with connect(row_factory=dict_row) as connection, connection.cursor() as cursor:
            cursor.execute("SELECT expire_pending_bookings()")
            notices = notify_available_waitlist(cursor, member_id=user.member_id)
            cursor.execute(
                "SELECT waitlist_id, booking_type, trainer_id, hall_id, start_time, end_time, status, created_at, notified_at FROM booking_waitlist WHERE member_id = %s AND status <> 'cancelled' ORDER BY created_at DESC",
                (user.member_id,),
            )
            items = cursor.fetchall()
        for notice in notices:
            background.add_task(send_availability_email, notice)
        return items
    except psycopg.Error as error:
        logger.exception("Waitlist database request failed (SQLSTATE %s)", error.sqlstate)
        raise HTTPException(status_code=503, detail="Waitlist service unavailable.") from None


@router.post("", response_model=WaitlistItem, status_code=201)
def join_waitlist(input: WaitlistRequest, user: CurrentUserResponse = Depends(current_user)):
    if user.role != "member":
        raise HTTPException(status_code=403, detail="Only members can join the waitlist.")
    ensure_email_verified(member_id=user.member_id)
    try:
        with connect(row_factory=dict_row) as connection, connection.cursor() as cursor:
            cursor.execute("SELECT expire_pending_bookings()")
            cursor.execute(
                """SELECT
                       EXISTS (
                           SELECT 1 FROM bookings b
                           WHERE b.status NOT IN ('cancelled', 'expired')
                             AND b.start_time < %s AND b.end_time > %s
                             AND ((%s::integer IS NOT NULL AND b.trainer_id = %s)
                               OR (%s::integer IS NOT NULL AND b.hall_id = %s))
                       ) AS resource_taken,
                       (
                           EXISTS (
                               SELECT 1 FROM bookings b
                               WHERE b.member_id = %s
                                 AND b.status NOT IN ('cancelled', 'expired')
                                 AND b.start_time < %s AND b.end_time > %s
                           ) OR EXISTS (
                               SELECT 1 FROM booking_participants p
                               JOIN bookings b ON b.booking_id = p.booking_id
                               WHERE p.member_id = %s AND p.status = 'accepted'
                                 AND b.status NOT IN ('cancelled', 'expired')
                                 AND b.start_time < %s AND b.end_time > %s
                           )
                       ) AS member_busy""",
                (
                    input.end_time, input.start_time,
                    input.trainer_id, input.trainer_id, input.hall_id, input.hall_id,
                    user.member_id, input.end_time, input.start_time,
                    user.member_id, input.end_time, input.start_time,
                ),
            )
            conflicts = cursor.fetchone()
            if conflicts["member_busy"]:
                raise HTTPException(status_code=409, detail="You already have another booking during this time.")
            if not conflicts["resource_taken"]:
                raise HTTPException(status_code=409, detail="That time is available. Book it now.")
            cursor.execute(
                """SELECT waitlist_id, booking_type, trainer_id, hall_id, start_time, end_time, status, created_at, notified_at
                   FROM booking_waitlist WHERE member_id = %s AND status <> 'cancelled'
                     AND booking_type = %s AND trainer_id IS NOT DISTINCT FROM %s AND hall_id IS NOT DISTINCT FROM %s
                     AND start_time = %s AND end_time = %s LIMIT 1""",
                (user.member_id, input.booking_type, input.trainer_id, input.hall_id, input.start_time, input.end_time),
            )
            existing = cursor.fetchone()
            if existing:
                return existing
            cursor.execute(
                """INSERT INTO booking_waitlist(member_id, booking_type, trainer_id, hall_id, start_time, end_time)
                   VALUES (%s, %s, %s, %s, %s, %s)
                   ON CONFLICT DO NOTHING
                   RETURNING waitlist_id, booking_type, trainer_id, hall_id, start_time, end_time, status, created_at, notified_at""",
                (user.member_id, input.booking_type, input.trainer_id, input.hall_id, input.start_time, input.end_time),
            )
            created = cursor.fetchone()
            if created:
                return created
            cursor.execute(
                """SELECT waitlist_id, booking_type, trainer_id, hall_id, start_time, end_time, status, created_at, notified_at
                   FROM booking_waitlist WHERE member_id = %s AND status <> 'cancelled'
                     AND booking_type = %s AND trainer_id IS NOT DISTINCT FROM %s AND hall_id IS NOT DISTINCT FROM %s
                     AND start_time = %s AND end_time = %s LIMIT 1""",
                (user.member_id, input.booking_type, input.trainer_id, input.hall_id, input.start_time, input.end_time),
            )
            return cursor.fetchone()
    except psycopg.Error as error:
        logger.exception("Waitlist database request failed (SQLSTATE %s)", error.sqlstate)
        raise HTTPException(status_code=503, detail="Waitlist service unavailable.") from None


@router.delete("/{waitlist_id}", status_code=204)
def leave_waitlist(waitlist_id: int, user: CurrentUserResponse = Depends(current_user)):
    if user.role != "member":
        raise HTTPException(status_code=403, detail="Only members can leave a waitlist.")
    try:
        with connect() as connection:
            result = connection.execute(
                "UPDATE booking_waitlist SET status = 'cancelled' WHERE waitlist_id = %s AND member_id = %s AND status <> 'cancelled'",
                (waitlist_id, user.member_id),
            )
            if result.rowcount == 0:
                raise HTTPException(status_code=404, detail="Waitlist request not found.")
    except psycopg.Error as error:
        logger.exception("Waitlist database request failed (SQLSTATE %s)", error.sqlstate)
        raise HTTPException(status_code=503, detail="Waitlist service unavailable.") from None
