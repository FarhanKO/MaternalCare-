-- Which clinician assigned a reminder, as an id rather than only a name.
--
-- `assigned_by` held the clinician's display name, and it came from the
-- request body: a clinician could sign a reminder with another clinician's
-- name, and a mother could add one to her own reminders and then be unable to
-- delete it. The server now fills both columns from the signed-in clinician.
--
-- The id is what the rules need: only the clinician who assigned a reminder
-- can remove it, and the mother can remove it herself once her care with that
-- clinician has ended or their account is gone (ON DELETE SET NULL). The name
-- stays, because it is what she reads on the reminder.

ALTER TABLE reminders
  ADD COLUMN IF NOT EXISTS assigned_doctor_id INTEGER
    REFERENCES doctors(id) ON DELETE SET NULL;

-- Rows written before this: link them where the name names exactly one
-- clinician. An ambiguous or unknown name stays NULL, which leaves the
-- reminder removable by her rather than by nobody.
UPDATE reminders r
   SET assigned_doctor_id = d.id
  FROM doctors d
 WHERE r.assigned_by IS NOT NULL
   AND r.assigned_doctor_id IS NULL
   AND d.name = r.assigned_by
   AND (SELECT count(*) FROM doctors d2 WHERE d2.name = r.assigned_by) = 1;

CREATE INDEX IF NOT EXISTS reminders_assigned_doctor_idx
  ON reminders (assigned_doctor_id, user_id)
  WHERE assigned_doctor_id IS NOT NULL;
