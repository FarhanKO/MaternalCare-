-- Pictures added during a consultation call: a photographed prescription, a
-- report, or what was drawn on the whiteboard.
--
-- Each is a document on the patient's record, so a prescription shows up among
-- her prescriptions by its date with nothing copied. A picture kept only with
-- the notes has the kind 'note': the two people on that call see it, and the
-- document lists leave it out.
ALTER TABLE documents DROP CONSTRAINT IF EXISTS documents_kind_check;
ALTER TABLE documents ADD CONSTRAINT documents_kind_check CHECK (kind IN ('prescription', 'report', 'note'));

ALTER TABLE documents ADD COLUMN IF NOT EXISTS call_id INTEGER REFERENCES video_calls(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS documents_call_idx ON documents (call_id) WHERE call_id IS NOT NULL;

-- Files live on disk, and on a host without a persistent disk they vanish at
-- each restart. A prescription written on a call has no paper original with
-- the patient to photograph again, so its bytes are kept here as well and the
-- file is written back when it is missing.
ALTER TABLE documents ADD COLUMN IF NOT EXISTS kept BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS document_bytes (
  document_id INTEGER PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
  bytes       BYTEA NOT NULL
);
ALTER TABLE document_bytes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON document_bytes FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON document_bytes FROM anon, authenticated;
  END IF;
END $$;
