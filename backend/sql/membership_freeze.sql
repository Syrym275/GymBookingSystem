-- Membership freeze: a member pauses their membership for 7-21 days, and the end date moves
-- forward by the same number of days. Run after group_sessions.sql. Safe to run more than once,
-- including on the shared Azure database that already has data.
--
-- Rules (checked in app/freezes.py):
--   * 7-21 days, starting today or up to 30 days ahead, and no later than the membership end date.
--   * Freezes per paid period: monthly 1, quarterly 2, annual 3. Renewing the membership
--     (admin "extend") starts a new period with a fresh allowance.
--   * One freeze at a time, and none over days with booked sessions.
--   * Ending a freeze early gives the unused days back. Cancelling it before it starts
--     gives every day back and does not use up a freeze.

CREATE TABLE IF NOT EXISTS membership_freezes (
    freeze_id  INTEGER     GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    member_id  INTEGER     NOT NULL REFERENCES members(member_id) ON DELETE CASCADE,
    starts_on  DATE        NOT NULL,  -- first frozen day
    ends_on    DATE        NOT NULL,  -- last frozen day (moves earlier if the freeze is ended early)
    status     VARCHAR(10) NOT NULL DEFAULT 'active',  -- 'cancelled' = called off before it started
    created_at TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_freeze_status CHECK (status IN ('active', 'cancelled')),
    -- At most 21 days. Ending early can make it shorter than 7, so the minimum is checked only when booking a freeze.
    CONSTRAINT chk_freeze_length CHECK (ends_on >= starts_on AND ends_on - starts_on < 21)
);

CREATE INDEX IF NOT EXISTS idx_membership_freezes_member
    ON membership_freezes (member_id, status, ends_on);

-- Start of the current paid period: freezes made since then count toward the allowance.
ALTER TABLE members
    ADD COLUMN IF NOT EXISTS freeze_allowance_since TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- No sessions on frozen days, whoever creates the booking (member, reception or admin).
-- The name sorts after bookings_check_rules, so it runs after that trigger has locked the
-- member's row. Creating a freeze locks the same row, so the two cannot race.
CREATE OR REPLACE FUNCTION check_membership_freeze() RETURNS trigger AS $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM membership_freezes f
        WHERE f.member_id = NEW.member_id
          AND f.status = 'active'
          AND NEW.start_time < (f.ends_on + 1)::timestamp
          AND NEW.end_time > f.starts_on::timestamp
    ) THEN
        RAISE EXCEPTION 'GB004: membership of member % is frozen at %', NEW.member_id, NEW.start_time
              USING ERRCODE = 'GB004';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS bookings_check_rules_freeze ON bookings;
CREATE TRIGGER bookings_check_rules_freeze
    BEFORE INSERT ON bookings
    FOR EACH ROW EXECUTE FUNCTION check_membership_freeze();
