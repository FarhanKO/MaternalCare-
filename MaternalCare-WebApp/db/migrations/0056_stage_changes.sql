-- One account through every stage: planning, pregnant, new mother, parent.
--
-- The stage was one word on her account, written over each time, and her
-- pregnancy one row, written over by the next pregnancy. Now each change is
-- kept, a pregnancy that is over says so, and it is put aside when a new one
-- begins. Nothing she has logged is touched by a change.
-- models/stageModel.js does the moving and decides when to ask.

-- A pregnancy that is over. The row stays where it is until the next one.
ALTER TABLE pregnancies ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;
ALTER TABLE pregnancies ADD COLUMN IF NOT EXISTS ended_on  DATE;
ALTER TABLE pregnancies ADD COLUMN IF NOT EXISTS outcome   TEXT;
ALTER TABLE pregnancies DROP CONSTRAINT IF EXISTS pregnancies_outcome_check;
ALTER TABLE pregnancies ADD CONSTRAINT pregnancies_outcome_check CHECK (outcome IN ('birth', 'loss', 'unknown'));

-- The ones before it.
CREATE TABLE IF NOT EXISTS past_pregnancies (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lmp           DATE        NOT NULL,
  height_cm     REAL,
  pre_weight_kg REAL,
  multiples     TEXT,
  outcome       TEXT        NOT NULL DEFAULT 'unknown' CHECK (outcome IN ('birth', 'loss', 'unknown')),
  ended_on      DATE,
  closed_at     TIMESTAMPTZ,
  archived_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS past_pregnancies_user_fk ON past_pregnancies (user_id);

-- Every change of stage, with what stood before it, so that one pressed by
-- mistake can be taken back within a day.
CREATE TABLE IF NOT EXISTS stage_changes (
  id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  from_stage TEXT        NOT NULL,
  to_stage   TEXT        NOT NULL,
  before     JSONB       NOT NULL DEFAULT '{}'::jsonb,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  undone_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS stage_changes_user_idx ON stage_changes (user_id, changed_at DESC);

-- When she is next asked whether something has changed. On the account and not
-- in the browser: asked on her phone, she is not asked again on the website.
CREATE TABLE IF NOT EXISTS stage_asks (
  user_id   INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  stage     TEXT    NOT NULL,
  since     DATE    NOT NULL,
  next_on   DATE,
  laters    INTEGER NOT NULL DEFAULT 0,
  never     BOOLEAN NOT NULL DEFAULT FALSE,
  pushed_on DATE
);

-- After losing a baby: the baby stays on her record and off every screen.
ALTER TABLE children ADD COLUMN IF NOT EXISTS lost_at TIMESTAMPTZ;

-- Pregnancies that were already over when this was added.
UPDATE pregnancies p
   SET closed_at = now(),
       outcome   = CASE WHEN u.stage = 'loss' THEN 'loss' WHEN b.dob IS NOT NULL THEN 'birth' ELSE 'unknown' END,
       ended_on  = CASE WHEN u.stage <> 'loss' THEN b.dob END
  FROM users u
  LEFT JOIN LATERAL (
    SELECT max(c.dob) AS dob FROM children c JOIN pregnancies q ON q.user_id = c.user_id
     WHERE c.user_id = u.id AND c.dob > q.lmp AND c.dob <= q.lmp + 320
  ) b ON TRUE
 WHERE u.id = p.user_id AND p.closed_at IS NULL AND u.stage NOT IN ('pregnant', 'general');

ALTER TABLE past_pregnancies ENABLE ROW LEVEL SECURITY;
ALTER TABLE stage_changes    ENABLE ROW LEVEL SECURITY;
ALTER TABLE stage_asks       ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON past_pregnancies, stage_changes, stage_asks FROM anon, authenticated;
