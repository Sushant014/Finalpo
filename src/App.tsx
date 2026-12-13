/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { AuthScreen } from './components/auth/AuthScreen';
import {
  AuditLogsView,
  BuyerInvoiceView,
  NotificationsView,
  ReportsAnalyticsView,
  SettingsView,
  UserManagementView,
} from './components/buyer/AdminAndOpsViews';
import { BuyerDashboard } from './components/buyer/BuyerDashboard';
import { CreatePurchaseOrderView } from './components/buyer/CreatePurchaseOrderView';
import {
  DeliveryTrackingView,
  DispatchMonitoringView,
} from './components/buyer/DeliveryAndDispatchView';
import {
  MaterialManagementView,
  PlantManagementView,
  VendorManagementView,
} from './components/buyer/MasterDataViews';
import { PurchaseOrderDetailModal } from './components/buyer/PurchaseOrderDetailModal';
import { PurchaseOrderListView } from './components/buyer/PurchaseOrderListView';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { AppShell } from './components/layout/AppShell';
import {
  VendorAmendmentsView,
  VendorDashboard,
  VendorDeliveryScheduleView,
  VendorHistoryReportsAndProfileView,
  VendorPoConfirmationView,
  VendorRemarksView,
} from './components/vendor/VendorDashboardAndOrders';
import {
  VendorDeliveryUpdatesView,
  VendorDispatchManagementView,
  VendorInvoiceManagementView,
} from './components/vendor/VendorDispatchAndInvoiceView';
import { AuthProvider, useAuth } from './context/AuthContext';
import { useProcurementData } from './hooks/useProcurementData';
import { AppRoute, PurchaseOrder, UserRole, VendorNavRoute } from './types/procurement';
import {
  canAccessRoute,
  LoginPortal,
  parsePathname,
  portalForRole,
  portalToPath,
  resolveDefaultRoute,
  routeToPath,
} from './utils/routing';

function UnauthorizedRouteScreen({
  role,
  attemptedPath,
  onReturnHome,
}: {
  role: UserRole;
  attemptedPath: string;
  onReturnHome: () => void;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-8 max-w-xl mx-auto my-8 text-center">
      <div className="w-12 h-12 rounded-md bg-red-50 text-red-700 flex items-center justify-center mx-auto">
        <ShieldAlert className="w-6 h-6" />
      </div>
      <h1 className="mt-4 text-lg font-semibold text-slate-900">403 — Unauthorized Route Access</h1>
      <p className="mt-2 text-xs text-slate-600 leading-relaxed">
        Your active role (<span className="font-semibold text-slate-900">{role}</span>) does not have permission to access{' '}
        <span className="font-mono-tabular font-medium text-slate-800">{attemptedPath}</span>. Cross-role and cross-company portal navigation is blocked.
      </p>
      <button
        type="button"
        onClick={onReturnHome}
        className="mt-5 inline-flex items-center justify-center px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
      >
        Return to Authorized Dashboard
      </button>
    </div>
  );
}

function WorkspaceApp() {
  const { authReady, firebaseUser, userProfile, signOut } = useAuth();
  const data = useProcurementData(authReady, userProfile);
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/login/buyer'
  );
  const [unauthorizedRedirectNotice, setUnauthorizedRedirectNotice] = useState<string | null>(null);
  const [selectedPoId, setSelectedPoId] = useState<string | null>(null);
  const [editingPoId, setEditingPoId] = useState<string | null>(null);
  const [vendorContextPoId, setVendorContextPoId] = useState<string | null>(null);

  useEffect(() => {
    const handlePopState = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const replaceUrl = useCallback((nextPath: string) => {
    if (typeof window === 'undefined') return;
    if (window.location.pathname !== nextPath) {
      window.history.replaceState(null, '', nextPath);
    }
    setPathname(nextPath);
  }, []);

  const pushUrl = useCallback((nextPath: string) => {
    if (typeof window === 'undefined') return;
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, '', nextPath);
    }
    setPathname(nextPath);
  }, []);

  const parsedLocation = useMemo(() => parsePathname(pathname), [pathname]);

  const isAuthorizedSession = Boolean(
    firebaseUser && userProfile && userProfile.role !== 'pending' && userProfile.status === 'active'
  );

  // Redirect unauthenticated users requesting protected paths to their corresponding login portal URL
  useEffect(() => {
    if (!authReady) return;
    if (!isAuthorizedSession && !parsedLocation.isLoginPath) {
      setUnauthorizedRedirectNotice(
        `Authentication required: sign in to access ${pathname || 'that workspace route'}.`
      );
      replaceUrl(portalToPath(parsedLocation.portal));
    }
  }, [authReady, isAuthorizedSession, parsedLocation, pathname, replaceUrl]);

  // Redirect authenticated users landing on root or login/forgot paths to their default role dashboard
  useEffect(() => {
    if (!authReady || !isAuthorizedSession || !userProfile) return;
    if (parsedLocation.isLoginPath) {
      setUnauthorizedRedirectNotice(null);
      replaceUrl(routeToPath(resolveDefaultRoute(userProfile.role)));
    }
  }, [authReady, isAuthorizedSession, parsedLocation.isLoginPath, userProfile, replaceUrl]);

  const handlePortalChange = useCallback(
    (nextPortal: LoginPortal) => {
      setUnauthorizedRedirectNotice(null);
      pushUrl(portalToPath(nextPortal));
    },
    [pushUrl]
  );

  const handleNavigate = useCallback(
    (nextRoute: AppRoute) => {
      if (!userProfile) return;
      if (!canAccessRoute(userProfile.role, userProfile.status, nextRoute)) {
        return;
      }
      if (nextRoute !== 'create_po') {
        setEditingPoId(null);
      }
      pushUrl(routeToPath(nextRoute));
    },
    [pushUrl, userProfile]
  );

  const handleSignOut = useCallback(async () => {
    const targetPortal = userProfile ? portalForRole(userProfile.role) : parsedLocation.portal;
    setSelectedPoId(null);
    setEditingPoId(null);
    setUnauthorizedRedirectNotice(null);
    await signOut();
    replaceUrl(portalToPath(targetPortal));
  }, [parsedLocation.portal, replaceUrl, signOut, userProfile]);

  const selectedPo = useMemo(
    () => (selectedPoId ? data.purchaseOrders.find((p) => p.id === selectedPoId) ?? null : null),
    [selectedPoId, data.purchaseOrders]
  );

  const editingPo = useMemo(
    () => (editingPoId ? data.purchaseOrders.find((p) => p.id === editingPoId) ?? null : null),
    [editingPoId, data.purchaseOrders]
  );

  const editingItems = useMemo(
    () => (editingPoId ? data.poItems.filter((item) => item.poId === editingPoId) : []),
    [editingPoId, data.poItems]
  );

  const handleSelectPo = (po: PurchaseOrder) => {
    setSelectedPoId(po.id);
  };

  const handleEditPo = (po: PurchaseOrder) => {
    setSelectedPoId(null);
    setEditingPoId(po.id);
    pushUrl(routeToPath('create_po'));
  };

  const handleVendorNavigate = useCallback(
    (nextRoute: AppRoute, contextPoId?: string) => {
      setVendorContextPoId(contextPoId ?? null);
      handleNavigate(nextRoute);
    },
    [handleNavigate]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f4f6f9] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-lg px-6 py-5 text-sm text-slate-700 font-medium">
          Initializing PO Management System...
        </div>
      </div>
    );
  }

  if (!isAuthorizedSession || !userProfile) {
    return (
      <AuthScreen
        initialPortal={parsedLocation.portal}
        initialForgotPassword={parsedLocation.isForgotPasswordPath}
        onPortalChange={handlePortalChange}
        unauthorizedNotice={unauthorizedRedirectNotice}
      />
    );
  }

  const defaultRoute = resolveDefaultRoute(userProfile.role);
  const requestedRoute = parsedLocation.requestedRoute;
  const isRouteDenied =
    parsedLocation.isUnknownProtectedPath ||
    (requestedRoute !== null && !canAccessRoute(userProfile.role, userProfile.status, requestedRoute));
  const activeRoute: AppRoute =
    requestedRoute && canAccessRoute(userProfile.role, userProfile.status, requestedRoute)
      ? requestedRoute
      : defaultRoute;

  const unreadNotifications = data.notifications.filter((n) => !n.isRead).length;
  const pendingConfirmations = data.purchaseOrders.filter(
    (p) => p.poStatus === 'Issued' && p.vendorConfirmationStatus === 'Pending confirmation'
  ).length;
  const pendingAmendments = data.amendmentRequests.filter((a) => a.status === 'Pending').length;

  const renderContent = () => {
    if (isRouteDenied) {
      return (
        <UnauthorizedRouteScreen
          role={userProfile.role}
          attemptedPath={pathname}
          onReturnHome={() => handleNavigate(defaultRoute)}
        />
      );
    }

    if (userProfile.role === 'vendor') {
      switch (activeRoute) {
        case 'v_dashboard':
          return (
            <VendorDashboard
              user={userProfile}
              data={data}
              onNavigate={handleVendorNavigate}
              onSelectPo={handleSelectPo}
            />
          );
        case 'v_purchase_orders':
          return <PurchaseOrderListView data={data} isVendorView onSelectPo={handleSelectPo} />;
        case 'v_po_confirmation':
          return (
            <VendorPoConfirmationView
              user={userProfile}
              data={data}
              onSelectPo={handleSelectPo}
              onNavigate={handleVendorNavigate}
            />
          );
        case 'v_delivery_schedule':
          return (
            <VendorDeliveryScheduleView
              user={userProfile}
              data={data}
              initialPoId={vendorContextPoId}
            />
          );
        case 'v_dispatch_management':
          return (
            <VendorDispatchManagementView
              user={userProfile}
              data={data}
              initialPoId={vendorContextPoId}
            />
          );
        case 'v_invoices':
          return (
            <VendorInvoiceManagementView
              user={userProfile}
              data={data}
              initialPoId={vendorContextPoId}
            />
          );
        case 'v_delivery_updates':
          return <VendorDeliveryUpdatesView user={userProfile} data={data} />;
        case 'v_amendments':
          return (
            <VendorAmendmentsView
              user={userProfile}
              data={data}
              initialPoId={vendorContextPoId}
            />
          );
        case 'v_remarks':
          return (
            <VendorRemarksView
              user={userProfile}
              data={data}
              initialPoId={vendorContextPoId}
            />
          );
        case 'v_order_history':
        case 'v_reports':
        case 'v_profile':
          return (
            <VendorHistoryReportsAndProfileView
              view={activeRoute}
              user={userProfile}
              data={data}
              onSelectPo={handleSelectPo}
            />
          );
        default:
          return (
            <VendorDashboard
              user={userProfile}
              data={data}
              onNavigate={handleVendorNavigate}
              onSelectPo={handleSelectPo}
            />
          );
      }
    }

    // Super Admin & Buyer Routes
    switch (activeRoute) {
      case 'dashboard':
        return (
          <BuyerDashboard
            user={userProfile}
            data={data}
            onNavigate={handleNavigate}
            onSelectPo={handleSelectPo}
          />
        );
      case 'purchase_orders':
        return (
          <PurchaseOrderListView
            data={data}
            onSelectPo={handleSelectPo}
            onEditPo={handleEditPo}
            onCreateNew={() => {
              setEditingPoId(null);
              handleNavigate('create_po');
            }}
          />
        );
      case 'create_po':
        return (
          <CreatePurchaseOrderView
            user={userProfile}
            data={data}
            editingPo={editingPo}
            editingItems={editingItems}
            onCancelEdit={() => setEditingPoId(null)}
            onNavigate={handleNavigate}
          />
        );
      case 'vendors':
        return <VendorManagementView user={userProfile} data={data} />;
      case 'plants':
        return <PlantManagementView user={userProfile} data={data} />;
      case 'materials':
        return <MaterialManagementView user={userProfile} data={data} />;
      case 'delivery_tracking':
        return <DeliveryTrackingView data={data} onSelectPo={handleSelectPo} />;
      case 'dispatch_monitoring':
        return <DispatchMonitoringView user={userProfile} data={data} onSelectPo={handleSelectPo} />;
      case 'invoices':
        return <BuyerInvoiceView user={userProfile} data={data} />;
      case 'reports':
        return <ReportsAnalyticsView data={data} />;
      case 'notifications':
        return <NotificationsView user={userProfile} data={data} />;
      case 'users':
        return <UserManagementView user={userProfile} data={data} />;
      case 'audit_logs':
        return <AuditLogsView data={data} />;
      case 'settings':
        return <SettingsView user={userProfile} data={data} />;
      default:
        return (
          <BuyerDashboard
            user={userProfile}
            data={data}
            onNavigate={handleNavigate}
            onSelectPo={handleSelectPo}
          />
        );
    }
  };

  return (
    <AppShell
      user={userProfile}
      activeRoute={activeRoute}
      onNavigate={handleNavigate}
      unreadNotifications={unreadNotifications}
      pendingConfirmations={pendingConfirmations}
      pendingAmendments={pendingAmendments}
      onSignOut={handleSignOut}
    >
      {renderContent()}
      <PurchaseOrderDetailModal
        po={selectedPo}
        user={userProfile}
        data={data}
        onClose={() => setSelectedPoId(null)}
        onEditPo={userProfile.role !== 'vendor' ? handleEditPo : undefined}
        onVendorNavigate={
          userProfile.role === 'vendor'
            ? (route: VendorNavRoute, poId: string) => handleVendorNavigate(route, poId)
            : undefined
        }
      />
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <WorkspaceApp />
      </AuthProvider>
    </ErrorBoundary>
  );
}
