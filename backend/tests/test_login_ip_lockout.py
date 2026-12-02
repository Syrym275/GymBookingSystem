"""Sign-in limit per IP address, against one password tried on many emails ("password spraying").

Run from backend/: python -m unittest discover -s tests -v.
"""

import os
import unittest
from unittest.mock import patch

import bcrypt
from fastapi.testclient import TestClient

from app import login_lockout
from app.main import app


PASSWORD_HASH = bcrypt.hashpw(b"Abcdef1!", bcrypt.gensalt()).decode()
ACCOUNT = (7, "a@b.kz", PASSWORD_HASH, "member", 3, None, "A B", None, None, None, True)
EMAIL_OK = (1, None)  # login_lockout.begin_attempt: first attempt for this email, not locked
TEST_IP = "testclient"  # what FastAPI's TestClient reports as the client address


def attempt(number: int, locked_seconds: float | None = None):
    """Row returned by the lockout INSERT ... RETURNING: attempt number in this window, seconds left on a lock."""
    return (number, locked_seconds)


class LoginIpLockoutTests(unittest.TestCase):
    def setUp(self):
        environment = patch.dict(os.environ, {"DATABASE_URL": "postgresql://test"})
        environment.start()
        self.addCleanup(environment.stop)
        database = patch("app.db._checkout")
        self.connect = database.start()
        self.addCleanup(database.stop)
        self.cursor = self.connect.return_value.__enter__.return_value.cursor.return_value.__enter__.return_value
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def login(self, password: str = "Abcdef1!", email: str = "a@b.kz"):
        return self.client.post("/auth/login", json={"email": email, "password": password})

    def statements(self) -> list[str]:
        return [call.args[0] for call in self.cursor.execute.call_args_list]

    def calls(self, fragment: str):
        return [c for c in self.cursor.execute.call_args_list if fragment in c.args[0]]

    def ip_lock_calls(self):
        return [c for c in self.calls("UPDATE login_ip_lockouts") if "SET locked_until" in c.args[0]]

    def email_lock_calls(self):
        return [c for c in self.calls("UPDATE login_lockouts") if "SET locked_until" in c.args[0]]

    def test_address_is_counted_first_then_email_then_account_is_read(self):
        self.cursor.fetchone.side_effect = [attempt(1), EMAIL_OK, ACCOUNT]
        self.login("wrong-password")
        statements = self.statements()
        ip_count = next(i for i, sql in enumerate(statements) if "INSERT INTO login_ip_lockouts" in sql)
        email_count = next(i for i, sql in enumerate(statements) if "INSERT INTO login_lockouts" in sql)
        lookup = next(i for i, sql in enumerate(statements) if "FROM users u" in sql)
        self.assertLess(ip_count, email_count)
        self.assertLess(email_count, lookup)
        self.assertEqual(self.cursor.execute.call_args_list[ip_count].args[1]["ip"], TEST_IP)

    def test_forwarded_for_header_is_ignored(self):
        # Anyone can write this header; trusting it would let an attacker pick a fresh "address" per guess.
        self.cursor.fetchone.side_effect = [attempt(1), EMAIL_OK, ACCOUNT]
        self.client.post(
            "/auth/login",
            json={"email": "a@b.kz", "password": "wrong-password"},
            headers={"X-Forwarded-For": "203.0.113.9"},
        )
        (ip_count,) = self.calls("INSERT INTO login_ip_lockouts")
        self.assertEqual(ip_count.args[1]["ip"], TEST_IP)

    def test_locked_address_is_refused_without_checking_email_or_password(self):
        self.cursor.fetchone.side_effect = [attempt(20, 300.5)]  # 5 minutes left on the address lock
        with patch("app.auth.bcrypt.checkpw") as checkpw:
            response = self.login()  # correct password, still refused
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.headers["Retry-After"], "301")
        self.assertEqual(
            response.json()["detail"],
            "Too many failed sign-in attempts from your network. Try again in 6 minutes.",
        )
        checkpw.assert_not_called()
        self.assertEqual(self.calls("INSERT INTO login_lockouts"), [])  # cannot lock other people's emails
        self.assertEqual(self.calls("FROM users u"), [])
        self.assertEqual(self.calls("INSERT INTO user_sessions"), [])

    def test_failures_below_the_address_limit_are_plain_wrong_password(self):
        self.cursor.fetchone.side_effect = [attempt(19), EMAIL_OK, ACCOUNT]
        response = self.login("wrong-password")
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json()["detail"], "Wrong email or password.")
        self.assertEqual(self.ip_lock_calls(), [])

    def test_twentieth_failure_locks_the_address_for_15_minutes(self):
        # Every email is new (count 1), so only the address limit can catch this.
        self.cursor.fetchone.side_effect = [attempt(20), EMAIL_OK, None]
        response = self.login("Qwerty123!", email="someone-else@b.kz")
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.headers["Retry-After"], "900")
        self.assertIn("from your network", response.json()["detail"])
        (lock,) = self.ip_lock_calls()
        self.assertEqual(lock.args[1], (15, TEST_IP))
        self.assertEqual(self.email_lock_calls(), [])
        self.assertIn("auth.login_ip_locked", str(self.cursor.execute.call_args_list))

    def test_parallel_attempts_over_the_address_limit_are_refused_before_checking(self):
        # Twenty earlier attempts are still being checked; the 21st must not get a guess.
        self.cursor.fetchone.side_effect = [attempt(21)]
        with patch("app.auth.bcrypt.checkpw") as checkpw:
            response = self.login()
        self.assertEqual(response.status_code, 429)
        self.assertIn("from your network", response.json()["detail"])
        checkpw.assert_not_called()
        self.assertEqual(len(self.ip_lock_calls()), 1)

    def test_address_message_wins_when_both_limits_are_reached(self):
        self.cursor.fetchone.side_effect = [attempt(20), attempt(5), ACCOUNT]
        response = self.login("wrong-password")
        self.assertEqual(response.status_code, 429)
        self.assertIn("from your network", response.json()["detail"])
        self.assertEqual(len(self.ip_lock_calls()), 1)
        self.assertEqual(len(self.email_lock_calls()), 1)

    def test_success_takes_back_only_its_own_attempt(self):
        # Signing in to your own account must not reset the address's count of failures.
        self.cursor.fetchone.side_effect = [attempt(19), EMAIL_OK, ACCOUNT]
        response = self.login()
        self.assertEqual(response.status_code, 200)
        (release,) = self.calls("UPDATE login_ip_lockouts")
        self.assertIn("GREATEST(failed_count - 1, 0)", release.args[0])
        self.assertEqual(release.args[1], (TEST_IP,))
        self.assertEqual(self.calls("DELETE FROM login_ip_lockouts"), [])

    def test_ip_limit_is_higher_than_email_limit_for_shared_networks(self):
        self.assertEqual(login_lockout.MAX_FAILED_LOGINS_PER_IP, 20)
        self.assertGreater(login_lockout.MAX_FAILED_LOGINS_PER_IP, login_lockout.MAX_FAILED_LOGINS)

    def test_message_uses_singular_minute(self):
        self.assertEqual(
            login_lockout.ip_lockout_detail(30),
            "Too many failed sign-in attempts from your network. Try again in 1 minute.",
        )


if __name__ == "__main__":
    unittest.main()
