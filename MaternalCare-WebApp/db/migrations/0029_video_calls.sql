-- Video consultations: a clinician calls a patient, never the other way round.
--
-- The media itself goes through LiveKit; nothing of it is stored here. What
-- is stored is who called whom and when, so either side can see the call
-- afterwards, and each person's own notes and summary for it.
--
-- Lifecycle: ringing → active → ended
--                    → missed     (nobody answered within the ring window)
--                    → declined   (she said no)
--                    → cancelled  (the clinician hung up before she answered)
--
-- A clinician may only start a call with a patient whose visit they accepted
-- and whose care has not been ended (patientModel.assignability). That rule
-- lives in the model; the table's job is to make the state impossible to
-- tangle: one live call per clinician and per patient at a time.

CREATE TABLE IF NOT EXISTS video_calls (
  id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- the LiveKit room: random, never derived from an id, so it cannot be guessed
  room            TEXT        NOT NULL UNIQUE,
  doctor_id       INTEGER     NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  mother_id       INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  appointment_id  INTEGER     REFERENCES appointments(id) ON DELETE SET NULL,
  status          TEXT        NOT NULL DEFAULT 'ringing'
                    CHECK (status IN ('ringing', 'active', 'ended', 'missed', 'declined', 'cancelled')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  answered_at     TIMESTAMPTZ,
  ended_at        TIMESTAMPTZ,
  ended_by        TEXT        CHECK (ended_by IN ('doctor', 'mother', 'system')),
  CHECK (answered_at IS NULL OR answered_at >= created_at),
  CHECK (ended_at IS NULL OR ended_at >= created_at)
);

-- one live call at a time on each side: a second "start call" while the
-- first is still ringing must not ring her twice
CREATE UNIQUE INDEX IF NOT EXISTS video_calls_one_live_per_doctor
  ON video_calls (doctor_id) WHERE status IN ('ringing', 'active');
CREATE UNIQUE INDEX IF NOT EXISTS video_calls_one_live_per_mother
  ON video_calls (mother_id) WHERE status IN ('ringing', 'active');

CREATE INDEX IF NOT EXISTS video_calls_mother_recent ON video_calls (mother_id, created_at DESC);
CREATE INDEX IF NOT EXISTS video_calls_doctor_recent ON video_calls (doctor_id, created_at DESC);

-- Each participant's own notes and summary. Private to the writer: the
-- clinician's clinical notes are not shown to her, and hers are not shown
-- to the clinician. One row per person per call.
CREATE TABLE IF NOT EXISTS video_call_notes (
  call_id         INTEGER     NOT NULL REFERENCES video_calls(id) ON DELETE CASCADE,
  user_id         INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  notes           TEXT        NOT NULL DEFAULT '' CHECK (length(notes) <= 20000),
  summary         TEXT        NOT NULL DEFAULT '' CHECK (length(summary) <= 8000),
  -- 'ai' drafted by MedGemma, 'draft' drafted from her notes without AI,
  -- 'own' written or edited by the person
  summary_source  TEXT        CHECK (summary_source IN ('ai', 'draft', 'own')),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (call_id, user_id)
);

ALTER TABLE video_calls      ENABLE ROW LEVEL SECURITY;
ALTER TABLE video_call_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON video_calls, video_call_notes FROM anon, authenticated;
