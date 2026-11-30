"""A member cannot cancel a booking that starts in less than 2 hours. Run from backend/: python -m unittest discover -s tests -v."""

import unittest
from datetime import datetime
from decimal import Decimal
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.bookings import CANCEL_BEFORE_HOURS
from app.main import app
from app.models import CurrentUserResponse
from app.security import current_user

CANCELLED = {
    "booking_id": 41, "member_id": 3, "booking_type": "hall_rental", "trainer_id": None, "hall_id": 2,
    "start_time": datetime(2026, 12, 1, 14, 0), "end_time": datetime(2026, 12, 1, 15, 0), "status": "cancelled",
    "price_kzt": Decimal("8000.00"), "created_at": datetime(2026, 11, 24, 10, 0), "payment_expires_at": None,
}


class CancellationRule(unittest.TestCase):
    def setUp(self):
        for target in ("app.bookings.ensure_booking_access", "app.bookings.ensure_email_verified"):
            patcher = patch(target)
            patcher.start()
            self.addCleanup(patcher.stop)
        connection = patch("app.bookings.connect")
        mock = connection.start()
        self.addCleanup(connection.stop)
        self.cursor = mock.return_value.__enter__.return_value.cursor.return_value.__enter__.return_value
        self.addCleanup(app.dependency_overrides.clear)
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def sign_in(self, role: str):
        app.dependency_overrides[current_user] = lambda: CurrentUserResponse(
            user_id=1, full_name="X", email="x@gym.kz", role=role, member_id=3 if role == "member" else None,
        )

    def cancel(self, status: str, too_late: bool):
        self.cursor.fetchone.side_effect = [{"status": status, "too_late": too_late}, CANCELLED]
        return self.client.post("/bookings/41/cancel")

    def updated(self):
        return any("UPDATE bookings" in call.args[0] for call in self.cursor.execute.call_args_list)

    def test_the_limit_is_two_hours(self):
        self.assertEqual(CANCEL_BEFORE_HOURS, 2)

    def test_member_cannot_cancel_inside_the_window(self):
        self.sign_in("member")
        for status in ("pending", "confirmed"):
            with self.subTest(status=status):
                response = self.cancel(status, too_late=True)
                self.assertEqual(response.status_code, 409)
                self.assertEqual(response.json()["detail"], "Bookings cannot be cancelled less than 2 hours before they start.")
        self.assertFalse(self.updated())

    def test_member_can_cancel_outside_the_window(self):
        self.sign_in("member")
        for status in ("pending", "confirmed"):
            with self.subTest(status=status):
                self.assertEqual(self.cancel(status, too_late=False).status_code, 200)
        self.assertTrue(self.updated())

    def test_the_window_is_checked_with_the_database_clock(self):
        self.sign_in("member")
        self.cancel("confirmed", too_late=False)
        select = self.cursor.execute.call_args_list[1]
        self.assertIn("LOCALTIMESTAMP", select.args[0])
        self.assertEqual(select.args[1], (2, 41))

    def test_staff_can_still_cancel_inside_the_window(self):
        for role in ("receptionist", "admin"):
            with self.subTest(role=role):
                self.sign_in(role)
                self.assertEqual(self.cancel("confirmed", too_late=True).status_code, 200)

    def test_an_already_cancelled_booking_keeps_its_own_message(self):
        self.sign_in("member")
        response = self.cancel("cancelled", too_late=True)
        self.assertEqual(response.status_code, 409)
        self.assertIn("Only pending or paid", response.json()["detail"])


if __name__ == "__main__":
    unittest.main()
