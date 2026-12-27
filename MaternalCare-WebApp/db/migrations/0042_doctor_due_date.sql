-- The expected delivery date as her doctor gives it, usually from a scan.
--
-- Everything about a pregnancy is worked out from lmp, so the doctor's date is
-- stored as the lmp it implies (280 days before) and the week, trimester,
-- vaccine dates and countdown all follow it. edd_set_at says the doctor's date
-- is the one in use; own_lmp keeps hers meanwhile, so it can be put back.
ALTER TABLE pregnancies ADD COLUMN IF NOT EXISTS own_lmp DATE;
ALTER TABLE pregnancies ADD COLUMN IF NOT EXISTS edd_set_by INTEGER REFERENCES doctors(id) ON DELETE SET NULL;
ALTER TABLE pregnancies ADD COLUMN IF NOT EXISTS edd_set_at TIMESTAMPTZ;
