"""Sign-in lockout against password guessing, at two levels:

- per email (login_lockouts, sql/login_lockout.sql): after MAX_FAILED_LOGINS wrong passwords for
  one email, that email is blocked for a while. Stops guessing one account's password.
- per IP address (login_ip_lockouts, sql/login_ip_lockout.sql): after MAX_FAILED_LOGINS_PER_IP
  wrong passwords from one address, whatever emails were used, that address is blocked for a while.
  Stops trying one common password on many accounts ("password spraying").

State lives in the database, so it holds across restarts and across several server processes.
All times use the database clock.

Every attempt is counted *before* the password is checked (begin_attempt), in one atomic
statement. Counting afterwards would let many parallel requests all pass the "is it locked?"
check while their passwords are still being checked, giving far more guesses than the limit.
A successful sign-in removes the email's count (clear), but only takes its own attempt back
from the IP count (release_ip_attempt): otherwise an attacker could sign in to their own account
now and then to start counting from zero again.
"""

import math

import psycopg


MAX_FAILED_LOGINS = 5
FAILURE_WINDOW_MINUTES = 15  # failures older than this no longer count
LOCKOUT_MINUTES = 15

# Higher than the email limit: a campus or office network shares one address between many people.
MAX_FAILED_LOGINS_PER_IP = 20
IP_FAILURE_WINDOW_MINUTES = 15
IP_LOCKOUT_MINUTES = 15


class _Limit:
    """One lockout table. Table and column names are fixed here, never taken from a request."""

    def __init__(self, table: str, column: str, max_failures: int, window_minutes: int, lockout_minutes: int):
        self.table = table
        self.column = column
        self.max_failures = max_failures
        self.window_minutes = window_minutes
        self.lockout_minutes = lockout_minutes


_EMAIL = _Limit("login_lockouts", "email", MAX_FAILED_LOGINS, FAILURE_WINDOW_MINUTES, LOCKOUT_MINUTES)
_IP = _Limit("login_ip_lockouts", "ip", MAX_FAILED_LOGINS_PER_IP, IP_FAILURE_WINDOW_MINUTES, IP_LOCKOUT_MINUTES)


class Attempt:
    """Result of begin_attempt: either locked (seconds left) or allowed as attempt number `number`."""

    def __init__(self, number: int, locked_seconds: int | None):
        self.number = number
        self.locked_seconds = locked_seconds


def _begin(cursor: psycopg.Cursor, limit: _Limit, key: str) -> Attempt:
    table, column = limit.table, limit.column
    cursor.execute(
        f"""
        INSERT INTO {table} ({column}, failed_count, window_started_at)
        VALUES (%({column})s, 1, CURRENT_TIMESTAMP)
        ON CONFLICT ({column}) DO UPDATE SET
            failed_count = CASE
                WHEN {table}.locked_until > CURRENT_TIMESTAMP THEN {table}.failed_count
                WHEN {table}.window_started_at < CURRENT_TIMESTAMP - make_interval(mins => %(window)s) THEN 1
                ELSE {table}.failed_count + 1 END,
            window_started_at = CASE
                WHEN {table}.locked_until > CURRENT_TIMESTAMP THEN {table}.window_started_at
                WHEN {table}.window_started_at < CURRENT_TIMESTAMP - make_interval(mins => %(window)s) THEN CURRENT_TIMESTAMP
                ELSE {table}.window_started_at END
        RETURNING
            failed_count,
            CASE WHEN locked_until > CURRENT_TIMESTAMP
                 THEN EXTRACT(EPOCH FROM locked_until - CURRENT_TIMESTAMP) END
        """,
        {column: key, "window": limit.window_minutes},
    )
    number, seconds = cursor.fetchone()
    if seconds is not None:
        return Attempt(number, max(1, math.ceil(seconds)))
    if number > limit.max_failures:
        # Earlier attempts in this window are still being checked; this one is over the limit.
        return Attempt(number, _lock(cursor, limit, key))
    return Attempt(number, None)


def _register_failure(cursor: psycopg.Cursor, limit: _Limit, key: str, attempt: Attempt) -> int | None:
    if attempt.number < limit.max_failures:
        return None
    return _lock(cursor, limit, key)


def _lock(cursor: psycopg.Cursor, limit: _Limit, key: str) -> int:
    cursor.execute(
        f"""
        UPDATE {limit.table}
        SET locked_until = CURRENT_TIMESTAMP + make_interval(mins => %s),
            failed_count = 0,
            window_started_at = CURRENT_TIMESTAMP
        WHERE {limit.column} = %s
        """,
        (limit.lockout_minutes, key),
    )
    return limit.lockout_minutes * 60


# ---- per email ----------------------------------------------------------------------------


def begin_attempt(cursor: psycopg.Cursor, email: str) -> Attempt:
    """Counts one attempt for this email, or reports the lock that is already in place.

    The caller must commit before checking the password, so parallel attempts see each other.
    """
    return _begin(cursor, _EMAIL, email)


def register_failure(cursor: psycopg.Cursor, email: str, attempt: Attempt) -> int | None:
    """Called after a wrong password (already counted). Returns the lock length if this failure locks the email."""
    return _register_failure(cursor, _EMAIL, email, attempt)


def lock(cursor: psycopg.Cursor, email: str) -> int:
    """Locks the email and starts counting afresh once the lock ends. Returns the lock length in seconds."""
    return _lock(cursor, _EMAIL, email)


def clear(cursor: psycopg.Cursor, email: str) -> None:
    cursor.execute("DELETE FROM login_lockouts WHERE email = %s", (email,))


def lockout_detail(seconds: int) -> str:
    return f"Too many failed sign-in attempts. Try again in {_minutes(seconds)}."


# ---- per IP address -----------------------------------------------------------------------


def begin_ip_attempt(cursor: psycopg.Cursor, ip: str) -> Attempt:
    """Counts one sign-in attempt from this address, or reports the lock already in place. Commit before checking."""
    return _begin(cursor, _IP, ip)


def register_ip_failure(cursor: psycopg.Cursor, ip: str, attempt: Attempt) -> int | None:
    """Called after a wrong password (already counted). Returns the lock length if this failure locks the address."""
    return _register_failure(cursor, _IP, ip, attempt)


def release_ip_attempt(cursor: psycopg.Cursor, ip: str) -> None:
    """A successful sign-in takes back its own attempt only; it does not reset the address's count."""
    cursor.execute(
        """
        UPDATE login_ip_lockouts
        SET failed_count = GREATEST(failed_count - 1, 0)
        WHERE ip = %s
          AND (locked_until IS NULL OR locked_until <= CURRENT_TIMESTAMP)
        """,
        (ip,),
    )


def ip_lockout_detail(seconds: int) -> str:
    return f"Too many failed sign-in attempts from your network. Try again in {_minutes(seconds)}."


def _minutes(seconds: int) -> str:
    minutes = max(1, math.ceil(seconds / 60))
    unit = "minute" if minutes == 1 else "minutes"
    return f"{minutes} {unit}"
