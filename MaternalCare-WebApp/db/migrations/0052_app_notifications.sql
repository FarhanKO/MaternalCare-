-- Notifications in the Android app.
--
-- app_devices: a phone that may be told something while the app is closed.
-- Signing out ends the session and takes the phone with it. A session that
-- only went stale is let go first (authModel.purgeExpired), so a doctor who
-- has not opened the app since yesterday still hears that a patient wrote.
CREATE TABLE IF NOT EXISTS app_devices (
  token        TEXT        PRIMARY KEY,
  user_id      INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id   TEXT        REFERENCES sessions(id) ON DELETE CASCADE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS app_devices_user_fk ON app_devices (user_id);
CREATE INDEX IF NOT EXISTS app_devices_session_fk ON app_devices (session_id);

-- reminder_done: she pressed "Taken" or "Done" on one occurrence of a reminder.
CREATE TABLE IF NOT EXISTS reminder_done (
  reminder_id   INTEGER     NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,
  occurrence_at TIMESTAMPTZ NOT NULL,
  done_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (reminder_id, occurrence_at)
);

ALTER TABLE app_devices   ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminder_done ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_devices, reminder_done FROM anon, authenticated;
