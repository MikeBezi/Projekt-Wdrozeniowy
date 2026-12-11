ALTER TABLE matches ADD COLUMN IF NOT EXISTS employer_status VARCHAR(20) NOT NULL DEFAULT 'pending';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'matches_employer_status_check'
  ) THEN
    ALTER TABLE matches
      ADD CONSTRAINT matches_employer_status_check
      CHECK (employer_status IN ('pending', 'accepted', 'rejected'));
  END IF;
END $$;
