import bcrypt from 'bcryptjs';
import { query, inMemoryDb, isPostgresRunning } from '../db.js';
import { AuthenticatedUser, signAuthToken } from '../middleware/authMiddleware.js';

const DEFAULT_RESTAURANT_ID = 'a0000000-0000-0000-0000-000000000001';
const DEFAULT_BRANCH_ID = 'b0000000-0000-0000-0000-000000000001';
export const CANONICAL_SUPER_ADMIN_EMAIL = 'superadmin@starters4u.in';

export function isSuperAdminEmail(email?: string | null): boolean {
  return String(email || '').trim().toLowerCase() === CANONICAL_SUPER_ADMIN_EMAIL;
}

export function normalizeUserRole(rawRole?: string | null, email?: string | null): string {
  if (isSuperAdminEmail(email)) {
    return 'SUPER_ADMIN';
  }
  const r = String(rawRole || '').trim().toUpperCase();
  if (r === 'SUPER_ADMIN' || r === 'SUPERADMIN' || r === 'PLATFORM_ADMIN') return 'SUPER_ADMIN';
  if (r === 'RESTAURANT_OWNER' || r === 'OWNER' || r === 'ADMIN') return 'RESTAURANT_OWNER';
  if (r === 'RESTAURANT_ADMIN') return 'RESTAURANT_ADMIN';
  if (r === 'BRANCH_MANAGER' || r === 'MANAGER') return 'BRANCH_MANAGER';
  if (r === 'CASHIER') return 'CASHIER';
  if (r === 'CHEF' || r === 'KITCHEN') return 'KITCHEN';
  if (r === 'WAITER' || r === 'RIDER' || r === 'STAFF' || r === 'CUSTOMER') return r;
  return r || 'STAFF';
}

// Dynamic bcrypt hash generator using 12 salt rounds
export async function hashPassword(passwordOrPin: string, rounds: number = 12): Promise<string> {
  const salt = await bcrypt.genSalt(rounds);
  return bcrypt.hash(passwordOrPin.trim(), salt);
}

export async function verifyPassword(passwordOrPin: string, hash: string): Promise<boolean> {
  if (!passwordOrPin || !hash) return false;
  try {
    return await bcrypt.compare(passwordOrPin.trim(), hash.trim());
  } catch (err) {
    console.error('[AuthService] Error comparing password hash:', err);
    return false;
  }
}

export function normalizeUsername(raw?: string | null): string | null {
  if (raw === undefined || raw === null) return null;
  const cleaned = String(raw).trim().toLowerCase();
  if (!cleaned) return null;
  if (!/^[a-z0-9][a-z0-9._@-]{2,99}$/.test(cleaned)) {
    throw new Error('Username must be 3-100 characters using letters, numbers, dots, underscores, or hyphens.');
  }
  return cleaned;
}

export interface AuthorizedOutletSummary {
  id: string;
  name: string;
  slug?: string;
  address?: string;
}

export interface AdminLoginResult {
  success: boolean;
  message?: string;
  token?: string;
  user?: AuthenticatedUser;
  restaurant?: {
    id: string;
    name: string;
    slug: string;
    logoUrl?: string;
    currency: string;
  };
  authorizedBranches?: AuthorizedOutletSummary[];
}

export async function getAuthorizedBranchesForUser(
  restaurantId: string,
  role: string,
  assignedBranchId?: string | null
): Promise<AuthorizedOutletSummary[]> {
  const normRole = normalizeUserRole(role);
  const hasAllBranchAccess =
    normRole === 'SUPER_ADMIN' ||
    normRole === 'RESTAURANT_OWNER' ||
    normRole === 'RESTAURANT_ADMIN' ||
    !assignedBranchId;

  if (isPostgresRunning()) {
    try {
      const res = hasAllBranchAccess
        ? await query(
            `SELECT id, name, slug, address FROM restaurant_branches WHERE restaurant_id = $1 AND is_active = TRUE ORDER BY created_at ASC`,
            [restaurantId]
          )
        : await query(
            `SELECT id, name, slug, address FROM restaurant_branches WHERE restaurant_id = $1 AND id = $2 AND is_active = TRUE LIMIT 1`,
            [restaurantId, assignedBranchId]
          );
      return res.rows.map((b: any) => ({
        id: b.id,
        name: b.name,
        slug: b.slug,
        address: b.address,
      }));
    } catch (err: any) {
      console.warn('[AuthService] Warning fetching authorized branches in PG:', err?.message);
    }
  }

  return inMemoryDb.restaurant_branches
    .filter(
      (b) =>
        b.restaurant_id === restaurantId &&
        b.is_active !== false &&
        (hasAllBranchAccess || String(b.id) === String(assignedBranchId))
    )
    .map((b) => ({
      id: b.id,
      name: b.name,
      slug: b.slug,
      address: b.address,
    }));
}

/**
 * Initializes default store users and super admin in PostgreSQL and in-memory store
 * with 12-round bcrypt hashes dynamically computed at runtime.
 */
export async function ensureAdminUserInitialized(
  restaurantId: string = DEFAULT_RESTAURANT_ID,
  branchId: string = DEFAULT_BRANCH_ID
) {
  const defaultRestaurantPin = '8888';
  const defaultSuperAdminPin = '9999';

  if (isPostgresRunning()) {
    try {
      // 1. Ensure Restaurant Admin / Owner
      const checkRes = await query(
        `SELECT id FROM restaurant_users WHERE restaurant_id = $1 AND email = 'admin@mozzpizzateria.com' LIMIT 1`,
        [restaurantId]
      );

      if (checkRes.rows.length === 0) {
        const hashedPin = await hashPassword(defaultRestaurantPin, 12);
        await query(
          `INSERT INTO restaurant_users (
            restaurant_id, branch_id, name, email, phone, role, pin_hash, is_active, created_at, updated_at
          ) VALUES (
            $1, $2, 'Store Manager (Admin)', 'admin@mozzpizzateria.com', '+918179620607', 'RESTAURANT_OWNER', $3, TRUE, NOW(), NOW()
          ) ON CONFLICT (restaurant_id, email) DO UPDATE SET
            name = EXCLUDED.name,
            phone = EXCLUDED.phone,
            role = EXCLUDED.role,
            is_active = TRUE,
            updated_at = NOW();`,
          [restaurantId, branchId, hashedPin]
        );
        console.info('[AuthService] Initialized default restaurant owner (admin@mozzpizzateria.com).');
      }

      // 2. Ensure Super Admin user exists and is never downgraded from SUPER_ADMIN
      const checkSuper = await query(
        `SELECT id, role, is_active FROM restaurant_users WHERE LOWER(email) = $1`,
        [CANONICAL_SUPER_ADMIN_EMAIL]
      );

      if (checkSuper.rows.length === 0) {
        const hashedSuper = await hashPassword(defaultSuperAdminPin, 12);
        await query(
          `INSERT INTO restaurant_users (
            restaurant_id, branch_id, name, email, phone, role, pin_hash, is_active, created_at, updated_at
          ) VALUES (
            $1, $2, 'Platform Super Admin', $3, '+918179620607', 'SUPER_ADMIN', $4, TRUE, NOW(), NOW()
          ) ON CONFLICT (restaurant_id, email) DO UPDATE SET
            name = EXCLUDED.name,
            phone = EXCLUDED.phone,
            role = 'SUPER_ADMIN',
            is_active = TRUE,
            updated_at = NOW();`,
          [restaurantId, branchId, CANONICAL_SUPER_ADMIN_EMAIL, hashedSuper]
        );
        console.info('[AuthService] Initialized platform super admin (superadmin@starters4u.in).');
      } else {
        const needsRepair = checkSuper.rows.some(
          (r: any) => String(r.role || '').trim().toUpperCase() !== 'SUPER_ADMIN' || !r.is_active
        );
        if (needsRepair) {
          await query(
            `UPDATE restaurant_users
             SET role = 'SUPER_ADMIN', is_active = TRUE, updated_at = NOW()
             WHERE LOWER(email) = $1`,
            [CANONICAL_SUPER_ADMIN_EMAIL]
          );
          console.info('[AuthService] Restored canonical SUPER_ADMIN role for superadmin@starters4u.in.');
        }
      }

      // Initialize Test Restaurant Admin (for multi-tenant testing & isolation verification)
      const testRestaurantId = 'a0000000-0000-0000-0000-000000000002';
      const testBranchId = 'b0000000-0000-0000-0000-000000000002';
      const testAdminEmail = 'admin@testrestaurant.com';
      const testAdminPin = '8888';

      const checkTestAdmin = await query(
        `SELECT id FROM restaurant_users WHERE restaurant_id = $1 AND LOWER(email) = $2 LIMIT 1`,
        [testRestaurantId, testAdminEmail]
      );
      if (checkTestAdmin.rows.length === 0) {
        const hashedTest = await hashPassword(testAdminPin, 12);
        await query(
          `INSERT INTO restaurant_users (
            restaurant_id, branch_id, name, email, phone, role, pin_hash, is_active, created_at, updated_at
          ) VALUES (
            $1, $2, 'Test Restaurant Admin', $3, '+919876543210', 'RESTAURANT_ADMIN', $4, TRUE, NOW(), NOW()
          ) ON CONFLICT (restaurant_id, email) DO UPDATE SET
            name = EXCLUDED.name,
            role = EXCLUDED.role,
            is_active = TRUE,
            updated_at = NOW();`,
          [testRestaurantId, testBranchId, testAdminEmail, hashedTest]
        );
        console.info('[AuthService] Initialized test restaurant admin (admin@testrestaurant.com).');
      }
    } catch (err: any) {
      console.error('[AuthService] Error initializing admin users in PG:', err.message);
    }
  }

  // Also ensure in-memory users have bcrypt hash
  const existingMozzAdmin = inMemoryDb.restaurant_users.find(u => u.email === 'admin@mozzpizzateria.com');
  if (!existingMozzAdmin) {
    const hashed = await hashPassword('8888', 10);
    inMemoryDb.restaurant_users.push({
      id: 'c0000000-0000-0000-0000-000000000001',
      restaurant_id: DEFAULT_RESTAURANT_ID,
      branch_id: DEFAULT_BRANCH_ID,
      name: 'Store Manager (Admin)',
      email: 'admin@mozzpizzateria.com',
      phone: '+918179620607',
      role: 'RESTAURANT_OWNER',
      pin_hash: hashed,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
  }

  const existingSuper = inMemoryDb.restaurant_users.find(
    (u) => String(u.email || '').trim().toLowerCase() === CANONICAL_SUPER_ADMIN_EMAIL
  );
  if (!existingSuper) {
    const hashedSuper = await hashPassword('9999', 10);
    inMemoryDb.restaurant_users.push({
      id: 's0000000-0000-0000-0000-000000000001',
      restaurant_id: DEFAULT_RESTAURANT_ID,
      branch_id: DEFAULT_BRANCH_ID,
      name: 'Platform Super Admin',
      email: CANONICAL_SUPER_ADMIN_EMAIL,
      phone: '+918179620607',
      role: 'SUPER_ADMIN',
      pin_hash: hashedSuper,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
  } else {
    if (String(existingSuper.role || '').trim().toUpperCase() !== 'SUPER_ADMIN' || !existingSuper.is_active) {
      existingSuper.role = 'SUPER_ADMIN';
      existingSuper.is_active = true;
      existingSuper.updated_at = new Date().toISOString();
    }
  }

  const existingTestAdmin = inMemoryDb.restaurant_users.find(u => u.email === 'admin@testrestaurant.com');
  if (!existingTestAdmin) {
    const hashedTest = await hashPassword('8888', 10);
    inMemoryDb.restaurant_users.push({
      id: 'u0000000-0000-0000-0000-000000000002',
      restaurant_id: 'a0000000-0000-0000-0000-000000000002',
      branch_id: 'b0000000-0000-0000-0000-000000000002',
      name: 'Test Restaurant Admin',
      email: 'admin@testrestaurant.com',
      phone: '+919876543210',
      role: 'RESTAURANT_ADMIN',
      pin_hash: hashedTest,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
  }
}

/**
 * Authenticates an admin or staff user using username OR email + password/PIN.
 * Validates against PostgreSQL or in-memory fallback, resolves authorized restaurant & outlets,
 * and returns a signed JWT without ever exposing plaintext credentials.
 */
export async function authenticateAdminUser(
  identifier: string,
  passwordOrPin: string,
  _restaurantSlug?: string
): Promise<AdminLoginResult> {
  const cleanIdentifier = (identifier || '').trim().toLowerCase();
  const cleanPass = (passwordOrPin || '').trim();

  if (!cleanIdentifier) {
    return { success: false, message: 'Username or email is required.' };
  }
  if (!cleanPass) {
    return { success: false, message: 'Password or PIN is required.' };
  }

  // 1. Check in PostgreSQL if active
  if (isPostgresRunning()) {
    try {
      const sql = `
        SELECT u.id, u.restaurant_id, u.branch_id, u.name, u.email, u.username, u.role, u.pin_hash, u.is_active,
               r.name as restaurant_name, r.slug as restaurant_slug, r.logo_url, r.currency,
               b.name as branch_name
        FROM restaurant_users u
        LEFT JOIN restaurants r ON u.restaurant_id = r.id
        LEFT JOIN restaurant_branches b ON u.branch_id = b.id
        WHERE (LOWER(u.email) = $1 OR LOWER(COALESCE(u.username, '')) = $1)
          AND u.is_active = TRUE
        ORDER BY CASE WHEN LOWER(u.role) IN ('super_admin', 'superadmin', 'platform_admin') THEN 0 ELSE 1 END, u.created_at ASC
        LIMIT 1;
      `;
      const res = await query(sql, [cleanIdentifier]);

      if (res.rows.length > 0) {
        const row = res.rows[0];
        const isMatch = await verifyPassword(cleanPass, row.pin_hash);

        if (isMatch) {
          const role = normalizeUserRole(row.role, row.email);

          // Self-heal canonical superadmin role in PostgreSQL if it was previously downgraded
          if (isSuperAdminEmail(row.email) && String(row.role || '').trim().toUpperCase() !== 'SUPER_ADMIN') {
            await query(
              `UPDATE restaurant_users SET role = 'SUPER_ADMIN', is_active = TRUE, updated_at = NOW() WHERE id = $1`,
              [row.id]
            ).catch((e: any) => console.warn('[AuthService] SuperAdmin self-heal warning:', e?.message));
          }

          const authorizedBranches = await getAuthorizedBranchesForUser(row.restaurant_id, role, row.branch_id);
          const resolvedBranchId = row.branch_id || (authorizedBranches.length === 1 ? authorizedBranches[0].id : undefined);
          const resolvedBranchName =
            row.branch_name ||
            authorizedBranches.find((b) => b.id === resolvedBranchId)?.name ||
            (authorizedBranches.length === 1 ? authorizedBranches[0].name : 'All Outlets');

          const authUser: AuthenticatedUser = {
            userId: row.id,
            name: row.name,
            email: row.email,
            username: row.username || undefined,
            role,
            restaurantId: row.restaurant_id,
            branchId: resolvedBranchId,
            restaurantName: row.restaurant_name || 'Restaurant Admin',
            branchName: resolvedBranchName,
            restaurantSlug: row.restaurant_slug || '',
          };

          const token = signAuthToken(authUser);

          return {
            success: true,
            token,
            user: authUser,
            restaurant: {
              id: row.restaurant_id,
              name: row.restaurant_name || 'Restaurant Admin',
              slug: row.restaurant_slug || '',
              logoUrl: row.logo_url,
              currency: row.currency || 'INR',
            },
            authorizedBranches,
          };
        }
      }
    } catch (err: any) {
      console.error('[AuthService] PostgreSQL auth error:', err.message);
    }
  }

  // 2. In-Memory Store Authentication (Fallback)
  const user = inMemoryDb.restaurant_users.find(
    (u) =>
      u.is_active &&
      (String(u.email || '').trim().toLowerCase() === cleanIdentifier ||
        (u.username && String(u.username).trim().toLowerCase() === cleanIdentifier))
  );

  if (user) {
    const isValid =
      Boolean(user.pin_hash) && (await verifyPassword(cleanPass, user.pin_hash));

    if (isValid) {
      const rest = inMemoryDb.restaurants.find((r) => r.id === user.restaurant_id) || {
        id: user.restaurant_id,
        name: 'Restaurant Admin',
        slug: '',
        currency: 'INR',
      };
      const branch = inMemoryDb.restaurant_branches.find((b) => b.id === user.branch_id);

      const role = normalizeUserRole(user.role, user.email);
      if (isSuperAdminEmail(user.email) && user.role !== 'SUPER_ADMIN') {
        user.role = 'SUPER_ADMIN';
      }

      const authorizedBranches = await getAuthorizedBranchesForUser(user.restaurant_id, role, user.branch_id);
      const resolvedBranchId = user.branch_id || (authorizedBranches.length === 1 ? authorizedBranches[0].id : undefined);
      const resolvedBranchName =
        branch?.name ||
        authorizedBranches.find((b) => b.id === resolvedBranchId)?.name ||
        (authorizedBranches.length === 1 ? authorizedBranches[0].name : 'All Outlets');

      const authUser: AuthenticatedUser = {
        userId: user.id,
        name: user.name,
        email: user.email,
        username: user.username || undefined,
        role,
        restaurantId: user.restaurant_id,
        branchId: resolvedBranchId,
        restaurantName: rest.name,
        branchName: resolvedBranchName,
        restaurantSlug: rest.slug,
      };

      const token = signAuthToken(authUser);

      return {
        success: true,
        token,
        user: authUser,
        restaurant: {
          id: rest.id,
          name: rest.name,
          slug: rest.slug,
          currency: rest.currency || 'INR',
        },
        authorizedBranches,
      };
    }
  }

  // Generic secure failure response (prevents account enumeration and eliminates backdoors)
  return {
    success: false,
    message: 'Invalid credentials. Please verify your username/email and password.',
  };
}

/**
 * Backward-compatible wrapper for authenticateAdmin
 */
export async function authenticateAdmin(
  pin: string,
  email: string = 'admin@mozzpizzateria.com',
  _restaurantId?: string
): Promise<AdminLoginResult> {
  return authenticateAdminUser(email, pin);
}

/**
 * Refreshes an authenticated session against the live database record so
 * role repairs (e.g. restoring canonical SUPER_ADMIN) or deactivations take effect immediately.
 */
export async function refreshAuthenticatedUser(
  tokenUser: AuthenticatedUser
): Promise<{ active: boolean; user: AuthenticatedUser; changed: boolean }> {
  const emailLower = String(tokenUser.email || '').trim().toLowerCase();

  if (isPostgresRunning() && (tokenUser.userId || emailLower)) {
    try {
      const res = await query(
        `SELECT u.id, u.restaurant_id, u.branch_id, u.name, u.email, u.username, u.role, u.is_active,
                r.name as restaurant_name, r.slug as restaurant_slug, b.name as branch_name
         FROM restaurant_users u
         LEFT JOIN restaurants r ON u.restaurant_id = r.id
         LEFT JOIN restaurant_branches b ON u.branch_id = b.id
         WHERE (u.id::text = $1 OR LOWER(u.email) = $2)
         ORDER BY CASE WHEN u.id::text = $1 THEN 0 ELSE 1 END,
                  CASE WHEN LOWER(u.role) IN ('super_admin', 'superadmin', 'platform_admin') THEN 0 ELSE 1 END
         LIMIT 1`,
        [String(tokenUser.userId || ''), emailLower]
      );

      if (res.rows.length > 0) {
        const row = res.rows[0];
        const canonicalSuper = isSuperAdminEmail(row.email);
        if (!row.is_active && !canonicalSuper) {
          return { active: false, user: tokenUser, changed: false };
        }
        const freshRole = normalizeUserRole(row.role, row.email);
        if (canonicalSuper && (String(row.role || '').trim().toUpperCase() !== 'SUPER_ADMIN' || !row.is_active)) {
          await query(
            `UPDATE restaurant_users SET role = 'SUPER_ADMIN', is_active = TRUE, updated_at = NOW() WHERE id = $1`,
            [row.id]
          ).catch(() => {});
        }
        const refreshed: AuthenticatedUser = {
          userId: row.id,
          name: row.name,
          email: row.email,
          username: row.username || undefined,
          role: freshRole,
          restaurantId: row.restaurant_id,
          branchId: row.branch_id || undefined,
          restaurantName: row.restaurant_name || tokenUser.restaurantName || 'Restaurant Admin',
          branchName: row.branch_name || tokenUser.branchName || 'Main Outlet',
          restaurantSlug: row.restaurant_slug || tokenUser.restaurantSlug || '',
        };
        const changed =
          refreshed.role !== tokenUser.role ||
          refreshed.name !== tokenUser.name ||
          refreshed.restaurantId !== tokenUser.restaurantId ||
          refreshed.branchId !== tokenUser.branchId ||
          refreshed.username !== tokenUser.username;
        return { active: true, user: refreshed, changed };
      }
    } catch (err: any) {
      console.warn('[AuthService] Warning refreshing live user from PG:', err?.message);
    }
  }

  // In-memory lookup fallback
  const memUser = inMemoryDb.restaurant_users.find(
    (u) =>
      (tokenUser.userId && String(u.id) === String(tokenUser.userId)) ||
      (emailLower && String(u.email || '').trim().toLowerCase() === emailLower)
  );
  if (memUser) {
    const canonicalSuper = isSuperAdminEmail(memUser.email);
    if (!memUser.is_active && !canonicalSuper) {
      return { active: false, user: tokenUser, changed: false };
    }
    const freshRole = normalizeUserRole(memUser.role, memUser.email);
    if (canonicalSuper && (memUser.role !== 'SUPER_ADMIN' || !memUser.is_active)) {
      memUser.role = 'SUPER_ADMIN';
      memUser.is_active = true;
    }
    const rest = inMemoryDb.restaurants.find((r) => r.id === memUser.restaurant_id);
    const branch = inMemoryDb.restaurant_branches.find((b) => b.id === memUser.branch_id);
    const refreshed: AuthenticatedUser = {
      userId: memUser.id,
      name: memUser.name,
      email: memUser.email,
      username: memUser.username || undefined,
      role: freshRole,
      restaurantId: memUser.restaurant_id,
      branchId: memUser.branch_id || undefined,
      restaurantName: rest?.name || tokenUser.restaurantName || 'Restaurant Admin',
      branchName: branch?.name || tokenUser.branchName || 'Main Outlet',
      restaurantSlug: rest?.slug || tokenUser.restaurantSlug || '',
    };
    const changed =
      refreshed.role !== tokenUser.role ||
      refreshed.name !== tokenUser.name ||
      refreshed.restaurantId !== tokenUser.restaurantId ||
      refreshed.branchId !== tokenUser.branchId ||
      refreshed.username !== tokenUser.username;
    return { active: true, user: refreshed, changed };
  }

  // Token-only fallback (e.g. synthetic JWT in automated tests)
  if (isSuperAdminEmail(tokenUser.email) && tokenUser.role !== 'SUPER_ADMIN') {
    return {
      active: true,
      user: { ...tokenUser, role: 'SUPER_ADMIN' },
      changed: true,
    };
  }
  return { active: true, user: tokenUser, changed: false };
}
