-- A short code to pair a guardian's phone with, to be read out over a call.
--
-- access_token stays what the paired phone holds, so phones paired before this
-- keep working. The code is only a way to be given that token: eight digits,
-- for 24 hours, gone as soon as the phone has paired.
ALTER TABLE emergency_contacts ADD COLUMN IF NOT EXISTS pair_code TEXT;
ALTER TABLE emergency_contacts ADD COLUMN IF NOT EXISTS pair_code_until TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS emergency_contacts_pair_code ON emergency_contacts (pair_code) WHERE pair_code IS NOT NULL;
