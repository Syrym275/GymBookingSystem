CREATE TABLE IF NOT EXISTS booking_waitlist (
    waitlist_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    member_id INTEGER NOT NULL REFERENCES members(member_id),
    booking_type VARCHAR(12) NOT NULL CHECK (booking_type IN ('training', 'hall_rental', 'combined')),
    trainer_id INTEGER NULL REFERENCES trainers(trainer_id),
    hall_id INTEGER NULL REFERENCES halls(hall_id),
    start_time TIMESTAMP NOT NULL,
    end_time TIMESTAMP NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'notified', 'cancelled')),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    notified_at TIMESTAMP NULL,
    CONSTRAINT chk_waitlist_time CHECK (end_time > start_time),
    CONSTRAINT chk_waitlist_resource CHECK (
        (booking_type = 'training' AND trainer_id IS NOT NULL AND hall_id IS NULL) OR
        (booking_type = 'hall_rental' AND trainer_id IS NULL AND hall_id IS NOT NULL) OR
        (booking_type = 'combined' AND trainer_id IS NOT NULL AND hall_id IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_waitlist_resource_time ON booking_waitlist
    (booking_type, trainer_id, hall_id, start_time, end_time) WHERE status = 'waiting';
CREATE INDEX IF NOT EXISTS idx_waitlist_member ON booking_waitlist(member_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_waitlist_open_request ON booking_waitlist
    (member_id, booking_type, COALESCE(trainer_id, 0), COALESCE(hall_id, 0), start_time, end_time)
    WHERE status <> 'cancelled';

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gym_app') THEN
        GRANT SELECT, INSERT, UPDATE ON TABLE booking_waitlist TO gym_app;
        GRANT USAGE, SELECT ON SEQUENCE booking_waitlist_waitlist_id_seq TO gym_app;
    END IF;
END
$$;
