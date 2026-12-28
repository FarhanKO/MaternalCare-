-- Which calls were analysed: turned into a written summary.
--
-- A mother's plan pays for a number of them a month (config/plans.js,
-- callsPerMonth). One call is one, however many times its summary is written
-- again and although the doctor gets one too, so it is marked on the call.

ALTER TABLE video_calls ADD COLUMN IF NOT EXISTS analysed_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS video_calls_analysed_idx ON video_calls (mother_id, answered_at) WHERE analysed_at IS NOT NULL;
