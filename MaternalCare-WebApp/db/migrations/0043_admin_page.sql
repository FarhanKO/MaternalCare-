-- What the admin page counts that nothing recorded before.

-- 1. When an account was made. Older accounts get the earliest trace they left;
-- where there is none it stays empty rather than guessed.
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ;
UPDATE users u SET created_at = LEAST(
  u.terms_accepted_at,
  u.last_login_at,
  (SELECT min(created_at)   FROM sessions     WHERE user_id = u.id),
  (SELECT min(registered_at) FROM doctors     WHERE user_id = u.id),
  (SELECT min(requested_at) FROM appointments WHERE user_id = u.id),
  (SELECT min(sent_at)      FROM messages     WHERE user_id = u.id),
  (SELECT min(created_at)   FROM posts        WHERE user_id = u.id),
  (SELECT min(triggered_at) FROM sos_alerts   WHERE user_id = u.id)
) WHERE u.created_at IS NULL;
ALTER TABLE users ALTER COLUMN created_at SET DEFAULT now();

-- 2. An account an admin has suspended cannot sign in until it is restored.
ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended_reason TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended_by INTEGER REFERENCES users(id) ON DELETE SET NULL;

-- 3. The days somebody opened the app: one row a day, never the hour, the
-- page or what they did there. Sessions are deleted when they end, so they
-- cannot answer "who came back".
CREATE TABLE IF NOT EXISTS active_days (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day     DATE    NOT NULL,
  -- 'earlier': before this table existed, a day they saved something
  via     TEXT    NOT NULL CHECK (via IN ('web', 'app', 'earlier')),
  PRIMARY KEY (user_id, day, via)
);
CREATE INDEX IF NOT EXISTS active_days_day_idx ON active_days (day);
ALTER TABLE active_days ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON active_days FROM anon, authenticated;

INSERT INTO active_days (user_id, day, via)
SELECT DISTINCT user_id, day, 'earlier' FROM (
  SELECT user_id, date AS day FROM daily_logs
  UNION ALL SELECT user_id, date FROM vitals
  UNION ALL SELECT user_id, date FROM symptom_days
  UNION ALL SELECT user_id, (requested_at AT TIME ZONE 'Asia/Dhaka')::date FROM appointments
  UNION ALL SELECT user_id, (sent_at AT TIME ZONE 'Asia/Dhaka')::date FROM messages WHERE sender = 'mother'
  UNION ALL SELECT user_id, (created_at AT TIME ZONE 'Asia/Dhaka')::date FROM posts
  UNION ALL SELECT user_id, (created_at AT TIME ZONE 'Asia/Dhaka')::date FROM sessions
) x WHERE user_id IS NOT NULL AND day IS NOT NULL AND day <= CURRENT_DATE
ON CONFLICT DO NOTHING;

-- 4. Money an admin confirmed for a plan. Its own table, because it is the
-- books: it outlives the account, without the name (accountModel.purgeDue).
CREATE TABLE IF NOT EXISTS plan_payments (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     INTEGER     REFERENCES users(id) ON DELETE SET NULL,
  plan        TEXT        NOT NULL CHECK (plan IN ('care', 'care-plus')),
  months      INTEGER     NOT NULL CHECK (months BETWEEN 1 AND 12),
  amount_bdt  INTEGER     NOT NULL CHECK (amount_bdt BETWEEN 0 AND 100000),
  note        TEXT,
  recorded_by INTEGER     REFERENCES users(id) ON DELETE SET NULL,
  paid_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS plan_payments_paid_idx ON plan_payments (paid_at DESC);
CREATE INDEX IF NOT EXISTS plan_payments_user_fk  ON plan_payments (user_id);
CREATE INDEX IF NOT EXISTS plan_payments_admin_fk ON plan_payments (recorded_by);
CREATE INDEX IF NOT EXISTS users_suspended_by_fk  ON users (suspended_by);
ALTER TABLE plan_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON plan_payments FROM anon, authenticated;
