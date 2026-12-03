-- ============================================================================
-- Migration 016: Dynamic Restaurant Menu Description & MAATIDUM Configuration
-- Reuses existing restaurants.tagline column for configurable menu descriptions
-- ============================================================================

ALTER TABLE restaurants
  ADD COLUMN IF NOT EXISTS tagline VARCHAR(255);

UPDATE restaurants
SET
  tagline = 'BIRYANI''s-PULAO''s-CURRIE''s-ROTI''s',
  updated_at = NOW()
WHERE LOWER(slug) = 'maatidum'
   OR LOWER(name) = 'maatidum';
