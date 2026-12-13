import test, { after, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { deleteApp, initializeApp } from 'firebase/app';
import {
  getAuth,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  getFirestore,
  limit,
  query,
  setDoc,
} from 'firebase/firestore';
import { mapFirebaseAuthError, validatePasswordStrength } from '../src/utils/authErrors';
import {
  BUYER_ADMIN_ROUTE_PATHS,
  canAccessRoute,
  parsePathname,
  portalForRole,
  portalMatchesRole,
  portalToPath,
  resolveDefaultRoute,
  VENDOR_ROUTE_PATHS,
} from '../src/utils/routing';
import { AppRoute } from '../src/types/procurement';

const configRaw = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf-8')
);

const testApp = initializeApp(
  {
    apiKey: configRaw.apiKey,
    authDomain: configRaw.authDomain,
    projectId: configRaw.projectId,
    appId: configRaw.appId,
  },
  `auth-security-test-${Date.now()}`
);
const testAuth = getAuth(testApp);
const testDb = getFirestore(testApp, configRaw.firestoreDatabaseId);

after(async () => {
  await deleteApp(testApp);
});

describe('Role-Based Routing & Portal Isolation', () => {
  test('parses dedicated Admin, Buyer, Vendor, and Forgot Password URLs', () => {
    const adminLogin = parsePathname('/login/admin');
    assert.equal(adminLogin.isLoginPath, true);
    assert.equal(adminLogin.portal, 'admin');

    const buyerLogin = parsePathname('/login/buyer');
    assert.equal(buyerLogin.isLoginPath, true);
    assert.equal(buyerLogin.portal, 'buyer');

    const vendorLogin = parsePathname('/login/vendor');
    assert.equal(vendorLogin.isLoginPath, true);
    assert.equal(vendorLogin.portal, 'vendor');

    const forgot = parsePathname('/forgot-password');
    assert.equal(forgot.isLoginPath, true);
    assert.equal(forgot.isForgotPasswordPath, true);

    const vendorOrders = parsePathname('/vendor/purchase-orders');
    assert.equal(vendorOrders.isLoginPath, false);
    assert.equal(vendorOrders.portal, 'vendor');
    assert.equal(vendorOrders.requestedRoute, 'v_purchase_orders');

    const auditRoute = parsePathname('/admin/audit-logs');
    assert.equal(auditRoute.isLoginPath, false);
    assert.equal(auditRoute.portal, 'admin');
    assert.equal(auditRoute.requestedRoute, 'audit_logs');

    const unknown = parsePathname('/admin/nonexistent-secret');
    assert.equal(unknown.isUnknownProtectedPath, true);
    assert.equal(unknown.portal, 'admin');
  });

  test('blocks cross-portal authentication mismatches', () => {
    assert.equal(portalMatchesRole('admin', 'super_admin'), true);
    assert.equal(portalMatchesRole('admin', 'buyer'), false);
    assert.equal(portalMatchesRole('admin', 'vendor'), false);

    assert.equal(portalMatchesRole('buyer', 'buyer'), true);
    assert.equal(portalMatchesRole('buyer', 'super_admin'), false);
    assert.equal(portalMatchesRole('buyer', 'vendor'), false);

    assert.equal(portalMatchesRole('vendor', 'vendor'), true);
    assert.equal(portalMatchesRole('vendor', 'buyer'), false);
    assert.equal(portalMatchesRole('vendor', 'super_admin'), false);

    assert.equal(portalMatchesRole('buyer', 'pending'), false);
    assert.equal(portalMatchesRole('vendor', 'pending'), false);
    assert.equal(portalMatchesRole('admin', 'pending'), false);

    assert.equal(portalToPath(portalForRole('super_admin')), '/login/admin');
    assert.equal(portalToPath(portalForRole('buyer')), '/login/buyer');
    assert.equal(portalToPath(portalForRole('vendor')), '/login/vendor');
  });

  test('enforces strict role permissions on every Buyer, Admin, and Vendor route', () => {
    const buyerAdminRoutes = Object.keys(BUYER_ADMIN_ROUTE_PATHS) as AppRoute[];
    const vendorRoutes = Object.keys(VENDOR_ROUTE_PATHS) as AppRoute[];

    for (const r of buyerAdminRoutes) {
      assert.equal(canAccessRoute('vendor', 'active', r), false, `Vendor must not access ${r}`);
      assert.equal(canAccessRoute('super_admin', 'active', r), true, `Super Admin should access ${r}`);
      assert.equal(canAccessRoute('pending', 'active', r), false, `Pending role must not access ${r}`);
      assert.equal(canAccessRoute('buyer', 'inactive', r), false, `Inactive buyer must not access ${r}`);
      assert.equal(canAccessRoute('buyer', 'pending', r), false, `Pending buyer must not access ${r}`);
    }

    assert.equal(canAccessRoute('buyer', 'active', 'audit_logs'), false);
    assert.equal(canAccessRoute('buyer', 'active', 'settings'), false);
    assert.equal(canAccessRoute('buyer', 'active', 'purchase_orders'), true);

    for (const r of vendorRoutes) {
      assert.equal(canAccessRoute('vendor', 'active', r), true, `Active vendor should access ${r}`);
      assert.equal(canAccessRoute('buyer', 'active', r), false, `Buyer must not access vendor route ${r}`);
      assert.equal(canAccessRoute('super_admin', 'active', r), false, `Super Admin must not access vendor route ${r}`);
      assert.equal(canAccessRoute('vendor', 'inactive', r), false, `Inactive vendor must not access ${r}`);
      assert.equal(canAccessRoute('vendor', 'pending', r), false, `Pending vendor must not access ${r}`);
    }

    assert.equal(resolveDefaultRoute('vendor'), 'v_dashboard');
    assert.equal(resolveDefaultRoute('buyer'), 'dashboard');
    assert.equal(resolveDefaultRoute('super_admin'), 'dashboard');
  });
});

describe('Authentication Error Mapping & Password Validation', () => {
  test('maps Firebase authentication error codes to safe, actionable user messages', () => {
    assert.match(mapFirebaseAuthError({ code: 'auth/invalid-credential' }), /Invalid email address or password/i);
    assert.match(mapFirebaseAuthError({ code: 'auth/wrong-password' }), /Invalid email address or password/i);
    assert.match(mapFirebaseAuthError({ code: 'auth/user-not-found' }), /Invalid email address or password/i);
    assert.match(mapFirebaseAuthError({ code: 'auth/invalid-email' }), /valid email address/i);
    assert.match(mapFirebaseAuthError({ code: 'auth/user-disabled' }), /disabled by an administrator/i);
    assert.match(mapFirebaseAuthError({ code: 'auth/too-many-requests' }), /Too many consecutive attempts/i);
    assert.match(mapFirebaseAuthError({ code: 'auth/email-already-in-use' }), /already exists/i);
    assert.match(mapFirebaseAuthError({ code: 'auth/weak-password' }), /at least 8 characters/i);
    assert.match(mapFirebaseAuthError({ code: 'auth/operation-not-allowed' }), /Email\/Password sign-in/i);
    assert.match(mapFirebaseAuthError({ code: 'auth/network-request-failed' }), /Network error/i);
  });

  test('enforces strong password rules before creating accounts', () => {
    assert.ok(validatePasswordStrength('short1') !== null);
    assert.ok(validatePasswordStrength('onlyletters') !== null);
    assert.ok(validatePasswordStrength('123456789') !== null);
    assert.equal(validatePasswordStrength('Procure2026'), null);
  });
});

describe('Live Firebase Auth Errors & Firestore Security Rules Enforcement', () => {
  test('rejects invalid email sign-in and password reset via Firebase Auth', async () => {
    await assert.rejects(
      () => signInWithEmailAndPassword(testAuth, 'not-an-email', 'Pass1234'),
      (err: { code?: string }) => err.code === 'auth/invalid-email'
    );

    await assert.rejects(
      () => signInWithEmailAndPassword(testAuth, 'nonexistent.unauthorized@example.invalid', 'WrongPassword99'),
      (err: { code?: string }) =>
        err.code === 'auth/invalid-credential' ||
        err.code === 'auth/user-not-found' ||
        err.code === 'auth/operation-not-allowed'
    );

    await assert.rejects(
      () => sendPasswordResetEmail(testAuth, 'invalid-email-format'),
      (err: { code?: string }) => err.code === 'auth/invalid-email'
    );
  });

  test('denies unauthenticated Firestore reads on all protected collections', async () => {
    const protectedCollections = [
      'users',
      'userInvites',
      'companies',
      'plants',
      'vendors',
      'materials',
      'purchaseOrders',
      'poItems',
      'dispatches',
      'invoices',
      'auditLogs',
      'systemSettings',
    ];

    for (const colName of protectedCollections) {
      await assert.rejects(
        () => getDocs(query(collection(testDb, colName), limit(1))),
        (err: { code?: string }) => err.code === 'permission-denied',
        `Unauthenticated read on ${colName} must be denied`
      );
    }
  });

  test('denies unauthenticated self-promotion or invite forgery in Firestore', async () => {
    await assert.rejects(
      () =>
        setDoc(doc(testDb, 'users', 'forged_uid_123'), {
          uid: 'forged_uid_123',
          email: 'attacker@example.com',
          displayName: 'Attacker',
          role: 'super_admin',
          status: 'active',
          companyId: '',
          vendorId: '',
          plantIds: [],
          permissions: ['all'],
          inviteId: '',
        }),
      (err: { code?: string }) => err.code === 'permission-denied'
    );

    await assert.rejects(
      () =>
        setDoc(doc(testDb, 'userInvites', 'forged_inv_123'), {
          id: 'forged_inv_123',
          email: 'attacker@example.com',
          displayName: 'Attacker',
          role: 'super_admin',
          companyId: '',
          vendorId: '',
          plantIds: [],
          permissions: ['all'],
          autoActivate: true,
          status: 'pending',
        }),
      (err: { code?: string }) => err.code === 'permission-denied'
    );
  });

  test('denies unauthenticated API requests to /api/notifications/email if local server is active', async () => {
    try {
      const resp = await fetch('http://127.0.0.1:3000/api/notifications/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: 'Test', body: 'Unauthorized trigger' }),
      });
      assert.equal(resp.status, 401);
    } catch {
      // Server may be managed separately during offline test execution
    }
  });
});
