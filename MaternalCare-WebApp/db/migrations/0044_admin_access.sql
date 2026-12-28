-- Who may become an admin, kept by the database itself and not only by the code.

-- 1. An invitation from one admin to an email address. The link holds a random
-- token; only its hash is here. It works once, until it expires, and only while
-- the admin who sent it is still one.
CREATE TABLE IF NOT EXISTS admin_invites (
  id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email        TEXT        NOT NULL CHECK (email = lower(email)),
  token_hash   TEXT        NOT NULL UNIQUE,
  invited_by   INTEGER     REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at   TIMESTAMPTZ NOT NULL,
  cancelled_at TIMESTAMPTZ,
  used_at      TIMESTAMPTZ,
  user_id      INTEGER     REFERENCES users(id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS admin_invites_one_open ON admin_invites (email) WHERE used_at IS NULL AND cancelled_at IS NULL;
CREATE INDEX IF NOT EXISTS admin_invites_by_fk   ON admin_invites (invited_by);
CREATE INDEX IF NOT EXISTS admin_invites_user_fk ON admin_invites (user_id);
ALTER TABLE admin_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON admin_invites FROM anon, authenticated;

-- 2. An account keeps the role it was made with, for good. A new admin is
-- refused unless the same transaction named that very email first, which only
-- an accepted invitation and db/create-admin.js do.
CREATE OR REPLACE FUNCTION guard_account_role() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'The role of an account cannot be changed' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.role = 'admin'
    AND lower(NEW.email) IS DISTINCT FROM NULLIF(current_setting('app.new_admin', true), '') THEN
    RAISE EXCEPTION 'An admin account needs an invitation from an admin' USING ERRCODE = '42501';
  ELSIF NEW.role = 'admin' AND NEW.email IS NULL THEN
    RAISE EXCEPTION 'An admin account needs an email address' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION guard_account_role() FROM PUBLIC;
DROP TRIGGER IF EXISTS users_role_guard ON users;
CREATE TRIGGER users_role_guard BEFORE INSERT OR UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION guard_account_role();
