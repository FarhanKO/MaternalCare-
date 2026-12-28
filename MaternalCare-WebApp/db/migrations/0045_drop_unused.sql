-- What the database still held and nothing reads any more.

-- A directory of four real hospitals with made-up phone numbers. 0008 was
-- written to remove it and never ran on the live database.
DROP TABLE IF EXISTS hospitals;

-- Counted now, not stored: hearts are the rows of post_hearts, "answered" is a
-- clinician's reply, and a doctor's patients are their bookings.
ALTER TABLE posts DROP COLUMN IF EXISTS hearts;
ALTER TABLE posts DROP COLUMN IF EXISTS clinician_answered;
ALTER TABLE doctors DROP COLUMN IF EXISTS patients;

-- Visits are online, so there is no distance.
ALTER TABLE doctors DROP COLUMN IF EXISTS distance_km;

-- Only the demo data ever wrote these, so a doctor read last August's date as
-- the next visit. Both come from appointments now.
ALTER TABLE users DROP COLUMN IF EXISTS last_visit;
ALTER TABLE users DROP COLUMN IF EXISTS next_visit;

-- Admins moderate: the decision is kept in reviewed_by_admin.
ALTER TABLE content_reports DROP COLUMN IF EXISTS reviewed_by;

-- Each repeats the start of a unique index on the same table.
DROP INDEX IF EXISTS post_hearts_post_idx;  -- post_hearts (post_id, user_id)
DROP INDEX IF EXISTS child_logs_recent_idx; -- child_logs (child_id, date)
