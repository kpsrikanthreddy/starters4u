/**
 * Multi-Restaurant & Outlet Isolation Verification Suite
 * Verifies:
 * 1. Dynamic restaurant provisioning with custom menuDescription (MAATIDUM exact description)
 * 2. Preservation of MOZZ flagship profile & description
 * 3. Strict menu isolation between MOZZ and MAATIDUM (/api/menu and /api/public/restaurants/:slug/menu)
 * 4. Rejection (403) when cross-restaurant branchId / outletId is supplied on menu or order endpoints
 * 5. Rejection of cross-restaurant menu items when creating an order for MAATIDUM
 * 6. End-to-end MAATIDUM order creation, tracking, location update, and cancellation
 * 7. Rejection (403/404) when MOZZ attempts to read, update location, or cancel a MAATIDUM order
 * 8. Dynamic menuDescription / tagline update via restaurant admin settings API
 */

import http from 'http';
import { AddressInfo } from 'net';
import assert from 'node:assert';
import { createApp } from '../server/app.js';
import { signAuthToken, AuthenticatedUser } from '../server/middleware/authMiddleware.js';
import { inMemoryDb } from '../server/db.js';
import { FLAGSHIP_MOZZ_ID, FLAGSHIP_MOZZ_BRANCH_ID } from '../server/services/tenantService.js';

const MAATIDUM_DESCRIPTION = "BIRYANI's-PULAO's-CURRIE's-ROTI's";

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void | Promise<void>) {
  return async () => {
    try {
      await fn();
      console.log(`  ✓ ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`  ✗ ${name}`);
      console.error(`    ${err.message}`);
      failed++;
    }
  };
}

async function request(
  serverUrl: string,
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: any;
    headers?: Record<string, string>;
  } = {}
) {
  const url = new URL(path, serverUrl);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const res = await fetch(url.toString(), {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json().catch(() => null)
    : await res.text().catch(() => null);

  return { status: res.status, data };
}

async function run() {
  console.log('\n=============================================================');
  console.log('MULTI-RESTAURANT & OUTLET ISOLATION VERIFICATION SUITE');
  console.log('=============================================================\n');

  const app = createApp();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const superAdminToken = signAuthToken({
    id: '00000000-0000-0000-0000-000000000999',
    email: 'superadmin@starters4u.in',
    name: 'Starters4U Super Admin',
    role: 'SUPER_ADMIN',
    restaurantId: FLAGSHIP_MOZZ_ID,
    branchId: FLAGSHIP_MOZZ_BRANCH_ID,
  } as AuthenticatedUser);

  let maatidumId = '';
  let maatidumBranchId = '';
  let maatidumMenuItemId = '';
  let mozzMenuItemId = '';
  let maatidumOrderId = '';
  let maatidumAdminToken = '';

  const tests = [
    test('Provision MAATIDUM with exact configurable menuDescription', async () => {
      // Check if maatidum already exists first
      const existing = await request(baseUrl, '/api/public/restaurants/maatidum');
      if (existing.status === 200 && existing.data?.id) {
        maatidumId = existing.data.id;
        maatidumBranchId = existing.data.branches?.[0]?.id || '';
        // Update description via platform admin PUT
        const upd = await request(baseUrl, `/api/platform/restaurants/${maatidumId}`, {
          method: 'PUT',
          token: superAdminToken,
          body: { menuDescription: MAATIDUM_DESCRIPTION, tagline: MAATIDUM_DESCRIPTION },
        });
        assert.strictEqual(upd.status, 200, `Expected 200 updating existing MAATIDUM, got ${upd.status}`);
      } else {
        const res = await request(baseUrl, '/api/platform/restaurants', {
          method: 'POST',
          token: superAdminToken,
          body: {
            name: 'MAATIDUM',
            slug: 'maatidum',
            menuDescription: MAATIDUM_DESCRIPTION,
            ownerName: 'Maatidum Owner',
            phone: '9876500111',
            address: 'Jubilee Hills, Hyderabad',
            email: 'owner@maatidum.in',
            subscriptionPlan: 'growth',
            paymentMode: 'CASH_UPI',
          },
        });
        assert.strictEqual(res.status, 201, `Expected 201 provisioning MAATIDUM, got ${res.status}: ${JSON.stringify(res.data)}`);
        maatidumId = res.data.restaurantId;
        maatidumBranchId = res.data.branchId || res.data.profile?.branches?.[0]?.id || '';
      }

      assert.ok(maatidumId, 'MAATIDUM restaurantId must be present');
      assert.ok(maatidumBranchId, 'MAATIDUM branchId must be present');
      assert.notStrictEqual(maatidumId, FLAGSHIP_MOZZ_ID, 'MAATIDUM ID must differ from MOZZ ID');

      maatidumAdminToken = signAuthToken({
        id: '00000000-0000-0000-0000-000000000888',
        email: 'owner@maatidum.in',
        name: 'Maatidum Owner',
        role: 'RESTAURANT_ADMIN',
        restaurantId: maatidumId,
        branchId: maatidumBranchId,
      } as AuthenticatedUser);
    }),

    test('Public restaurant resolution returns exact MAATIDUM description and preserves MOZZ description', async () => {
      const maatidumRes = await request(baseUrl, '/api/public/restaurants/maatidum');
      assert.strictEqual(maatidumRes.status, 200);
      assert.strictEqual(maatidumRes.data.slug, 'maatidum');
      assert.strictEqual(maatidumRes.data.tagline, MAATIDUM_DESCRIPTION);
      assert.strictEqual(maatidumRes.data.menuDescription, MAATIDUM_DESCRIPTION);

      const mozzRes = await request(baseUrl, '/api/public/restaurants/mozz');
      assert.strictEqual(mozzRes.status, 200);
      assert.strictEqual(mozzRes.data.slug, 'mozz');
      assert.notStrictEqual(mozzRes.data.tagline, MAATIDUM_DESCRIPTION);
    }),

    test('MAATIDUM menu starts completely isolated (zero MOZZ fallback items)', async () => {
      const mozzMenu = await request(baseUrl, '/api/public/restaurants/mozz/menu');
      assert.strictEqual(mozzMenu.status, 200);
      const mozzItems = mozzMenu.data.menu || [];
      assert.ok(mozzItems.length > 0, 'MOZZ should have its menu items');
      mozzMenuItemId = mozzItems[0].id;

      const maatidumMenuBefore = await request(baseUrl, '/api/public/restaurants/maatidum/menu');
      assert.strictEqual(maatidumMenuBefore.status, 200);
      assert.strictEqual(maatidumMenuBefore.data.restaurant.menuDescription, MAATIDUM_DESCRIPTION);

      const leakedMozzIds = (maatidumMenuBefore.data.menu || []).filter((item: any) =>
        mozzItems.some((m: any) => m.id === item.id)
      );
      assert.strictEqual(leakedMozzIds.length, 0, 'MAATIDUM must not include any MOZZ menu items');
    }),

    test('Adding a MAATIDUM menu item scopes it exclusively to MAATIDUM', async () => {
      const createRes = await request(baseUrl, '/api/admin/menu', {
        method: 'POST',
        token: maatidumAdminToken,
        headers: { 'x-restaurant-id': maatidumId },
        body: {
          name: 'Hyderabadi Dum Biryani',
          description: 'Slow-cooked aromatic basmati rice dum biryani',
          category: 'biryanis',
          dietary: 'non-veg',
          price: 349,
          available: true,
        },
      });
      assert.ok(
        createRes.status === 200 || createRes.status === 201,
        `Expected 200/201 creating MAATIDUM dish, got ${createRes.status}: ${JSON.stringify(createRes.data)}`
      );
      maatidumMenuItemId = createRes.data.id || createRes.data.item?.id;
      assert.ok(maatidumMenuItemId, 'Created MAATIDUM dish ID required');

      const maatidumMenu = await request(
        baseUrl,
        `/api/menu?restaurantId=${encodeURIComponent(maatidumId)}&outletId=${encodeURIComponent(maatidumBranchId)}`
      );
      assert.strictEqual(maatidumMenu.status, 200);
      assert.ok(
        Array.isArray(maatidumMenu.data) && maatidumMenu.data.some((i: any) => i.id === maatidumMenuItemId),
        'MAATIDUM /api/menu should contain Hyderabadi Dum Biryani'
      );
      assert.ok(
        !maatidumMenu.data.some((i: any) => i.id === mozzMenuItemId),
        'MAATIDUM /api/menu must NOT contain MOZZ items'
      );

      const mozzMenu = await request(
        baseUrl,
        `/api/menu?restaurantId=${encodeURIComponent(FLAGSHIP_MOZZ_ID)}&outletId=${encodeURIComponent(FLAGSHIP_MOZZ_BRANCH_ID)}`
      );
      assert.strictEqual(mozzMenu.status, 200);
      assert.ok(
        !mozzMenu.data.some((i: any) => i.id === maatidumMenuItemId),
        'MOZZ /api/menu must NOT contain MAATIDUM items'
      );
    }),

    test('Cross-restaurant outlet/branch ID on menu endpoints is rejected with 403', async () => {
      const crossPublic = await request(
        baseUrl,
        `/api/public/restaurants/maatidum/menu?outletId=${encodeURIComponent(FLAGSHIP_MOZZ_BRANCH_ID)}`
      );
      assert.strictEqual(crossPublic.status, 403, `Expected 403 for MOZZ branch on MAATIDUM public menu, got ${crossPublic.status}`);

      const crossApi = await request(
        baseUrl,
        `/api/menu?restaurantId=${encodeURIComponent(maatidumId)}&branchId=${encodeURIComponent(FLAGSHIP_MOZZ_BRANCH_ID)}`
      );
      assert.strictEqual(crossApi.status, 403, `Expected 403 for MOZZ branch on MAATIDUM /api/menu, got ${crossApi.status}`);
    }),

    test('POST /api/orders rejects cross-restaurant menu items and cross-restaurant branches', async () => {
      const badItemRes = await request(baseUrl, '/api/orders', {
        method: 'POST',
        body: {
          restaurantId: maatidumId,
          restaurantSlug: 'maatidum',
          branchId: maatidumBranchId,
          orderType: 'delivery',
          paymentMethod: 'cod',
          customer: {
            name: 'Maatidum Guest',
            phone: '9876543211',
            address: 'Road 36, Jubilee Hills',
          },
          items: [{ menuItemId: mozzMenuItemId, quantity: 1 }],
        },
      });
      assert.ok(
        badItemRes.status >= 400 && badItemRes.status < 500,
        `Expected 4xx when ordering MOZZ item from MAATIDUM, got ${badItemRes.status}`
      );

      const badBranchRes = await request(baseUrl, '/api/orders', {
        method: 'POST',
        body: {
          restaurantId: maatidumId,
          restaurantSlug: 'maatidum',
          branchId: FLAGSHIP_MOZZ_BRANCH_ID,
          orderType: 'delivery',
          paymentMethod: 'cod',
          customer: {
            name: 'Maatidum Guest',
            phone: '9876543211',
            address: 'Road 36, Jubilee Hills',
          },
          items: [{ menuItemId: maatidumMenuItemId, quantity: 1 }],
        },
      });
      assert.ok(
        badBranchRes.status >= 400 && badBranchRes.status < 500,
        `Expected 4xx when ordering with MOZZ branchId on MAATIDUM, got ${badBranchRes.status}`
      );
    }),

    test('MAATIDUM order creation, tracking, location update, and cross-tenant order access protection', async () => {
      const orderRes = await request(baseUrl, '/api/orders', {
        method: 'POST',
        body: {
          restaurantId: maatidumId,
          restaurantSlug: 'maatidum',
          outletId: maatidumBranchId,
          orderType: 'delivery',
          paymentMethod: 'cod',
          customer: {
            name: 'Maatidum Guest',
            phone: '9876543211',
            address: 'Road 36, Jubilee Hills',
          },
          items: [{ menuItemId: maatidumMenuItemId, quantity: 2 }],
        },
      });
      assert.strictEqual(orderRes.status, 201, `Expected 201 creating MAATIDUM order, got ${orderRes.status}: ${JSON.stringify(orderRes.data)}`);
      maatidumOrderId = orderRes.data.id;
      assert.strictEqual(orderRes.data.restaurantId, maatidumId);

      // Track via MAATIDUM slug -> 200
      const okTrack = await request(baseUrl, `/api/public/restaurants/maatidum/orders/${encodeURIComponent(maatidumOrderId)}`);
      assert.strictEqual(okTrack.status, 200, `Expected 200 tracking MAATIDUM order via MAATIDUM slug, got ${okTrack.status}`);

      // Track via MOZZ slug -> 404/403
      const crossSlugTrack = await request(baseUrl, `/api/public/restaurants/mozz/orders/${encodeURIComponent(maatidumOrderId)}`);
      assert.ok(
        crossSlugTrack.status === 403 || crossSlugTrack.status === 404,
        `Expected 403/404 tracking MAATIDUM order via MOZZ slug, got ${crossSlugTrack.status}`
      );

      // Track via /api/orders/:id with MOZZ restaurantId -> 403/404
      const crossIdTrack = await request(
        baseUrl,
        `/api/orders/${encodeURIComponent(maatidumOrderId)}?restaurantId=${encodeURIComponent(FLAGSHIP_MOZZ_ID)}`
      );
      assert.ok(
        crossIdTrack.status === 403 || crossIdTrack.status === 404,
        `Expected 403/404 tracking MAATIDUM order with MOZZ restaurantId, got ${crossIdTrack.status}`
      );

      // Location update rejected for MOZZ -> 403
      const crossLoc = await request(baseUrl, `/api/orders/${encodeURIComponent(maatidumOrderId)}/location`, {
        method: 'PATCH',
        body: { restaurantId: FLAGSHIP_MOZZ_ID, latitude: 17.43, longitude: 78.41 },
      });
      assert.strictEqual(crossLoc.status, 403, `Expected 403 for cross-restaurant location update, got ${crossLoc.status}`);

      // Location update succeeds for MAATIDUM -> 200
      const okLoc = await request(baseUrl, `/api/orders/${encodeURIComponent(maatidumOrderId)}/location`, {
        method: 'PATCH',
        body: { restaurantId: maatidumId, latitude: 17.43, longitude: 78.41, address: 'Road 36, Jubilee Hills' },
      });
      assert.strictEqual(okLoc.status, 200, `Expected 200 for MAATIDUM location update, got ${okLoc.status}: ${JSON.stringify(okLoc.data)}`);

      // Cancel rejected for MOZZ -> 403
      const crossCancel = await request(baseUrl, `/api/orders/${encodeURIComponent(maatidumOrderId)}/cancel`, {
        method: 'POST',
        body: { restaurantId: FLAGSHIP_MOZZ_ID, reason: 'Cross-tenant attempt' },
      });
      assert.strictEqual(crossCancel.status, 403, `Expected 403 for cross-restaurant cancel, got ${crossCancel.status}`);

      // Cancel succeeds for MAATIDUM -> 200
      const okCancel = await request(baseUrl, `/api/orders/${encodeURIComponent(maatidumOrderId)}/cancel`, {
        method: 'POST',
        body: { restaurantId: maatidumId, reason: 'Customer test cancel' },
      });
      assert.strictEqual(okCancel.status, 200, `Expected 200 for MAATIDUM cancel, got ${okCancel.status}: ${JSON.stringify(okCancel.data)}`);
    }),

    test('Restaurant settings API dynamically updates menuDescription / tagline', async () => {
      const updated = await request(baseUrl, '/api/admin/settings', {
        method: 'PATCH',
        token: maatidumAdminToken,
        headers: { 'x-restaurant-id': maatidumId },
        body: {
          profile: {
            menuDescription: MAATIDUM_DESCRIPTION,
          },
        },
      });
      assert.strictEqual(updated.status, 200, `Expected 200 updating settings, got ${updated.status}`);

      const check = await request(baseUrl, '/api/public/restaurants/maatidum');
      assert.strictEqual(check.status, 200);
      assert.strictEqual(check.data.menuDescription, MAATIDUM_DESCRIPTION);
    }),
  ];

  for (const runTest of tests) {
    await runTest();
  }

  server.close();
  console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) {
    process.exit(1);
  }
  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
