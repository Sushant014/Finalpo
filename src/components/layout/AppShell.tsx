import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  CalendarClock,
  CheckSquare,
  ClipboardList,
  Factory,
  FileCheck2,
  FilePlus2,
  FileSpreadsheet,
  History,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  Receipt,
  Settings,
  Shield,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { AppRoute, UserProfile } from '../../types/procurement';

interface NavItem {
  id: AppRoute;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  roles: ('super_admin' | 'buyer' | 'vendor')[];
  badge?: number;
}

export function AppShell({
  user,
  activeRoute,
  onNavigate,
  unreadNotifications,
  pendingConfirmations,
  pendingAmendments,
  onSignOut,
  children,
}: {
  user: UserProfile;
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  unreadNotifications: number;
  pendingConfirmations: number;
  pendingAmendments: number;
  onSignOut: () => void;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const buyerNav: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', Icon: BarChart3, roles: ['super_admin', 'buyer'] },
    { id: 'purchase_orders', label: 'Purchase Orders', Icon: ClipboardList, roles: ['super_admin', 'buyer'] },
    { id: 'create_po', label: 'Create Purchase Order', Icon: FilePlus2, roles: ['super_admin', 'buyer'] },
    { id: 'vendors', label: 'Vendor Management', Icon: Building2, roles: ['super_admin', 'buyer'] },
    { id: 'plants', label: 'Plant Management', Icon: Factory, roles: ['super_admin', 'buyer'] },
    { id: 'materials', label: 'Material Management', Icon: Package, roles: ['super_admin', 'buyer'] },
    { id: 'delivery_tracking', label: 'Delivery Tracking', Icon: Activity, roles: ['super_admin', 'buyer'] },
    { id: 'dispatch_monitoring', label: 'Dispatch Monitoring', Icon: Truck, roles: ['super_admin', 'buyer'], badge: pendingAmendments || undefined },
    { id: 'invoices', label: 'Invoice Management', Icon: Receipt, roles: ['super_admin', 'buyer'] },
    { id: 'reports', label: 'Reports and Analytics', Icon: FileSpreadsheet, roles: ['super_admin', 'buyer'] },
    { id: 'notifications', label: 'Notifications', Icon: Bell, roles: ['super_admin', 'buyer'], badge: unreadNotifications || undefined },
    { id: 'users', label: 'User Management', Icon: Users, roles: ['super_admin', 'buyer'] },
    { id: 'audit_logs', label: 'Audit Logs', Icon: Shield, roles: ['super_admin'] },
    { id: 'settings', label: 'Settings', Icon: Settings, roles: ['super_admin'] },
  ];

  const vendorNav: NavItem[] = [
    { id: 'v_dashboard', label: 'Dashboard', Icon: BarChart3, roles: ['vendor'] },
    { id: 'v_purchase_orders', label: 'My Purchase Orders', Icon: ClipboardList, roles: ['vendor'] },
    { id: 'v_po_confirmation', label: 'PO Confirmation', Icon: CheckSquare, roles: ['vendor'], badge: pendingConfirmations || undefined },
    { id: 'v_delivery_schedule', label: 'Delivery Schedule', Icon: CalendarClock, roles: ['vendor'] },
    { id: 'v_dispatch_management', label: 'Dispatch Management', Icon: Truck, roles: ['vendor'] },
    { id: 'v_invoices', label: 'Invoice Management', Icon: Receipt, roles: ['vendor'] },
    { id: 'v_delivery_updates', label: 'Delivery Updates', Icon: Activity, roles: ['vendor'] },
    { id: 'v_amendments', label: 'Amendment Requests', Icon: FileCheck2, roles: ['vendor'] },
    { id: 'v_remarks', label: 'Remarks and Communication', Icon: MessageSquare, roles: ['vendor'] },
    { id: 'v_order_history', label: 'Order History', Icon: History, roles: ['vendor'] },
    { id: 'v_reports', label: 'Reports', Icon: FileSpreadsheet, roles: ['vendor'] },
    { id: 'v_profile', label: 'My Company Profile', Icon: Building2, roles: ['vendor'] },
  ];

  const items = (user.role === 'vendor' ? vendorNav : buyerNav).filter((i) =>
    user.role === 'super_admin' || user.role === 'buyer' || user.role === 'vendor'
      ? i.roles.includes(user.role)
      : false
  );

  const activeItem = items.find((i) => i.id === activeRoute);
  const roleLabel =
    user.role === 'super_admin'
      ? 'Super Admin'
      : user.role === 'buyer'
      ? 'Buyer'
      : 'Vendor Portal';

  const handleSelect = (route: AppRoute) => {
    onNavigate(route);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0f172a] text-slate-200">
      <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded bg-blue-600 text-white flex items-center justify-center font-semibold text-xs shrink-0">
            PO
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white truncate">PO Management</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1 text-slate-400 hover:text-white"
          aria-label="Close sidebar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-4 py-3 border-b border-slate-800/80 text-xs text-slate-400">
        <div className="font-medium text-slate-200 truncate">{user.displayName}</div>
        <div className="mt-0.5 truncate">{roleLabel}</div>
      </div>

      <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5">
        {items.map((item) => {
          const active = item.id === activeRoute;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <item.Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && item.badge > 0 && (
                <span
                  className={`px-1.5 py-0.5 text-[11px] font-mono-tabular rounded ${
                    active ? 'bg-blue-900 text-white' : 'bg-slate-800 text-blue-300'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-800 shrink-0">
        <button
          type="button"
          onClick={onSignOut}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f4f6f9] flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile sidebar drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="w-64 h-full shrink-0">{sidebarContent}</div>
          <div
            className="flex-1 bg-slate-900/50"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-semibold text-slate-900 whitespace-nowrap">PO Management System</span>
              <span className="text-slate-300" aria-hidden="true">/</span>
              <span className="text-slate-600 truncate">{activeItem?.label || 'Workspace'}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {user.role !== 'vendor' && (
              <button
                type="button"
                onClick={() => handleSelect('notifications')}
                className="relative inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Bell className="w-3.5 h-3.5 text-slate-600" />
                <span className="hidden sm:inline">Alerts</span>
                {unreadNotifications > 0 && (
                  <span className="font-mono-tabular text-blue-700 font-semibold">
                    ({unreadNotifications})
                  </span>
                )}
              </button>
            )}
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-600 whitespace-nowrap shrink-0">
              <span className="font-medium text-slate-900">{user.email}</span>
              <span aria-hidden="true">·</span>
              <span>{roleLabel}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
