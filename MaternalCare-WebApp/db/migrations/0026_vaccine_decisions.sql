-- A clinician's decision about one vaccine for one person.
--
-- The vaccine plan is worked out by rules (models/vaccinePlanModel.js): her
-- stage, pregnancy week, each child's age, the record and her answers. Rules
-- cannot know everything a clinician knows — a scan result, a blood test, a
-- reaction last time — so a linked clinician can overrule any suggestion, and
-- the plan applies these last so they always win.
--
-- One row per vaccine per person (the mother, or one of her children): a
-- second decision replaces the first. child_id is NULL for her own vaccines,
-- which is why the uniqueness is on COALESCE(child_id, 0) rather than the
-- column — NULLs never collide in a plain unique constraint.

CREATE TABLE IF NOT EXISTS vaccine_decisions (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  child_id    INTEGER          REFERENCES children(id) ON DELETE CASCADE,
  vaccine_id  TEXT    NOT NULL CHECK (vaccine_id ~ '^[a-z][a-z0-9-]{1,30}$'),
  decision    TEXT    NOT NULL CHECK (decision IN ('recommend', 'not-needed', 'postpone', 'given')),
  note        TEXT             CHECK (char_length(note) <= 280),
  until       DATE,
  decided_by  INTEGER          REFERENCES users(id)    ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS vaccine_decisions_one_per_vaccine
  ON vaccine_decisions (user_id, (COALESCE(child_id, 0)), vaccine_id);

-- Same lock-down as every other table (0002): the API reaches it through the
-- server's own connection, never through PostgREST.
ALTER TABLE vaccine_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON vaccine_decisions FROM anon, authenticated;
