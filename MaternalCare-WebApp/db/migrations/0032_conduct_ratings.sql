-- Hidden ratings: a mother rates her doctor, a doctor rates a patient.
--
-- Only an admin reads them. The person rated is never shown one, nor told
-- that it exists. A row per rating rather than one that is overwritten: an
-- old complaint must still be there after a better visit. Averages use the
-- newest rating each author gave each person.

CREATE TABLE IF NOT EXISTS conduct_ratings (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- who wrote it; the other one of the pair is who it is about
  author      TEXT        NOT NULL CHECK (author IN ('mother', 'doctor')),
  mother_id   INTEGER     NOT NULL REFERENCES users(id)   ON DELETE CASCADE,
  doctor_id   INTEGER     NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  stars       INTEGER     NOT NULL CHECK (stars BETWEEN 1 AND 5),
  -- what went wrong, from the list in conductModel.js; empty for most
  concerns    TEXT[]      NOT NULL DEFAULT '{}',
  comment     TEXT        CHECK (comment IS NULL OR length(comment) BETWEEN 1 AND 1000),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- the admin who dealt with it, and what they did
  reviewed_at TIMESTAMPTZ,
  reviewed_by INTEGER     REFERENCES users(id) ON DELETE SET NULL,
  review_note TEXT
);

CREATE INDEX IF NOT EXISTS conduct_ratings_pair
  ON conduct_ratings (doctor_id, mother_id, author, created_at DESC);
CREATE INDEX IF NOT EXISTS conduct_ratings_mother ON conduct_ratings (mother_id);
CREATE INDEX IF NOT EXISTS conduct_ratings_recent ON conduct_ratings (created_at DESC);

ALTER TABLE conduct_ratings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON conduct_ratings FROM anon, authenticated;

-- Admins now decide what is reported on the community board. The old
-- reviewed_by points at doctors and keeps the decisions clinicians made.
ALTER TABLE content_reports
  ADD COLUMN IF NOT EXISTS reviewed_by_admin INTEGER REFERENCES users(id) ON DELETE SET NULL;
