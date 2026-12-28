-- A mother has written and her doctor has not answered: when the doctor was
-- last reminded of that conversation, so nobody is reminded all day long.
-- models/replyReminderModel.js decides when.
CREATE TABLE IF NOT EXISTS reply_reminders (
  user_id     INTEGER     NOT NULL REFERENCES users(id)   ON DELETE CASCADE,
  doctor_id   INTEGER     NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  reminded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, doctor_id)
);
CREATE INDEX IF NOT EXISTS reply_reminders_doctor_fk ON reply_reminders (doctor_id);

ALTER TABLE reply_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON reply_reminders FROM anon, authenticated;
