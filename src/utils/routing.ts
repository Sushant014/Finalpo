import { AppRoute, BuyerNavRoute, UserRole, UserStatus, VendorNavRoute } from '../types/procurement';

export type LoginPortal = 'admin' | 'buyer' | 'vendor';

export const BUYER_ADMIN_ROUTE_PATHS: Record<BuyerNavRoute, string> = {
  dashboard: '/buyer/dashboard',
  purchase_orders: '/buyer/purchase-orders',
  create_po: '/buyer/create-po',
  vendors: '/buyer/vendors',
  plants: '/buyer/plants',
  materials: '/buyer/materials',
  delivery_tracking: '/buyer/delivery-tracking',
  dispatch_monitoring: '/buyer/dispatch-monitoring',
  invoices: '/buyer/invoices',
  reports: '/buyer/reports',
  notifications: '/buyer/notifications',
  users: '/admin/users',
  audit_logs: '/admin/audit-logs',
  settings: '/admin/settings',
};

export const VENDOR_ROUTE_PATHS: Record<VendorNavRoute, string> = {
  v_dashboard: '/vendor/dashboard',
  v_purchase_orders: '/vendor/purchase-orders',
  v_po_confirmation: '/vendor/po-confirmation',
  v_delivery_schedule: '/vendor/delivery-schedule',
  v_dispatch_management: '/vendor/dispatch-management',
  v_invoices: '/vendor/invoices',
  v_delivery_updates: '/vendor/delivery-updates',
  v_amendments: '/vendor/amendments',
  v_remarks: '/vendor/remarks',
  v_order_history: '/vendor/order-history',
  v_reports: '/vendor/reports',
  v_profile: '/vendor/profile',
};

export const ROUTE_TO_PATH: Record<AppRoute, string> = {
  ...BUYER_ADMIN_ROUTE_PATHS,
  ...VENDOR_ROUTE_PATHS,
};

const PATH_TO_ROUTE: Record<string, AppRoute> = Object.fromEntries(
  Object.entries(ROUTE_TO_PATH).map(([k, v]) => [v, k as AppRoute])
);

const ADMIN_ONLY_ROUTES: ReadonlySet<AppRoute> = new Set(['audit_logs', 'settings']);
const BUYER_OR_ADMIN_ROUTES: ReadonlySet<AppRoute> = new Set(Object.keys(BUYER_ADMIN_ROUTE_PATHS) as AppRoute[]);
const VENDOR_ROUTES: ReadonlySet<AppRoute> = new Set(Object.keys(VENDOR_ROUTE_PATHS) as AppRoute[]);

export function portalToPath(portal: LoginPortal): string {
  return `/login/${portal}`;
}

export function routeToPath(route: AppRoute): string {
  return ROUTE_TO_PATH[route] || '/buyer/dashboard';
}

export function resolveDefaultRoute(role: UserRole): AppRoute {
  if (role === 'vendor') return 'v_dashboard';
  if (role === 'super_admin') return 'dashboard';
  return 'dashboard';
}

export function resolveDefaultPortal(pathname: string): LoginPortal {
  const clean = pathname.toLowerCase();
  if (clean.startsWith('/login/admin') || clean.startsWith('/admin')) return 'admin';
  if (clean.startsWith('/login/vendor') || clean.startsWith('/vendor')) return 'vendor';
  return 'buyer';
}

export function portalForRole(role: UserRole): LoginPortal {
  if (role === 'super_admin') return 'admin';
  if (role === 'vendor') return 'vendor';
  return 'buyer';
}

export function portalMatchesRole(portal: LoginPortal, role: UserRole): boolean {
  if (portal === 'admin') return role === 'super_admin';
  if (portal === 'buyer') return role === 'buyer';
  if (portal === 'vendor') return role === 'vendor';
  return false;
}

export function getPortalLabel(portal: LoginPortal): string {
  if (portal === 'admin') return 'Admin Portal';
  if (portal === 'vendor') return 'Vendor Portal';
  return 'Buyer Portal';
}

export function canAccessRoute(role: UserRole, status: UserStatus, route: AppRoute): boolean {
  if (status !== 'active' || role === 'pending') return false;
  if (role === 'super_admin') {
    return BUYER_OR_ADMIN_ROUTES.has(route);
  }
  if (role === 'buyer') {
    return BUYER_OR_ADMIN_ROUTES.has(route) && !ADMIN_ONLY_ROUTES.has(route);
  }
  if (role === 'vendor') {
    return VENDOR_ROUTES.has(route);
  }
  return false;
}

export interface ParsedLocation {
  isLoginPath: boolean;
  isForgotPasswordPath: boolean;
  portal: LoginPortal;
  requestedRoute: AppRoute | null;
  isUnknownProtectedPath: boolean;
}

export function parsePathname(pathname: string): ParsedLocation {
  const normalized = pathname.replace(/\/+$/, '') || '/';

  if (normalized === '/' || normalized === '/login') {
    return {
      isLoginPath: true,
      isForgotPasswordPath: false,
      portal: 'buyer',
      requestedRoute: null,
      isUnknownProtectedPath: false,
    };
  }
  if (normalized === '/login/admin' || normalized === '/admin/login') {
    return {
      isLoginPath: true,
      isForgotPasswordPath: false,
      portal: 'admin',
      requestedRoute: null,
      isUnknownProtectedPath: false,
    };
  }
  if (normalized === '/login/buyer' || normalized === '/buyer/login') {
    return {
      isLoginPath: true,
      isForgotPasswordPath: false,
      portal: 'buyer',
      requestedRoute: null,
      isUnknownProtectedPath: false,
    };
  }
  if (normalized === '/login/vendor' || normalized === '/vendor/login') {
    return {
      isLoginPath: true,
      isForgotPasswordPath: false,
      portal: 'vendor',
      requestedRoute: null,
      isUnknownProtectedPath: false,
    };
  }
  if (normalized === '/forgot-password') {
    return {
      isLoginPath: true,
      isForgotPasswordPath: true,
      portal: 'buyer',
      requestedRoute: null,
      isUnknownProtectedPath: false,
    };
  }

  const matched = PATH_TO_ROUTE[normalized] || null;
  if (matched) {
    return {
      isLoginPath: false,
      isForgotPasswordPath: false,
      portal: VENDOR_ROUTES.has(matched) ? 'vendor' : ADMIN_ONLY_ROUTES.has(matched) ? 'admin' : 'buyer',
      requestedRoute: matched,
      isUnknownProtectedPath: false,
    };
  }

  if (normalized === '/admin') {
    return {
      isLoginPath: false,
      isForgotPasswordPath: false,
      portal: 'admin',
      requestedRoute: 'users',
      isUnknownProtectedPath: false,
    };
  }
  if (normalized === '/buyer') {
    return {
      isLoginPath: false,
      isForgotPasswordPath: false,
      portal: 'buyer',
      requestedRoute: 'dashboard',
      isUnknownProtectedPath: false,
    };
  }
  if (normalized === '/vendor') {
    return {
      isLoginPath: false,
      isForgotPasswordPath: false,
      portal: 'vendor',
      requestedRoute: 'v_dashboard',
      isUnknownProtectedPath: false,
    };
  }

  return {
    isLoginPath: false,
    isForgotPasswordPath: false,
    portal: resolveDefaultPortal(normalized),
    requestedRoute: null,
    isUnknownProtectedPath: true,
  };
}
