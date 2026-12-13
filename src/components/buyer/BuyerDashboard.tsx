import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  Building2,
  CheckCircle2,
  FilePlus2,
  FileSpreadsheet,
} from 'lucide-react';
import { ProcurementDataState } from '../../hooks/useProcurementData';
import { initializeWorkspaceDefaults } from '../../services/procurementService';
import { AppRoute, PurchaseOrder, UserProfile } from '../../types/procurement';
import {
  ActivityCategory,
  computeBuyerDashboardMetrics,
  DashboardPoFilters,
} from '../../utils/buyerDashboardMetrics';
import { formatCurrency, formatNumber } from '../../utils/validation';
import {
  ErrorBanner,
  KpiTile,
  SectionHeader,
  TableSkeleton,
} from '../common/UiPrimitives';
import {
  DashboardSearchablePoTable,
  UpcomingDeliveryCalendar,
} from './BuyerDashboardCalendarAndTable';

export function BuyerDashboard({
  user,
  data,
  onNavigate,
  onSelectPo,
}: {
  user: UserProfile;
  data: ProcurementDataState;
  onNavigate: (route: AppRoute) => void;
  onSelectPo: (po: PurchaseOrder) => void;
}) {
  const [initializing, setInitializing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [vendorSort, setVendorSort] = useState<'spend' | 'pos' | 'overdue'>('spend');
  const [rightAnalyticsTab, setRightAnalyticsTab] = useState<'plants' | 'trends'>('plants');
  const [activityFilter, setActivityFilter] = useState<'all' | ActivityCategory>('all');
  const [poFilters, setPoFilters] = useState<DashboardPoFilters>({
    searchText: '',
    statusFilter: 'ALL',
    vendorFilter: 'ALL',
    plantFilter: 'ALL',
  });

  const poTableRef = useRef<HTMLDivElement | null>(null);

  const metrics = useMemo(() => computeBuyerDashboardMetrics(data), [data]);

  const sortedVendors = useMemo(() => {
    const list = [...metrics.vendorAnalytics];
    if (vendorSort === 'pos') {
      list.sort((a, b) => b.totalPos - a.totalPos || b.committedSpend - a.committedSpend);
    } else if (vendorSort === 'overdue') {
      list.sort((a, b) => b.overduePos - a.overduePos || b.committedSpend - a.committedSpend);
    } else {
      list.sort((a, b) => b.committedSpend - a.committedSpend || b.totalPos - a.totalPos);
    }
    return list.slice(0, 8);
  }, [metrics.vendorAnalytics, vendorSort]);

  const filteredActivities = useMemo(() => {
    if (activityFilter === 'all') return metrics.recentActivities.slice(0, 10);
    return metrics.recentActivities.filter((a) => a.category === activityFilter).slice(0, 10);
  }, [metrics.recentActivities, activityFilter]);

  const poById = useMemo(
    () => new Map(data.purchaseOrders.map((p) => [p.id, p])),
    [data.purchaseOrders]
  );

  const applyTableFilterAndScroll = (patch: Partial<DashboardPoFilters>) => {
    setPoFilters((prev) => ({ ...prev, ...patch }));
    poTableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleInitializeWorkspace = async () => {
    setInitializing(true);
    setError(null);
    try {
      await initializeWorkspaceDefaults(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initialize workspace master data.');
    } finally {
      setInitializing(false);
    }
  };

  if (data.loading) {
    return (
      <div className="space-y-6">
        <SectionHeader title="Procurement Dashboard" subtitle="Loading live Firestore metrics..." />
        <TableSkeleton rows={6} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Procurement Dashboard"
        subtitle="Live Firestore overview of purchase orders, vendor confirmations, plant deliveries, and supplier activity"
        actions={
          <>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Reports & Exports
            </button>
            <button
              type="button"
              onClick={() => onNavigate('create_po')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              Create Purchase Order
            </button>
          </>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {data.companies.length === 0 && user.role === 'super_admin' && (
        <div className="bg-white border border-blue-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-blue-50 text-blue-700 rounded-md shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Initialize Enterprise Master Data</h2>
              <p className="mt-1 text-xs text-slate-600 max-w-2xl">
                No buyer companies or plants are configured yet. Initialize a starter buyer company, two receiving plants, two approved vendors, sample materials, and global procurement settings in Firestore, or configure them manually under Master Data.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={initializing}
            onClick={handleInitializeWorkspace}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {initializing ? 'Initializing...' : 'Initialize Sample Master Data'}
          </button>
        </div>
      )}

      {/* 6 Primary Requested Live Firestore KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        <KpiTile
          label="Total POs"
          value={formatNumber(metrics.totalPos)}
          subtext={formatCurrency(metrics.totalCommittedSpend, metrics.primaryCurrency)}
          onClick={() => applyTableFilterAndScroll({ statusFilter: 'ALL', vendorFilter: 'ALL', plantFilter: 'ALL' })}
        />
        <KpiTile
          label="Open POs"
          value={formatNumber(metrics.openPos)}
          subtext="Active & in fulfillment"
          tone="info"
          onClick={() => applyTableFilterAndScroll({ statusFilter: 'OPEN' })}
        />
        <KpiTile
          label="Awaiting Confirmation"
          value={formatNumber(metrics.awaitingConfirmation)}
          subtext="Issued, vendor pending"
          tone={metrics.awaitingConfirmation > 0 ? 'warning' : 'neutral'}
          onClick={() => applyTableFilterAndScroll({ statusFilter: 'AWAITING_CONFIRMATION' })}
        />
        <KpiTile
          label="Pending Deliveries"
          value={formatNumber(metrics.pendingDeliveriesCount)}
          subtext={`${formatNumber(metrics.pendingDispatchQty)} disp · ${formatNumber(metrics.pendingReceiptQty)} rcpt qty`}
          tone={metrics.pendingDeliveriesCount > 0 ? 'info' : 'neutral'}
          onClick={() => applyTableFilterAndScroll({ statusFilter: 'PENDING_DELIVERY' })}
        />
        <KpiTile
          label="Overdue POs"
          value={formatNumber(metrics.overduePosCount)}
          subtext={metrics.overduePosCount > 0 ? 'Past expected date' : 'None overdue'}
          tone={metrics.overduePosCount > 0 ? 'danger' : 'neutral'}
          onClick={() => applyTableFilterAndScroll({ statusFilter: 'OVERDUE' })}
        />
        <KpiTile
          label="Completed POs"
          value={formatNumber(metrics.completedPos)}
          subtext="Verified & closed"
          tone="success"
          onClick={() => applyTableFilterAndScroll({ statusFilter: 'Completed' })}
        />
      </div>

      {/* Live Operational Financial & Workflow Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">Committed Spend</div>
          <div className="mt-0.5 text-sm font-semibold font-mono-tabular text-slate-900">
            {formatCurrency(metrics.totalCommittedSpend, metrics.primaryCurrency)}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">Pending Dispatch Qty</div>
          <div className="mt-0.5 text-sm font-semibold font-mono-tabular text-slate-900">
            {formatNumber(metrics.pendingDispatchQty)} units
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">In-Transit / Pending Receipt</div>
          <div className="mt-0.5 text-sm font-semibold font-mono-tabular text-slate-900">
            {formatNumber(metrics.pendingReceiptQty)} units
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('invoices')}
          className="px-4 py-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="text-[11px] font-medium text-slate-500">Pending Invoices</div>
          <div className="mt-0.5 text-sm font-semibold font-mono-tabular text-blue-700">
            {formatNumber(metrics.pendingInvoicesCount)} to verify
          </div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('dispatch_monitoring')}
          className="px-4 py-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="text-[11px] font-medium text-slate-500">Pending Amendments</div>
          <div className="mt-0.5 text-sm font-semibold font-mono-tabular text-slate-900">
            {formatNumber(metrics.pendingAmendmentsCount)} open · {metrics.activeVendorsCount} vendors / {metrics.activePlantsCount} plants
          </div>
        </button>
      </div>

      {/* Vendor-Wise Analytics & Plant-Wise Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Vendor-Wise Analytics */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg flex flex-col overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Vendor-Wise Analytics</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Spend, fulfillment progress, and overdue risk across {metrics.vendorAnalytics.length} active supplier(s)
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(
                [
                  ['spend', 'Spend'],
                  ['pos', 'PO Count'],
                  ['overdue', 'Overdue'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setVendorSort(key)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 cursor-pointer ${
                    vendorSort === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {sortedVendors.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 flex-1">
              No vendor purchase orders recorded in Firestore yet.
            </div>
          ) : (
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium">Vendor</th>
                    <th className="text-right px-3 py-2.5 font-medium">Open / Total</th>
                    <th className="text-right px-3 py-2.5 font-medium">Recv / Ord Qty</th>
                    <th className="text-right px-3 py-2.5 font-medium">Spend</th>
                    <th className="text-right px-4 py-2.5 font-medium">Fulfillment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedVendors.map((v) => {
                    const selected = poFilters.vendorFilter === v.vendorId;
                    return (
                      <tr
                        key={v.vendorId}
                        onClick={() =>
                          applyTableFilterAndScroll({
                            vendorFilter: selected ? 'ALL' : v.vendorId,
                          })
                        }
                        className={`cursor-pointer transition-colors ${
                          selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900">{v.vendorName}</div>
                          <div className="text-[11px] text-slate-500 font-mono-tabular">
                            {v.vendorCode}
                            {v.overduePos > 0 && (
                              <span className="text-red-700 font-medium"> · {v.overduePos} overdue</span>
                            )}
                            {v.pendingInvoices > 0 && (
                              <span> · {v.pendingInvoices} inv pending</span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-tabular text-slate-800 whitespace-nowrap">
                          {v.openPos} / {v.totalPos}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                          {formatNumber(v.receivedQty)} / {formatNumber(v.orderedQty)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                          {formatCurrency(v.committedSpend, v.currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="inline-flex items-center gap-2 justify-end">
                            <div className="w-16 h-1.5 bg-slate-100 rounded overflow-hidden">
                              <div
                                className={`h-full rounded ${
                                  v.overduePos > 0 ? 'bg-amber-600' : 'bg-emerald-600'
                                }`}
                                style={{ width: `${Math.max(0, v.fulfillmentPct)}%` }}
                              />
                            </div>
                            <span className="font-mono-tabular font-semibold text-slate-800 w-9 text-right">
                              {v.fulfillmentPct}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="px-5 py-2.5 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between text-[11px] text-slate-500">
            <span>Click any vendor row to filter the PO table below.</span>
            <button
              type="button"
              onClick={() => onNavigate('vendors')}
              className="text-blue-700 font-medium hover:underline cursor-pointer"
            >
              Manage Vendors
            </button>
          </div>
        </div>

        {/* Plant-Wise Analytics & Monthly/Material Trends */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg flex flex-col overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {rightAnalyticsTab === 'plants' ? 'Plant-Wise Analytics' : 'Monthly & Material-Group Trends'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {rightAnalyticsTab === 'plants'
                  ? `Receiving progress, open orders, and spend across ${metrics.plantAnalytics.length} plant(s)`
                  : 'PO spend cadence by delivery month and top material categories'}
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setRightAnalyticsTab('plants')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 cursor-pointer ${
                  rightAnalyticsTab === 'plants'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Plant Analytics
              </button>
              <button
                type="button"
                onClick={() => setRightAnalyticsTab('trends')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 cursor-pointer ${
                  rightAnalyticsTab === 'trends'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Monthly & Material
              </button>
            </div>
          </div>

          {rightAnalyticsTab === 'plants' ? (
            <>
              {metrics.plantAnalytics.length === 0 ? (
                <div className="p-6 text-xs text-slate-500 flex-1">
                  No plant purchase order distribution recorded yet.
                </div>
              ) : (
                <div className="overflow-x-auto flex-1">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="text-left px-4 py-2.5 font-medium">Plant</th>
                        <th className="text-right px-3 py-2.5 font-medium">Open / Total</th>
                        <th className="text-right px-3 py-2.5 font-medium">Pending Qty</th>
                        <th className="text-right px-3 py-2.5 font-medium">Spend</th>
                        <th className="text-right px-4 py-2.5 font-medium">Received</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {metrics.plantAnalytics.map((pl) => {
                        const selected = poFilters.plantFilter === pl.plantId;
                        return (
                          <tr
                            key={pl.plantId}
                            onClick={() =>
                              applyTableFilterAndScroll({
                                plantFilter: selected ? 'ALL' : pl.plantId,
                              })
                            }
                            className={`cursor-pointer transition-colors ${
                              selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="px-4 py-2.5">
                              <div className="font-medium text-slate-900">{pl.plantCode}</div>
                              <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                                {pl.plantName}
                                {pl.overduePos > 0 && (
                                  <span className="text-red-700 font-medium"> · {pl.overduePos} overdue</span>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono-tabular text-slate-800 whitespace-nowrap">
                              {pl.openPos} / {pl.totalPos}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                              {formatNumber(pl.pendingDeliveryQty)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                              {formatCurrency(pl.committedSpend, pl.currency)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <div className="inline-flex items-center gap-2 justify-end">
                                <div className="w-16 h-1.5 bg-slate-100 rounded overflow-hidden">
                                  <div
                                    className="h-full bg-blue-700 rounded"
                                    style={{ width: `${Math.max(0, pl.receiptPct)}%` }}
                                  />
                                </div>
                                <span className="font-mono-tabular font-semibold text-slate-800 w-9 text-right">
                                  {pl.receiptPct}%
                                </span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="px-5 py-2.5 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between text-[11px] text-slate-500">
                <span>Click any plant row to filter the PO table below.</span>
                <button
                  type="button"
                  onClick={() => onNavigate('plants')}
                  className="text-blue-700 font-medium hover:underline cursor-pointer"
                >
                  Manage Plants
                </button>
              </div>
            </>
          ) : (
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-6 flex-1">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">Monthly PO Volume</h3>
                {metrics.monthlyTrends.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">No monthly PO data yet.</p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {(() => {
                      const maxAmt = Math.max(...metrics.monthlyTrends.map((m) => m.amount), 1);
                      return metrics.monthlyTrends.map((m) => (
                        <div key={m.month} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-800">{m.month}</span>
                            <span className="font-mono-tabular text-slate-600">
                              {m.count} POs · {formatCurrency(m.amount, metrics.primaryCurrency)}
                            </span>
                          </div>
                          <div className="h-1.5 bg-slate-100 rounded overflow-hidden">
                            <div
                              className="h-full bg-blue-700 rounded"
                              style={{ width: `${Math.max(4, Math.round((m.amount / maxAmt) * 100))}%` }}
                            />
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-900">Material-Group Spend</h3>
                {metrics.materialGroups.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">No PO line items yet.</p>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100">
                    {metrics.materialGroups.map((mg) => (
                      <div key={mg.group} className="py-1.5 flex items-center justify-between text-xs gap-2">
                        <div className="min-w-0">
                          <div className="font-medium text-slate-800 truncate">{mg.group}</div>
                          <div className="text-[11px] font-mono-tabular text-slate-500">
                            {mg.itemCount} items · {formatNumber(mg.orderedQty)} qty
                          </div>
                        </div>
                        <div className="font-mono-tabular font-semibold text-slate-900 shrink-0">
                          {formatCurrency(mg.amount, metrics.primaryCurrency)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Upcoming Delivery Calendar */}
      <UpcomingDeliveryCalendar
        purchaseOrders={data.purchaseOrders}
        calendarEventsByDate={metrics.calendarEventsByDate}
        overduePos={metrics.overduePos}
        upcomingPos={metrics.upcomingPos}
        onSelectPo={onSelectPo}
        onOpenTracking={() => onNavigate('delivery_tracking')}
      />

      {/* Searchable Purchase Order Table */}
      <DashboardSearchablePoTable
        data={data}
        filters={poFilters}
        onFiltersChange={setPoFilters}
        onSelectPo={onSelectPo}
        onCreateNew={() => onNavigate('create_po')}
        tableRef={poTableRef}
      />

      {/* Live Recent Activities Feed */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Recent Activities</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Real-time stream of PO issuances, vendor confirmations, dispatches, GRNs, invoices, and amendments
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                ['all', 'All'],
                ['confirmations', 'Confirmations'],
                ['dispatches', 'Dispatches & GRN'],
                ['invoices', 'Invoices & Amendments'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActivityFilter(key)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 cursor-pointer ${
                  activityFilter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredActivities.length === 0 ? (
          <div className="p-6 text-xs text-slate-500 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-slate-400 shrink-0" />
            <span>Recent workflow events will appear here automatically as orders and dispatches occur in Firestore.</span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredActivities.map((act) => {
              const linkedPo = act.poId ? poById.get(act.poId) : undefined;
              return (
                <div
                  key={act.id}
                  className="px-5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-slate-50/70"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Activity className="w-3.5 h-3.5 text-blue-700 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-slate-900 font-medium">
                        {linkedPo ? (
                          <button
                            type="button"
                            onClick={() => onSelectPo(linkedPo)}
                            className="text-blue-700 hover:underline font-semibold text-left cursor-pointer"
                          >
                            {act.title}
                          </button>
                        ) : (
                          <span>{act.title}</span>
                        )}
                        <span className="text-slate-400 mx-1.5">·</span>
                        <span className="text-slate-600 font-normal">{act.description}</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-[11px] font-mono-tabular text-slate-500 whitespace-nowrap shrink-0 pl-6 sm:pl-0">
                    <span>{act.actorLabel}</span>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span>{act.timestampLabel}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
