-- Sign-in limit per network address, against trying one password on many emails ("password spraying").
-- Run after login_lockout.sql. Safe to run more than once.

-- One row per IP address that has failed to sign in recently. Same shape as login_lockouts.
-- After 20 failures within 15 minutes the address may not sign in for 15 minutes, whatever email it uses.
-- A successful sign-in takes back only its own attempt, so it cannot reset the count.
CREATE TABLE IF NOT EXISTS login_ip_lockouts (
    ip                VARCHAR(64) PRIMARY KEY,
    failed_count      INTEGER   NOT NULL DEFAULT 0,
    window_started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    locked_until      TIMESTAMP
);
