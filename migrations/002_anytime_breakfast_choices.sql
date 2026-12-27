-- Additive migration: support anytime additions and employee suggestions.
-- Existing records remain approved and active by default.
ALTER TABLE fatarna.breakfast_items ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;
ALTER TABLE fatarna.breakfast_items ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'approved';
ALTER TABLE fatarna.breakfast_items ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'breakfast_items_approval_status_check' AND conrelid = 'fatarna.breakfast_items'::regclass) THEN
    ALTER TABLE fatarna.breakfast_items ADD CONSTRAINT breakfast_items_approval_status_check CHECK (approval_status IN ('pending', 'approved', 'rejected'));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_fatarna_breakfast_items_active_status ON fatarna.breakfast_items (breakfast_day_id, is_active, approval_status);
