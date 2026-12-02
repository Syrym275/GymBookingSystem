"""Waitlist notification matching regression checks."""
import unittest
from datetime import datetime
from unittest.mock import Mock, patch

from app.waitlist import notify_available_waitlist, send_availability_email


class WaitlistNotificationMatching(unittest.TestCase):
    def test_exact_same_time_request_matches_a_cancelled_training_booking(self):
        start = datetime(2026, 12, 10, 14)
        end = datetime(2026, 12, 10, 15)
        notice = {
            "waitlist_id": 12,
            "email": "member@example.kz",
            "full_name": "Member",
            "start_time": start,
            "end_time": end,
            "trainer_name": "Trainer",
            "hall_name": None,
        }
        cursor = Mock()
        cursor.fetchall.return_value = [notice]
        booking = {
            "booking_type": "training",
            "trainer_id": 5,
            "hall_id": None,
            "start_time": start,
            "end_time": end,
        }

        result = notify_available_waitlist(cursor, booking)

        self.assertEqual(result, [notice])
        query, params = cursor.execute.call_args_list[0].args
        self.assertIn("w.start_time < %s AND w.end_time > %s", query)
        self.assertEqual(params, [5, end, start])
        self.assertIn("UPDATE booking_waitlist SET status = 'notified'", cursor.execute.call_args_list[1].args[0])

    def test_combined_cancellation_matches_either_resource_then_checks_full_request(self):
        start = datetime(2026, 12, 10, 14)
        end = datetime(2026, 12, 10, 16)
        cursor = Mock()
        cursor.fetchall.return_value = []

        notify_available_waitlist(cursor, {
            "booking_type": "combined", "trainer_id": 5, "hall_id": 2,
            "start_time": start, "end_time": end,
        })

        query, params = cursor.execute.call_args.args
        self.assertIn("(w.trainer_id = %s OR w.hall_id = %s)", query)
        self.assertEqual(params, [5, 2, end, start])

    def test_reconciliation_finds_a_previously_missed_request_for_the_member(self):
        cursor = Mock()
        cursor.fetchall.return_value = []

        notify_available_waitlist(cursor, member_id=8)

        query, params = cursor.execute.call_args.args
        self.assertIn("w.member_id = %s", query)
        self.assertIn("NOT EXISTS (", query)
        self.assertEqual(params, [8])

    def test_availability_email_uses_waitlisted_member_email(self):
        item = {
            "email": "member@example.kz", "full_name": "Member",
            "start_time": datetime(2026, 12, 10, 14), "end_time": datetime(2026, 12, 10, 15),
            "trainer_name": "Trainer", "hall_name": None,
        }
        with patch("app.waitlist.send_email") as send:
            send_availability_email(item)

        message = send.call_args.args[0]
        self.assertEqual(message.to, item["email"])
        self.assertIn("available", message.subject)
        self.assertIn("Trainer", message.text)

    def test_failed_email_resets_request_for_a_later_retry(self):
        item = {
            "waitlist_id": 12, "email": "member@example.kz", "full_name": "Member",
            "start_time": datetime(2026, 12, 10, 14), "end_time": datetime(2026, 12, 10, 15),
            "trainer_name": "Trainer", "hall_name": None,
        }
        with patch("app.waitlist.send_email", side_effect=OSError("mail service unavailable")), \
                patch("app.waitlist.connect") as connect, self.assertLogs("app.waitlist", level="ERROR"):
            send_availability_email(item)

        connection = connect.return_value.__enter__.return_value
        connection.execute.assert_called_once()
        self.assertIn("status = 'waiting'", connection.execute.call_args.args[0])
        self.assertEqual(connection.execute.call_args.args[1], (12,))


if __name__ == "__main__":
    unittest.main()
