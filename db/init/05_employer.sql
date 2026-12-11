ALTER TABLE job_offers ADD COLUMN IF NOT EXISTS owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_job_offers_owner ON job_offers(owner_id);

UPDATE job_offers
SET owner_id = (SELECT id FROM users WHERE login = 'pracodawca')
WHERE owner_id IS NULL
  AND EXISTS (SELECT 1 FROM users WHERE login = 'pracodawca');
