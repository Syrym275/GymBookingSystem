"""Membership freeze. Run from backend/: python -m unittest discover -s tests -v."""

import os
import unittest
from datetime import date, datetime, timedelta
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app
from app.models import CurrentUserResponse
from app.security import current_user


TODAY = date(2099, 1, 1)
SINCE = datetime(2098, 12, 1, 9, 0)  # start of the current paid period


def member(plan="monthly", expires_on=date(2099, 1, 31), **changes):
    row = {
        "member_id": 18, "full_name": "Test Member", "membership_plan": plan,
        "membership_expires_on": expires_on, "freeze_allowance_since": SINCE, "today": TODAY,
    }
    return {**row, **changes}


def freeze_row(freeze_id=3, starts_on=date(2099, 1, 5), days=7, status="active", counts=True):
    return {
        "freeze_id": freeze_id, "starts_on": starts_on, "ends_on": starts_on + timedelta(days=days - 1),
        "status": status, "created_at": datetime(2098, 12, 20, 10, 0), "counts": counts,
    }


class FreezeTestCase(unittest.TestCase):
    def setUp(self):
        environment = patch.dict(os.environ, {"DATABASE_URL": "postgresql://test"})
        environment.start()
        self.addCleanup(environment.stop)
        connect = patch("app.freezes.connect")
        self.connect = connect.start()
        self.addCleanup(connect.stop)
        self.cursor = self.connect.return_value.__enter__.return_value.cursor.return_value.__enter__.return_value
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        self.sign_in(member_id=18)

    def sign_in(self, role="member", **fields):
        user = CurrentUserResponse(user_id=1, full_name="Test", email="me@example.kz", role=role, **fields)
        app.dependency_overrides[current_user] = lambda: user
        self.addCleanup(app.dependency_overrides.pop, current_user, None)

    def calls(self, fragment: str):
        return [c for c in self.cursor.execute.call_args_list if fragment in c.args[0]]

    def freeze(self, starts_on=date(2099, 1, 5), days=7, member_id=18):
        return self.client.post(f"/members/{member_id}/freezes", json={"starts_on": starts_on.isoformat(), "days": days})


class CreateFreezeTests(FreezeTestCase):
    def happy_path(self, **member_changes):
        """Member row, no earlier freezes, no booked days, then the new freeze and the new end date."""
        self.cursor.fetchone.side_effect = [
            member(**member_changes),
            {"freeze_id": 9},
            {"membership_expires_on": date(2099, 2, 7)},
        ]
        self.cursor.fetchall.side_effect = [[], [], [freeze_row(freeze_id=9)]]

    def test_freeze_moves_the_end_date_forward_by_its_length(self):
        self.happy_path()
        response = self.freeze(days=7)
        self.assertEqual(response.status_code, 201, response.text)
        (insert,) = self.calls("INSERT INTO membership_freezes")
        self.assertEqual(insert.args[1], (18, date(2099, 1, 5), date(2099, 1, 11)))
        (extend,) = self.calls("SET membership_expires_on = membership_expires_on + %s")
        self.assertEqual(extend.args[1], (7, 18))
        body = response.json()
        self.assertEqual(body["membership_expires_on"], "2099-02-07")
        self.assertEqual((body["allowed"], body["used"], body["remaining"]), (1, 1, 0))
        self.assertEqual(body["current"]["state"], "scheduled")
        self.assertIn("member.membership_frozen", str(self.cursor.execute.call_args_list))

    def test_member_row_is_locked_first(self):
        self.happy_path()
        self.freeze()
        self.assertIn("FOR UPDATE", self.cursor.execute.call_args_list[0].args[0])

    def test_length_must_be_7_to_21_days(self):
        for days in (6, 22):
            with self.subTest(days=days):
                response = self.freeze(days=days)
                self.assertEqual(response.status_code, 422)
                self.assertIn("Freeze length", response.json()["detail"])
        self.connect.assert_not_called()

    def test_21_days_is_allowed(self):
        self.happy_path()
        response = self.freeze(days=21)
        self.assertEqual(response.status_code, 201, response.text)
        (insert,) = self.calls("INSERT INTO membership_freezes")
        self.assertEqual(insert.args[1][2], date(2099, 1, 25))

    def test_cannot_start_in_the_past(self):
        self.cursor.fetchone.side_effect = [member()]
        response = self.freeze(starts_on=TODAY - timedelta(days=1))
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["detail"], "A freeze cannot start in the past.")

    def test_can_start_today(self):
        self.happy_path()
        self.assertEqual(self.freeze(starts_on=TODAY).status_code, 201)

    def test_cannot_start_more_than_30_days_ahead(self):
        self.cursor.fetchone.side_effect = [member(expires_on=date(2099, 12, 31))]
        response = self.freeze(starts_on=TODAY + timedelta(days=31))
        self.assertEqual(response.status_code, 422)
        self.assertIn("30 days", response.json()["detail"])

    def test_expired_membership_cannot_be_frozen(self):
        self.cursor.fetchone.side_effect = [member(expires_on=TODAY - timedelta(days=1))]
        response = self.freeze(starts_on=TODAY)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["detail"], "Your membership has ended. Renew it before freezing.")

    def test_must_start_before_the_membership_ends(self):
        self.cursor.fetchone.side_effect = [member(expires_on=date(2099, 1, 10))]
        response = self.freeze(starts_on=date(2099, 1, 11))
        self.assertEqual(response.status_code, 409)
        self.assertIn("2099-01-10", response.json()["detail"])

    def test_monthly_plan_allows_one_freeze_per_period(self):
        self.cursor.fetchone.side_effect = [member(plan="monthly")]
        self.cursor.fetchall.side_effect = [[freeze_row(starts_on=date(2098, 12, 10))]]  # finished, counts
        response = self.freeze()
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["detail"], "You have used all 1 freezes for this membership period.")
        self.assertEqual(self.calls("INSERT INTO membership_freezes"), [])

    def test_quarterly_plan_allows_two_and_annual_three(self):
        for plan, allowed in (("quarterly", 2), ("annual", 3)):
            with self.subTest(plan=plan):
                self.cursor.reset_mock()
                earlier = [freeze_row(freeze_id=i, starts_on=date(2098, 11, i)) for i in range(1, allowed)]
                self.cursor.fetchone.side_effect = [
                    member(plan=plan, expires_on=date(2099, 6, 30)), {"freeze_id": 9},
                    {"membership_expires_on": date(2099, 7, 7)},
                ]
                self.cursor.fetchall.side_effect = [earlier, [], earlier]
                self.assertEqual(self.freeze().status_code, 201)  # the last allowed one

                self.cursor.reset_mock()
                used_up = [freeze_row(freeze_id=i, starts_on=date(2098, 11, i)) for i in range(1, allowed + 1)]
                self.cursor.fetchone.side_effect = [member(plan=plan, expires_on=date(2099, 6, 30))]
                self.cursor.fetchall.side_effect = [used_up]
                response = self.freeze()
                self.assertEqual(response.status_code, 409)
                self.assertIn(f"all {allowed} freezes", response.json()["detail"])

    def test_freezes_from_an_earlier_period_and_cancelled_ones_do_not_count(self):
        self.cursor.fetchone.side_effect = [member(), {"freeze_id": 9}, {"membership_expires_on": date(2099, 2, 7)}]
        old = [
            freeze_row(freeze_id=1, starts_on=date(2098, 10, 1), counts=False),  # before the renewal
            freeze_row(freeze_id=2, starts_on=date(2098, 12, 20), status="cancelled", counts=False),
        ]
        self.cursor.fetchall.side_effect = [old, [], old]
        self.assertEqual(self.freeze().status_code, 201)

    def test_only_one_freeze_at_a_time(self):
        self.cursor.fetchone.side_effect = [member(plan="annual")]
        self.cursor.fetchall.side_effect = [[freeze_row(starts_on=date(2099, 1, 20))]]  # scheduled
        response = self.freeze()
        self.assertEqual(response.status_code, 409)
        self.assertIn("already have a freeze", response.json()["detail"])

    def test_booked_sessions_in_the_period_block_the_freeze(self):
        self.cursor.fetchone.side_effect = [member()]
        self.cursor.fetchall.side_effect = [[], [{"day": date(2099, 1, 6)}, {"day": date(2099, 1, 9)}]]
        response = self.freeze()
        self.assertEqual(response.status_code, 409)
        self.assertEqual(
            response.json()["detail"],
            "You have sessions booked during these dates: 2099-01-06, 2099-01-09. Cancel them or choose other dates.",
        )
        (busy,) = self.calls("FROM bookings b")
        self.assertIn("booking_participants", busy.args[0])  # accepted group sessions count too
        self.assertEqual(busy.args[1]["ends_on"], date(2099, 1, 11))
        self.assertEqual(self.calls("INSERT INTO membership_freezes"), [])

    def test_member_cannot_freeze_someone_else(self):
        response = self.freeze(member_id=19)
        self.assertEqual(response.status_code, 403)
        self.connect.assert_not_called()

    def test_reception_can_freeze_for_a_member(self):
        self.sign_in(role="receptionist")
        self.happy_path()
        self.assertEqual(self.freeze().status_code, 201)


class EndFreezeTests(FreezeTestCase):
    def end(self, freeze_id=3):
        return self.client.post(f"/members/18/freezes/{freeze_id}/end")

    def test_ending_a_running_freeze_returns_the_unused_days(self):
        # Frozen 2098-12-28 .. 2099-01-10 (14 days); ended on 2099-01-01, so frozen until yesterday.
        running = {"freeze_id": 3, "starts_on": date(2098, 12, 28), "ends_on": date(2099, 1, 10), "status": "active"}
        self.cursor.fetchone.side_effect = [member(), running, {"membership_expires_on": date(2099, 1, 21)}]
        self.cursor.fetchall.side_effect = [[freeze_row(starts_on=date(2098, 12, 28), days=4)]]
        response = self.end()
        self.assertEqual(response.status_code, 200, response.text)
        (shorten,) = self.calls("UPDATE membership_freezes SET ends_on")
        self.assertEqual(shorten.args[1], (date(2098, 12, 31), 3))
        (give_back,) = self.calls("SET membership_expires_on = membership_expires_on - %s")
        self.assertEqual(give_back.args[1], (10, 18))
        self.assertIn("member.freeze_ended_early", str(self.cursor.execute.call_args_list))
        self.assertEqual(response.json()["used"], 1)  # an early end still uses the freeze

    def test_cancelling_before_the_start_returns_every_day(self):
        scheduled = {"freeze_id": 3, "starts_on": date(2099, 1, 5), "ends_on": date(2099, 1, 11), "status": "active"}
        self.cursor.fetchone.side_effect = [member(), scheduled, {"membership_expires_on": date(2099, 1, 31)}]
        self.cursor.fetchall.side_effect = [[freeze_row(status="cancelled", counts=False)]]
        response = self.end()
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(len(self.calls("SET status = 'cancelled'")), 1)
        (give_back,) = self.calls("SET membership_expires_on = membership_expires_on - %s")
        self.assertEqual(give_back.args[1], (7, 18))
        self.assertEqual(response.json()["remaining"], 1)

    def test_cancelling_on_the_first_day_also_returns_every_day(self):
        starts_today = {"freeze_id": 3, "starts_on": TODAY, "ends_on": TODAY + timedelta(days=6), "status": "active"}
        self.cursor.fetchone.side_effect = [member(), starts_today, {"membership_expires_on": date(2099, 1, 31)}]
        self.cursor.fetchall.side_effect = [[]]
        self.assertEqual(self.end().status_code, 200)
        self.assertEqual(len(self.calls("SET status = 'cancelled'")), 1)

    def test_finished_or_cancelled_freeze_cannot_be_ended(self):
        for row in (
            {"freeze_id": 3, "starts_on": date(2098, 12, 1), "ends_on": date(2098, 12, 7), "status": "active"},
            {"freeze_id": 3, "starts_on": date(2099, 1, 5), "ends_on": date(2099, 1, 11), "status": "cancelled"},
        ):
            with self.subTest(row=row):
                self.cursor.reset_mock()
                self.cursor.fetchone.side_effect = [member(), row]
                response = self.end()
                self.assertEqual(response.status_code, 409)
                self.assertEqual(response.json()["detail"], "This freeze has already ended.")

    def test_unknown_freeze_is_404(self):
        self.cursor.fetchone.side_effect = [member(), None]
        self.assertEqual(self.end(99).status_code, 404)


class OverviewTests(FreezeTestCase):
    def test_overview_shows_allowance_current_and_history(self):
        self.cursor.fetchone.side_effect = [member(plan="annual")]
        self.cursor.fetchall.side_effect = [[
            freeze_row(freeze_id=2, starts_on=date(2098, 12, 30), days=10),  # running today
            freeze_row(freeze_id=1, starts_on=date(2098, 12, 1)),  # finished
        ]]
        response = self.client.get("/members/18/freezes")
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual((body["allowed"], body["used"], body["remaining"]), (3, 2, 1))
        self.assertEqual(body["current"]["freeze_id"], 2)
        self.assertEqual(body["current"]["state"], "active")
        self.assertEqual([f["state"] for f in body["history"]], ["active", "finished"])
        self.assertEqual((body["min_days"], body["max_days"]), (7, 21))


class FrozenDaysBlockBookingTests(unittest.TestCase):
    def test_database_freeze_error_becomes_a_clear_message(self):
        from app.bookings import database_error

        class FrozenError(Exception):
            sqlstate = "GB004"

        error = database_error(FrozenError())  # type: ignore[arg-type]
        self.assertEqual(error.status_code, 409)
        self.assertIn("frozen", error.detail)

    def test_booking_trigger_checks_active_freezes(self):
        from pathlib import Path

        sql = (Path(__file__).resolve().parents[1] / "sql" / "membership_freeze.sql").read_text(encoding="utf-8")
        self.assertIn("BEFORE INSERT ON bookings", sql)
        self.assertIn("ERRCODE = 'GB004'", sql)
        self.assertIn("f.status = 'active'", sql)

    def test_renewal_starts_a_new_freeze_allowance(self):
        from pathlib import Path

        admin = (Path(__file__).resolve().parents[1] / "app" / "admin.py").read_text(encoding="utf-8")
        self.assertIn("freeze_allowance_since = CURRENT_TIMESTAMP", admin)


if __name__ == "__main__":
    unittest.main()
