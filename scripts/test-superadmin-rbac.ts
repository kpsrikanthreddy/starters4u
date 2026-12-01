import http from 'http';
import { AddressInfo } from 'net';
import assert from 'node:assert';
import { createApp } from '../server/app.js';
import { inMemoryDb } from '../server/db.js';
import { signAuthToken, AuthenticatedUser } from '../server/middleware/authMiddleware.js';
import { ensureAdminUserInitialized } from '../server/services/authService.js';
import { provisionNewRestaurant } from '../server/services/onboardingService.js';
import { handleSmavWebhook } from '../server/services/smavIntegrationService.js';
import { FLAGSHIP_MOZZ_ID, TEST_RESTAURANT_ID } from '../server/services/tenantService.js';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${err?.stack || err?.message || err}`);
    failed++;
  }
}

async function request(
  baseUrl: string,
  path: string,
  options: {
    method?: string;
    token?: string;
    headers?: Record<string, string>;
    body?: any;
  } = {}
) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }
  const res = await fetch(new URL(path, baseUrl).toString(), {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function run() {
  console.log('\n=============================================================');
  console.log('SUPER_ADMIN RBAC, SELF-HEALING & CROSS-TENANT TEST SUITE');
  console.log('=============================================================\n');

  await ensureAdminUserInitialized();

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  // Seed one order in Restaurant B to verify cross-tenant access
  if (!inMemoryDb.orders.some((o: any) => o.id === 'ord-sa-test-b')) {
    inMemoryDb.orders.push({
      id: 'ord-sa-test-b',
      restaurant_id: TEST_RESTAURANT_ID,
      restaurantId: TEST_RESTAURANT_ID,
      order_number: 'TEST-SA-01',
      orderNumber: 'TEST-SA-01',
      status: 'placed',
      order_type: 'dine_in',
      orderType: 'dine_in',
      customer_name: 'Tenant B Guest',
      customer_phone: '9000011111',
      customer: { name: 'Tenant B Guest', phone: '9000011111' },
      items: [{ menuItemId: 'm1', name: 'Test Dish', quantity: 1, price: 199 }],
      subtotal: 199,
      tax: 10,
      delivery_fee: 0,
      deliveryFee: 0,
      grand_total: 209,
      grandTotal: 209,
      created_at: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      payment_status: 'paid',
      paymentStatus: 'paid',
    });
  }

  const superRow = inMemoryDb.restaurant_users.find(
    (u) => String(u.email || '').toLowerCase() === 'superadmin@starters4u.in'
  );
  assert.ok(superRow, 'Canonical superadmin user must exist in store');

  const ownerRow = inMemoryDb.restaurant_users.find(
    (u) => String(u.email || '').toLowerCase() === 'admin@mozzpizzateria.com'
  );
  assert.ok(ownerRow, 'MOZZ owner user must exist in store');

  const ownerToken = signAuthToken({
    userId: ownerRow.id,
    name: ownerRow.name,
    email: ownerRow.email,
    role: 'RESTAURANT_OWNER',
    restaurantId: FLAGSHIP_MOZZ_ID,
    branchId: ownerRow.branch_id,
    restaurantSlug: 'mozz',
  });

  let freshSuperToken = '';

  await test('Downgraded superadmin@starters4u.in is repaired by ensureAdminUserInitialized()', async () => {
    superRow.role = 'RESTAURANT_OWNER';
    superRow.is_active = false;
    await ensureAdminUserInitialized();
    assert.strictEqual(superRow.role, 'SUPER_ADMIN');
    assert.strictEqual(superRow.is_active, true);
  });

  await test('Stale RESTAURANT_OWNER JWT for superadmin@starters4u.in is self-healed via GET /api/admin/me and returns refreshed token', async () => {
    superRow.role = 'RESTAURANT_OWNER';
    const staleUser: AuthenticatedUser = {
      userId: superRow.id,
      name: superRow.name,
      email: 'superadmin@starters4u.in',
      role: 'RESTAURANT_OWNER',
      restaurantId: FLAGSHIP_MOZZ_ID,
    };
    const staleToken = signAuthToken(staleUser);

    const meRes = await request(baseUrl, '/api/admin/me', { token: staleToken });
    assert.strictEqual(meRes.status, 200);
    assert.strictEqual(meRes.data.user.role, 'SUPER_ADMIN');
    assert.ok(meRes.data.token, 'Expected refreshed JWT token from /api/admin/me');
    assert.strictEqual(superRow.role, 'SUPER_ADMIN');
    freshSuperToken = meRes.data.token;

    const statsRes = await request(baseUrl, '/api/platform/stats', { token: freshSuperToken });
    assert.strictEqual(statsRes.status, 200);
    assert.strictEqual(typeof statsRes.data.totalRestaurants, 'number');

    const fleetRes = await request(baseUrl, '/api/platform/restaurants', { token: freshSuperToken });
    assert.strictEqual(fleetRes.status, 200);
    assert.ok(Array.isArray(fleetRes.data) || Array.isArray(fleetRes.data?.restaurants));
  });

  await test('POST /api/admin/login for superadmin@starters4u.in always issues SUPER_ADMIN token even if row drifted', async () => {
    superRow.role = 'RESTAURANT_OWNER';
    const loginRes = await request(baseUrl, '/api/admin/login', {
      method: 'POST',
      body: { email: 'superadmin@starters4u.in', password: '9999' },
    });
    assert.strictEqual(loginRes.status, 200);
    assert.strictEqual(loginRes.data.user.role, 'SUPER_ADMIN');
    assert.strictEqual(superRow.role, 'SUPER_ADMIN');
    freshSuperToken = loginRes.data.token;
  });

  await test('Outlet RESTAURANT_OWNER cannot modify, downgrade, deactivate, or delete superadmin@starters4u.in (403)', async () => {
    const patchRes = await request(baseUrl, `/api/admin/users/${superRow.id}`, {
      method: 'PATCH',
      token: ownerToken,
      body: { role: 'CASHIER', isActive: false },
    });
    assert.strictEqual(patchRes.status, 403);

    const delRes = await request(baseUrl, `/api/admin/users/${superRow.id}`, {
      method: 'DELETE',
      token: ownerToken,
    });
    assert.strictEqual(delRes.status, 403);
    assert.strictEqual(superRow.role, 'SUPER_ADMIN');
    assert.strictEqual(superRow.is_active, true);
  });

  await test('Even SUPER_ADMIN cannot downgrade, deactivate, change email of, or delete canonical superadmin@starters4u.in (403)', async () => {
    const downgradeRes = await request(baseUrl, `/api/admin/users/${superRow.id}`, {
      method: 'PATCH',
      token: freshSuperToken,
      body: { role: 'RESTAURANT_OWNER' },
    });
    assert.strictEqual(downgradeRes.status, 403);

    const deactivateRes = await request(baseUrl, `/api/admin/users/${superRow.id}`, {
      method: 'PATCH',
      token: freshSuperToken,
      body: { isActive: false },
    });
    assert.strictEqual(deactivateRes.status, 403);

    const emailRes = await request(baseUrl, `/api/admin/users/${superRow.id}`, {
      method: 'PATCH',
      token: freshSuperToken,
      body: { email: 'other@starters4u.in' },
    });
    assert.strictEqual(emailRes.status, 403);

    const delRes = await request(baseUrl, `/api/admin/users/${superRow.id}`, {
      method: 'DELETE',
      token: freshSuperToken,
    });
    assert.strictEqual(delRes.status, 403);
  });

  await test('Reserved superadmin@starters4u.in email cannot be hijacked via user creation, email rename, or onboarding', async () => {
    const createRes = await request(baseUrl, '/api/admin/users', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: 'Spoofed User',
        email: 'superadmin@starters4u.in',
        role: 'CASHIER',
        pin: '1234',
      },
    });
    assert.strictEqual(createRes.status, 403);

    const renameRes = await request(baseUrl, `/api/admin/users/${ownerRow.id}`, {
      method: 'PATCH',
      token: ownerToken,
      body: { email: 'superadmin@starters4u.in' },
    });
    assert.strictEqual(renameRes.status, 403);

    const onboardRes = await provisionNewRestaurant({
      name: 'Spoof Kitchen',
      ownerName: 'Attacker',
      phone: '9999988888',
      address: 'Hyderabad',
      email: 'superadmin@starters4u.in',
    });
    assert.strictEqual(onboardRes.success, false);
  });

  await test('Inbound SMAV webhook cannot overwrite or disable superadmin@starters4u.in', async () => {
    const payload = {
      event_id: 'evt-protect-superadmin-1',
      event: 'USER_UPDATED',
      outlet_code: 'MOZZ',
      email: 'superadmin@starters4u.in',
      role: 'STAFF',
      active: false,
    };
    const res = await handleSmavWebhook(
      payload,
      { 'x-smav-delivery-id': 'evt-protect-superadmin-1' },
      JSON.stringify(payload)
    );
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(res.body?.ignored, true);
    assert.strictEqual(superRow.role, 'SUPER_ADMIN');
    assert.strictEqual(superRow.is_active, true);
  });

  await test('SUPER_ADMIN can manage another restaurant across orders, menu, users, settings, and /api/admin/me via x-restaurant-id', async () => {
    const meRes = await request(baseUrl, '/api/admin/me', {
      token: freshSuperToken,
      headers: { 'x-restaurant-id': TEST_RESTAURANT_ID },
    });
    assert.strictEqual(meRes.status, 200);
    assert.strictEqual(meRes.data.restaurant.id, TEST_RESTAURANT_ID);

    const ordersRes = await request(baseUrl, '/api/admin/orders', {
      token: freshSuperToken,
      headers: { 'x-restaurant-id': TEST_RESTAURANT_ID },
    });
    assert.strictEqual(ordersRes.status, 200);
    assert.ok(Array.isArray(ordersRes.data));
    assert.ok(ordersRes.data.some((o: any) => o.id === 'ord-sa-test-b'));

    const menuRes = await request(baseUrl, '/api/admin/menu', {
      token: freshSuperToken,
      headers: { 'x-restaurant-id': TEST_RESTAURANT_ID },
    });
    assert.strictEqual(menuRes.status, 200);

    const usersRes = await request(baseUrl, '/api/admin/users', {
      token: freshSuperToken,
      headers: { 'x-restaurant-id': TEST_RESTAURANT_ID },
    });
    assert.strictEqual(usersRes.status, 200);
    assert.ok(Array.isArray(usersRes.data));
    assert.ok(usersRes.data.some((u: any) => u.email === 'admin@testrestaurant.com'));

    const settingsRes = await request(baseUrl, '/api/admin/settings', {
      token: freshSuperToken,
      headers: { 'x-restaurant-id': TEST_RESTAURANT_ID },
    });
    assert.strictEqual(settingsRes.status, 200);
  });

  await test('SUPER_ADMIN can create and update a secondary SUPER_ADMIN account, while RESTAURANT_OWNER is blocked (403)', async () => {
    const ownerAttempt = await request(baseUrl, '/api/admin/users', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: 'Unauthorized Super',
        email: 'unauth.super@starters4u.in',
        role: 'SUPER_ADMIN',
        pin: '5678',
      },
    });
    assert.strictEqual(ownerAttempt.status, 403);

    const createRes = await request(baseUrl, '/api/admin/users', {
      method: 'POST',
      token: freshSuperToken,
      body: {
        name: 'Co-Founder Super Admin',
        email: 'cofounder@starters4u.in',
        role: 'SUPER_ADMIN',
        pin: '7777',
      },
    });
    assert.strictEqual(createRes.status, 201);
    assert.strictEqual(createRes.data.role, 'SUPER_ADMIN');

    const updateRes = await request(baseUrl, `/api/admin/users/${createRes.data.id}`, {
      method: 'PATCH',
      token: freshSuperToken,
      body: { name: 'Co-Founder Platform Admin', role: 'SUPER_ADMIN' },
    });
    assert.strictEqual(updateRes.status, 200);
    assert.strictEqual(updateRes.data.name, 'Co-Founder Platform Admin');
  });

  await test('RESTAURANT_OWNER still receives 403 on cross-tenant x-restaurant-id and /api/platform/*', async () => {
    const crossOrders = await request(baseUrl, '/api/admin/orders', {
      token: ownerToken,
      headers: { 'x-restaurant-id': TEST_RESTAURANT_ID },
    });
    assert.strictEqual(crossOrders.status, 403);

    const crossMenu = await request(baseUrl, '/api/admin/menu', {
      token: ownerToken,
      headers: { 'x-restaurant-id': TEST_RESTAURANT_ID },
    });
    assert.strictEqual(crossMenu.status, 403);

    const platformStats = await request(baseUrl, '/api/platform/stats', { token: ownerToken });
    assert.strictEqual(platformStats.status, 403);
  });

  await new Promise<void>((resolve) => server.close(() => resolve()));

  console.log('\n=============================================================');
  console.log(`SUPER_ADMIN RBAC SUITE: ${passed} PASSED, ${failed} FAILED`);
  console.log('=============================================================\n');

  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
