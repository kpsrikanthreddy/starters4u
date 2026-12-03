-- ============================================================================
-- Migration 017: Independent Restaurant/Outlet User Management (Username Login)
-- Adds optional unique login username to restaurant_users while preserving all
-- existing accounts, emails, roles, and bcrypt-hashed credentials.
-- ============================================================================

ALTER TABLE restaurant_users
  ADD COLUMN IF NOT EXISTS username VARCHAR(100);

CREATE UNIQUE INDEX IF NOT EXISTS idx_restaurant_users_username_unique
  ON restaurant_users (LOWER(username))
  WHERE username IS NOT NULL AND BTRIM(username) <> '';

ALTER TABLE restaurant_users DROP CONSTRAINT IF EXISTS restaurant_users_role_check;
ALTER TABLE restaurant_users ADD CONSTRAINT restaurant_users_role_check
  CHECK (LOWER(role) IN (
    'platform_admin',
    'super_admin',
    'superadmin',
    'restaurant_admin',
    'restaurant_owner',
    'owner',
    'admin',
    'branch_manager',
    'manager',
    'cashier',
    'kitchen',
    'chef',
    'waiter',
    'rider',
    'staff'
  ));
