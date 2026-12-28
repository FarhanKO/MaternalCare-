-- Checking a clinician: which country's register the licence is on, each
-- degree on its own, optional pictures, and a record of who checked what.

-- 1. The licence belongs to a country. The key is the number as every way of
-- writing it comes out: "A-12345", "a 12345" and "12345" are one BMDC licence.
ALTER TABLE doctors
  ADD COLUMN IF NOT EXISTS license_country    TEXT NOT NULL DEFAULT 'BD' CHECK (license_country ~ '^[A-Z]{2}$'),
  -- only for a country we hold no register for (XX): "Norway, Helsedirektoratet"
  ADD COLUMN IF NOT EXISTS license_council    TEXT,
  ADD COLUMN IF NOT EXISTS license_key        TEXT,
  ADD COLUMN IF NOT EXISTS license_expires_on DATE,
  -- what the automatic look-up answered, and when
  ADD COLUMN IF NOT EXISTS register_check     JSONB,
  -- a verified clinician's new name, specialty or years, until an admin agrees
  ADD COLUMN IF NOT EXISTS proposed           JSONB;

UPDATE doctors SET license_key = 'BD:' || regexp_replace(
  upper(regexp_replace(license_no, '[^A-Za-z0-9]', '', 'g')), '^([0-9]{1,6})$', 'A\1')
 WHERE license_no IS NOT NULL AND license_key IS NULL;
-- the same number typed two ways was accepted until now: the verified entry,
-- or else the oldest, keeps the key, so that the index can be made
UPDATE doctors d SET license_key = NULL
 WHERE license_key IS NOT NULL AND EXISTS (
   SELECT 1 FROM doctors o WHERE o.license_key = d.license_key AND o.id <> d.id
      AND (o.verified_at IS NULL, o.id) < (d.verified_at IS NULL, d.id));
DROP INDEX IF EXISTS doctors_license_key;
CREATE UNIQUE INDEX IF NOT EXISTS doctors_license_once ON doctors (license_key) WHERE license_key IS NOT NULL;

-- 2. One row per degree. Only a confirmed one is shown to mothers, or counts
-- towards the fee and the ranking, at the level the admin confirmed it at.
CREATE TABLE IF NOT EXISTS doctor_degrees (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  doctor_id   INTEGER     NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  title       TEXT        NOT NULL,
  institution TEXT,
  level       TEXT        NOT NULL DEFAULT 'other' CHECK (level IN ('basic', 'diploma', 'doctorate', 'fellowship', 'other')),
  status      TEXT        NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed', 'confirmed', 'refused')),
  -- where the admin saw it, or why it was refused
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  checked_at  TIMESTAMPTZ,
  checked_by  INTEGER     REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS doctor_degrees_doctor_fk ON doctor_degrees (doctor_id);
CREATE INDEX IF NOT EXISTS doctor_degrees_by_fk     ON doctor_degrees (checked_by);
CREATE UNIQUE INDEX IF NOT EXISTS doctor_degrees_once ON doctor_degrees (doctor_id, lower(title)) WHERE status <> 'refused';

-- 3. Pictures that help the check, all optional. The bytes are here and not on
-- the server's disk, which is wiped at every deploy. Only the clinician and an
-- admin can open one; the identity card and the selfie are deleted once the
-- clinician is verified.
CREATE TABLE IF NOT EXISTS doctor_proofs (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  doctor_id   INTEGER     NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  degree_id   INTEGER     REFERENCES doctor_degrees(id) ON DELETE CASCADE,
  kind        TEXT        NOT NULL CHECK (kind IN ('certificate', 'business-card', 'licence-card', 'id-card', 'selfie')),
  mime        TEXT        NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size        INTEGER     NOT NULL,
  bytes       BYTEA       NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((kind = 'certificate') = (degree_id IS NOT NULL))
);
-- one of each: a new picture takes the old one's place
CREATE UNIQUE INDEX IF NOT EXISTS doctor_proofs_one_degree ON doctor_proofs (degree_id) WHERE degree_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS doctor_proofs_one_kind   ON doctor_proofs (doctor_id, kind) WHERE degree_id IS NULL;

-- 4. What was decided, by whom and how it was checked. Rows are only added.
CREATE TABLE IF NOT EXISTS doctor_checks (
  id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  doctor_id  INTEGER     NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  -- null: the automatic look-up, or this migration
  admin_id   INTEGER     REFERENCES users(id) ON DELETE SET NULL,
  what       TEXT        NOT NULL CHECK (what IN ('register', 'verified', 'rejected', 'degree-confirmed', 'degree-refused', 'change-accepted', 'change-refused')),
  detail     TEXT,
  at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS doctor_checks_doctor_fk ON doctor_checks (doctor_id, id);
CREATE INDEX IF NOT EXISTS doctor_checks_admin_fk  ON doctor_checks (admin_id);

ALTER TABLE doctor_degrees ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctor_proofs  ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctor_checks  ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON doctor_degrees, doctor_proofs, doctor_checks FROM anon, authenticated;

-- 5. The degrees already typed in one line become rows. Those of a verified
-- clinician stay counted, so nobody's fee moves today; the note says they
-- were never looked up one by one. "FCPS (Part-1)" is not a fellowship.
CREATE OR REPLACE FUNCTION split_doctor_degrees() RETURNS void
LANGUAGE sql SET search_path = public AS $$
  INSERT INTO doctor_degrees (doctor_id, title, level, status, note)
  SELECT d.id, t.title,
         CASE WHEN t.title ~* '(\mpart\M|\mcourse|\mthesis|\mtraining|\mtrainee|\mPGT\M|\mBHS\M)' THEN 'other'
              WHEN t.title ~* '\m(FCPS|MRCOG|FRCOG)\M'      THEN 'fellowship'
              WHEN t.title ~* '\m(MD|MS|MRCPCH)\M'          THEN 'doctorate'
              WHEN t.title ~* '\m(DGO|DCH|MPH)\M'           THEN 'diploma'
              WHEN t.title ~* '\m(MBBS|MBChB|BDS)\M'        THEN 'basic'
              ELSE 'other' END,
         CASE WHEN d.verified_at IS NULL THEN 'claimed' ELSE 'confirmed' END,
         CASE WHEN d.verified_at IS NULL THEN NULL ELSE 'On the list before degrees were checked one by one' END
    FROM doctors d
   CROSS JOIN LATERAL (
     SELECT DISTINCT ON (lower(btrim(x))) left(btrim(x), 120) AS title, n
       FROM regexp_split_to_table(d.qualification, ',\s*(?![^(]*\))') WITH ORDINALITY AS s(x, n)
      WHERE length(btrim(x)) >= 2
      ORDER BY lower(btrim(x)), n
   ) t
   WHERE NOT EXISTS (SELECT 1 FROM doctor_degrees g WHERE g.doctor_id = d.id)
   ORDER BY d.id, t.n;
$$;
REVOKE ALL ON FUNCTION split_doctor_degrees() FROM PUBLIC;
SELECT split_doctor_degrees();
