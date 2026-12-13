import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  FileCheck2,
  FileDown,
  FileSpreadsheet,
  MessageSquare,
  Receipt,
  Send,
  Truck,
  XCircle,
} from 'lucide-react';
import { ProcurementDataState } from '../../hooks/useProcurementData';
import {
  downloadDeliveryReportPdf,
  exportDeliveryReportExcel,
  exportPurchaseOrdersExcel,
} from '../../services/excelPdfService';
import {
  createAmendmentRequest,
  createPoRemark,
  markNotificationRead,
  saveDeliverySchedule,
  submitVendorPoConfirmation,
  updateDeliverySchedule,
  updateVendorOwnProfile,
} from '../../services/procurementService';
import {
  AmendmentType,
  AppRoute,
  DeliverySchedule,
  PurchaseOrder,
  RemarkMessage,
  UserProfile,
} from '../../types/procurement';
import { formatCurrency, formatNumber, formatTimestamp } from '../../utils/validation';
import { EmptyState, ErrorBanner, KpiTile, Modal, SectionHeader, StatusTag, TableSkeleton } from '../common/UiPrimitives';

export function VendorDashboard({
  user,
  data,
  onNavigate,
  onSelectPo,
}: {
  user: UserProfile;
  data: ProcurementDataState;
  onNavigate: (route: AppRoute, contextPoId?: string) => void;
  onSelectPo: (po: PurchaseOrder) => void;
}) {
  const metrics = useMemo(() => {
    const pos = data.purchaseOrders;
    const totalAssigned = pos.length;
    const newPos = pos.filter((p) => p.poStatus === 'Issued').length;
    const pendingConfirmationList = pos.filter(
      (p) => p.poStatus === 'Issued' && p.vendorConfirmationStatus === 'Pending confirmation'
    );
    const acceptedPos = pos.filter((p) => p.vendorConfirmationStatus === 'Accepted').length;
    const today = new Date().toISOString().slice(0, 10);
    const upcomingDeliveries = pos
      .filter((p) => p.poStatus !== 'Completed' && p.poStatus !== 'Cancelled' && p.expectedDeliveryDate >= today)
      .sort((a, b) => a.expectedDeliveryDate.localeCompare(b.expectedDeliveryDate));
    const overduePos = pos.filter(
      (p) =>
        p.poStatus !== 'Completed' &&
        p.poStatus !== 'Cancelled' &&
        p.deliveryStatus !== 'Fully received' &&
        Boolean(p.expectedDeliveryDate) &&
        p.expectedDeliveryDate < today
    );
    const pendingDispatchQty = pos
      .filter((p) => p.poStatus !== 'Cancelled' && p.poStatus !== 'Completed')
      .reduce((s, p) => s + Math.max(0, p.totalOrderedQty - p.totalDispatchedQty), 0);
    const inTransitDeliveries = data.dispatches.filter(
      (d) => d.dispatchStatus === 'Dispatched' || d.dispatchStatus === 'In Transit' || d.dispatchStatus === 'Arrived'
    ).length;
    const pendingInvoices = data.invoices.filter((i) => i.verificationStatus === 'Pending Verification').length;
    const completedPos = pos.filter((p) => p.poStatus === 'Completed').length;

    return {
      totalAssigned,
      newPos,
      pendingConfirmationList,
      pendingConfirmations: pendingConfirmationList.length,
      acceptedPos,
      upcomingDeliveries,
      overdueCount: overduePos.length,
      pendingDispatchQty,
      inTransitDeliveries,
      pendingInvoices,
      completedPos,
    };
  }, [data.purchaseOrders, data.dispatches, data.invoices]);

  if (data.loading) {
    return (
      <div className="space-y-4">
        <SectionHeader title="Vendor Dashboard" />
        <TableSkeleton rows={5} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Vendor Operations Dashboard"
        subtitle="Assigned purchase orders, confirmation queue, upcoming commitments, and dispatch progress"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {metrics.pendingConfirmations > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('v_po_confirmation')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-300 rounded-md hover:bg-amber-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Review Confirmations ({metrics.pendingConfirmations})
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('v_invoices')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Receipt className="w-3.5 h-3.5" />
              Upload Invoice
            </button>
            <button
              type="button"
              onClick={() => onNavigate('v_dispatch_management')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Truck className="w-3.5 h-3.5" />
              Create Dispatch
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <KpiTile label="Total Assigned POs" value={metrics.totalAssigned} onClick={() => onNavigate('v_purchase_orders')} />
        <KpiTile label="New Issued POs" value={metrics.newPos} tone="info" onClick={() => onNavigate('v_purchase_orders')} />
        <KpiTile
          label="Pending Confirmations"
          value={metrics.pendingConfirmations}
          tone={metrics.pendingConfirmations > 0 ? 'warning' : 'neutral'}
          onClick={() => onNavigate('v_po_confirmation')}
        />
        <KpiTile label="Accepted POs" value={metrics.acceptedPos} tone="success" onClick={() => onNavigate('v_purchase_orders')} />
        <KpiTile label="Upcoming Deliveries" value={metrics.upcomingDeliveries.length} onClick={() => onNavigate('v_delivery_schedule')} />
        <KpiTile
          label="Overdue POs"
          value={metrics.overdueCount}
          tone={metrics.overdueCount > 0 ? 'danger' : 'neutral'}
          onClick={() => onNavigate('v_purchase_orders')}
        />
        <KpiTile label="Pending Dispatch Qty" value={formatNumber(metrics.pendingDispatchQty)} onClick={() => onNavigate('v_dispatch_management')} />
        <KpiTile label="Active Dispatches" value={metrics.inTransitDeliveries} tone="info" onClick={() => onNavigate('v_delivery_updates')} />
        <KpiTile label="Pending Invoices" value={metrics.pendingInvoices} tone="warning" onClick={() => onNavigate('v_invoices')} />
        <KpiTile label="Completed POs" value={metrics.completedPos} tone="success" onClick={() => onNavigate('v_order_history')} />
      </div>

      {metrics.pendingConfirmationList.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-4">
          <div className="flex items-center justify-between gap-3 mb-2.5">
            <h2 className="text-xs font-semibold text-amber-900 uppercase tracking-wider">
              Awaiting Your Order Confirmation ({metrics.pendingConfirmationList.length})
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('v_po_confirmation')}
              className="text-xs font-medium text-amber-900 hover:underline cursor-pointer whitespace-nowrap"
            >
              Open Confirmation Queue →
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {metrics.pendingConfirmationList.slice(0, 3).map((po) => (
              <button
                key={po.id}
                type="button"
                onClick={() => onSelectPo(po)}
                className="bg-white border border-amber-200 rounded-md px-3.5 py-2.5 text-left hover:border-amber-400 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-blue-700 font-mono-tabular">{po.poNumber}</span>
                  <span className="text-[11px] font-mono-tabular text-slate-600">{po.expectedDeliveryDate}</span>
                </div>
                <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                  {po.plantCode} · {formatNumber(po.totalOrderedQty)} units · {formatCurrency(po.totalAmount, po.currency)}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Upcoming Delivery Commitments</h2>
            <button
              type="button"
              onClick={() => onNavigate('v_delivery_schedule')}
              className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
            >
              Manage Schedules
            </button>
          </div>
          {metrics.upcomingDeliveries.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">No upcoming open purchase order commitments.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {metrics.upcomingDeliveries.slice(0, 6).map((po) => (
                <button
                  key={po.id}
                  type="button"
                  onClick={() => onSelectPo(po)}
                  className="w-full text-left px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900 font-mono-tabular">
                      {po.poNumber} · {po.plantCode} ({po.plantName})
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Due {po.expectedDeliveryDate} · Dispatched {formatNumber(po.totalDispatchedQty)} / {formatNumber(po.totalOrderedQty)}
                    </div>
                  </div>
                  <StatusTag status={po.deliveryStatus} />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Recent Buyer Updates</h2>
            <button
              type="button"
              onClick={() => onNavigate('v_remarks')}
              className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
            >
              Remarks
            </button>
          </div>
          {data.notifications.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">No recent alerts from buyer.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.notifications.slice(0, 6).map((n) => (
                <div key={n.id} className={`px-5 py-2.5 text-xs ${n.isRead ? '' : 'bg-blue-50/40'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-medium text-slate-900">{n.title}</div>
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => markNotificationRead(user, n.id)}
                        className="text-[11px] text-blue-700 hover:underline shrink-0 cursor-pointer"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                  <div className="text-slate-600 mt-0.5">{n.message}</div>
                  <div className="text-[11px] text-slate-400 font-mono-tabular mt-0.5">
                    {formatTimestamp(n.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function VendorPoConfirmationView({
  user,
  data,
  onSelectPo,
  onNavigate,
}: {
  user: UserProfile;
  data: ProcurementDataState;
  onSelectPo?: (po: PurchaseOrder) => void;
  onNavigate?: (route: AppRoute, contextPoId?: string) => void;
}) {
  const [selectedPo, setSelectedPo] = useState<PurchaseOrder | null>(null);
  const [action, setAction] = useState<'Accepted' | 'Rejected' | 'Amendment requested'>('Accepted');
  const [confirmedDate, setConfirmedDate] = useState('');
  const [syncSchedule, setSyncSchedule] = useState(true);
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const actionablePos = useMemo(
    () =>
      data.purchaseOrders.filter(
        (p) => p.poStatus !== 'Draft' && p.poStatus !== 'Cancelled' && p.poStatus !== 'Completed'
      ),
    [data.purchaseOrders]
  );

  const openDecisionModal = (po: PurchaseOrder, nextAction: 'Accepted' | 'Rejected' | 'Amendment requested') => {
    setSelectedPo(po);
    setAction(nextAction);
    setConfirmedDate(po.expectedDeliveryDate);
    setSyncSchedule(nextAction === 'Accepted');
    setRemarks('');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPo) return;
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await submitVendorPoConfirmation(
        user,
        selectedPo,
        action,
        remarks,
        confirmedDate || selectedPo.expectedDeliveryDate,
        { syncDeliverySchedule: action === 'Accepted' && syncSchedule }
      );
      setSuccessMsg(
        `PO ${selectedPo.poNumber} marked as "${action}"${
          confirmedDate ? ` (Delivery Date: ${confirmedDate})` : ''
        }. Synced with Buyer Dashboard.`
      );
      setSelectedPo(null);
      setRemarks('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit confirmation.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="PO Confirmation & Delivery Date Acknowledgement"
        subtitle="Accept, reject, or request amendments on purchase orders issued to your vendor company"
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-4 py-3 flex items-center gap-2 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {actionablePos.length === 0 ? (
        <EmptyState
          title="No Purchase Orders Awaiting Action"
          description="Issued purchase orders assigned to your vendor company will appear here for confirmation."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">PO #</th>
                <th className="px-3 py-2.5 text-left font-medium">Buyer / Plant</th>
                <th className="px-3 py-2.5 text-left font-medium">Expected Delivery</th>
                <th className="px-3 py-2.5 text-right font-medium">Total Qty / Value</th>
                <th className="px-3 py-2.5 text-left font-medium">PO Status</th>
                <th className="px-3 py-2.5 text-left font-medium">Confirmation Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Decision Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {actionablePos.map((po) => (
                <tr key={po.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono-tabular font-semibold">
                    {onSelectPo ? (
                      <button
                        type="button"
                        onClick={() => onSelectPo(po)}
                        className="text-blue-700 hover:underline cursor-pointer"
                      >
                        {po.poNumber}
                      </button>
                    ) : (
                      <span className="text-slate-900">{po.poNumber}</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-medium text-slate-900">{po.buyerCompanyName}</div>
                    <div className="text-[11px] text-slate-500">
                      {po.plantCode} · {po.deliveryPlant || po.plantName}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 font-mono-tabular">
                    <div>{po.expectedDeliveryDate}</div>
                    <div className="text-[11px] text-slate-500">
                      {po.month} · W{po.weekNumber}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono-tabular">
                    {formatNumber(po.totalOrderedQty)} · {formatCurrency(po.totalAmount, po.currency)}
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusTag status={po.poStatus} />
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusTag status={po.vendorConfirmationStatus} />
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => openDecisionModal(po, 'Accepted')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Accept / Date
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate ? onNavigate('v_amendments', po.id) : openDecisionModal(po, 'Amendment requested')
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-300 rounded hover:bg-amber-100 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" />
                        Amend
                      </button>
                      <button
                        type="button"
                        onClick={() => openDecisionModal(po, 'Rejected')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data.poConfirmations.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
              Confirmation & Delivery Date Log ({data.poConfirmations.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">PO #</th>
                  <th className="px-3 py-2 text-left font-medium">Decision</th>
                  <th className="px-3 py-2 text-left font-medium">Confirmed Delivery Date</th>
                  <th className="px-3 py-2 text-left font-medium">Submitted By</th>
                  <th className="px-3 py-2 text-left font-medium">Timestamp</th>
                  <th className="px-4 py-2 text-left font-medium">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.poConfirmations.slice(0, 20).map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2 font-mono-tabular font-semibold text-slate-900">{c.poNumber}</td>
                    <td className="px-3 py-2">
                      <StatusTag status={c.action} />
                    </td>
                    <td className="px-3 py-2 font-mono-tabular">{c.confirmedDeliveryDate || '—'}</td>
                    <td className="px-3 py-2 text-slate-700">{c.actorName || c.actorUid}</td>
                    <td className="px-3 py-2 font-mono-tabular text-slate-500">{formatTimestamp(c.createdAt)}</td>
                    <td className="px-4 py-2 text-slate-600">{c.remarks || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(selectedPo)}
        onClose={() => setSelectedPo(null)}
        title={selectedPo ? `PO Confirmation — ${selectedPo.poNumber}` : ''}
        subtitle={
          selectedPo
            ? `${selectedPo.buyerCompanyName} · Ordered ${formatNumber(selectedPo.totalOrderedQty)} units · Expected ${selectedPo.expectedDeliveryDate}`
            : undefined
        }
      >
        {selectedPo && (
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Confirmation Decision</label>
                <select
                  value={action}
                  onChange={(e) => {
                    const next = e.target.value as 'Accepted' | 'Rejected' | 'Amendment requested';
                    setAction(next);
                    setSyncSchedule(next === 'Accepted');
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  <option value="Accepted">Accept Purchase Order</option>
                  <option value="Amendment requested">Request Amendment</option>
                  <option value="Rejected">Reject Purchase Order</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Confirmed Delivery Date</label>
                <input
                  type="date"
                  value={confirmedDate}
                  onChange={(e) => setConfirmedDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
                  required={action === 'Accepted'}
                />
              </div>
            </div>
            {action === 'Accepted' && (
              <label className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-md px-3 py-2.5 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncSchedule}
                  onChange={(e) => setSyncSchedule(e.target.checked)}
                />
                <span>
                  Also publish a Confirmed Delivery Schedule milestone ({formatNumber(Math.max(1, selectedPo.totalOrderedQty - selectedPo.totalDispatchedQty))} units on {confirmedDate || selectedPo.expectedDeliveryDate}) to the Buyer Dashboard calendar.
                </span>
              </label>
            )}
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Vendor Confirmation Remarks {action !== 'Accepted' ? '*' : ''}
              </label>
              <textarea
                rows={3}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Include capacity confirmation, dispatch readiness, or rejection/amendment reason..."
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
                required={action !== 'Accepted'}
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSelectedPo(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className={`px-4 py-2 text-xs font-medium text-white rounded-md cursor-pointer ${
                  action === 'Rejected'
                    ? 'bg-red-700 hover:bg-red-800'
                    : action === 'Amendment requested'
                    ? 'bg-amber-700 hover:bg-amber-800'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                {saving
                  ? 'Submitting...'
                  : action === 'Accepted'
                  ? 'Accept & Confirm Date'
                  : action === 'Rejected'
                  ? 'Confirm Rejection'
                  : 'Flag Amendment Needed'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export function VendorDeliveryScheduleView({
  user,
  data,
  initialPoId,
}: {
  user: UserProfile;
  data: ProcurementDataState;
  initialPoId?: string | null;
}) {
  const openPos = useMemo(
    () =>
      data.purchaseOrders.filter(
        (p) => p.poStatus !== 'Draft' && p.poStatus !== 'Completed' && p.poStatus !== 'Cancelled'
      ),
    [data.purchaseOrders]
  );

  const [poId, setPoId] = useState(initialPoId || openPos[0]?.id || '');
  const [poItemId, setPoItemId] = useState('');
  const [promisedDate, setPromisedDate] = useState(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [plannedQty, setPlannedQty] = useState(0);
  const [status, setStatus] = useState<DeliverySchedule['status']>('Confirmed');
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyScheduleId, setBusyScheduleId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialPoId && openPos.some((p) => p.id === initialPoId)) {
      setPoId(initialPoId);
      return;
    }
    if ((!poId || !openPos.some((p) => p.id === poId)) && openPos.length > 0) {
      setPoId(openPos[0].id);
    }
  }, [initialPoId, openPos, poId]);

  const selectedPo = useMemo(() => openPos.find((p) => p.id === poId) || null, [openPos, poId]);

  const poLineItems = useMemo(
    () =>
      poId
        ? data.poItems.filter((it) => it.poId === poId).sort((a, b) => a.lineNumber - b.lineNumber)
        : [],
    [data.poItems, poId]
  );

  useEffect(() => {
    if (!selectedPo) return;
    setPromisedDate(selectedPo.expectedDeliveryDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
    const item = poLineItems.find((it) => it.id === poItemId);
    const defaultQty = item
      ? Math.max(1, item.pendingDispatchQty || item.orderedQty)
      : Math.max(1, selectedPo.totalOrderedQty - selectedPo.totalDispatchedQty || selectedPo.totalOrderedQty);
    setPlannedQty(defaultQty);
  }, [selectedPo?.id, poItemId, poLineItems]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPo || plannedQty <= 0) {
      setError('Select an open PO and enter planned quantity > 0.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await saveDeliverySchedule(user, selectedPo, {
        poItemId: poItemId || undefined,
        promisedDate,
        plannedQty,
        status,
        remarks,
      });
      setSuccessMsg(`Delivery commitment (${plannedQty} units on ${promisedDate}) saved for ${selectedPo.poNumber}.`);
      setRemarks('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save delivery schedule.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusUpdate = async (schedule: DeliverySchedule, nextStatus: DeliverySchedule['status']) => {
    setBusyScheduleId(schedule.id);
    setError(null);
    setSuccessMsg(null);
    try {
      await updateDeliverySchedule(user, schedule, { status: nextStatus });
      setSuccessMsg(`Schedule for ${schedule.poNumber} updated to ${nextStatus}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update schedule status.');
    } finally {
      setBusyScheduleId(null);
    }
  };

  const itemById = useMemo(() => new Map(data.poItems.map((it) => [it.id, it])), [data.poItems]);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Delivery Schedule & Date Confirmation"
        subtitle="Commit promised delivery dates and batch quantities synced with the Buyer Delivery Calendar"
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-4 py-3 flex items-center gap-2 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {selectedPo && (
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <span className="font-mono-tabular font-semibold text-slate-900">{selectedPo.poNumber}</span>
            <span className="text-slate-400 mx-2">·</span>
            <span className="text-slate-700">
              Buyer Due Date: <strong className="font-mono-tabular">{selectedPo.expectedDeliveryDate}</strong>
            </span>
            <span className="text-slate-400 mx-2">·</span>
            <span className="text-slate-700">
              Pending Dispatch: <strong className="font-mono-tabular">{formatNumber(Math.max(0, selectedPo.totalOrderedQty - selectedPo.totalDispatchedQty))}</strong>
            </span>
          </div>
          <StatusTag status={selectedPo.vendorConfirmationStatus} />
        </div>
      )}

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs items-end">
        <div>
          <label className="block font-medium text-slate-700 mb-1">Purchase Order *</label>
          <select
            value={poId}
            onChange={(e) => {
              setPoId(e.target.value);
              setPoItemId('');
            }}
            className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
            required
          >
            <option value="">Select PO...</option>
            {openPos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.poNumber} (Due {p.expectedDeliveryDate})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Line Item (Optional)</label>
          <select
            value={poItemId}
            onChange={(e) => setPoItemId(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
          >
            <option value="">PO-level Commitment</option>
            {poLineItems.map((it) => (
              <option key={it.id} value={it.id}>
                #{it.lineNumber} {it.materialCode} (Pend {it.pendingDispatchQty})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Promised Date *</label>
          <input
            type="date"
            value={promisedDate}
            onChange={(e) => setPromisedDate(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
            required
          />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Planned Qty *</label>
          <input
            type="number"
            min={1}
            step="any"
            value={plannedQty || ''}
            onChange={(e) => setPlannedQty(Number(e.target.value))}
            className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
            required
          />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Commitment Status</label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as DeliverySchedule['status'])}
            className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
          >
            <option value="Confirmed">Confirmed</option>
            <option value="Proposed">Proposed</option>
            <option value="Revised">Revised</option>
          </select>
        </div>
        <button
          type="submit"
          disabled={saving || openPos.length === 0}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
        >
          <CalendarClock className="w-3.5 h-3.5" />
          {saving ? 'Saving...' : 'Commit Schedule'}
        </button>
        <div className="sm:col-span-2 lg:col-span-6">
          <input
            type="text"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Optional production readiness, batch split, or carrier slot remarks..."
            className="w-full px-3 py-2 border border-slate-300 rounded-md"
          />
        </div>
      </form>

      {data.deliverySchedules.length === 0 ? (
        <EmptyState
          title="No Delivery Commitments Logged"
          description="Submit delivery schedule milestones above to confirm dates with buyer plants."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">PO Number / Item</th>
                <th className="px-3 py-2.5 text-left font-medium">Promised Date</th>
                <th className="px-3 py-2.5 text-right font-medium">Planned Qty</th>
                <th className="px-3 py-2.5 text-left font-medium">Status</th>
                <th className="px-3 py-2.5 text-left font-medium">Remarks</th>
                <th className="px-4 py-2.5 text-right font-medium">Update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.deliverySchedules.map((s) => {
                const item = s.poItemId ? itemById.get(s.poItemId) : undefined;
                return (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <div className="font-mono-tabular font-semibold text-slate-900">{s.poNumber}</div>
                      {item && (
                        <div className="text-[11px] text-slate-500">
                          #{item.lineNumber} {item.materialCode} · {item.shortText}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono-tabular">{s.promisedDate}</td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular font-medium">{formatNumber(s.plannedQty)}</td>
                    <td className="px-3 py-2.5">
                      <StatusTag status={s.status} />
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{s.remarks || '—'}</td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      {s.status !== 'Confirmed' && s.status !== 'Completed' && (
                        <button
                          type="button"
                          disabled={busyScheduleId === s.id}
                          onClick={() => handleStatusUpdate(s, 'Confirmed')}
                          className="text-emerald-700 hover:underline font-medium mr-3 cursor-pointer"
                        >
                          Confirm Date
                        </button>
                      )}
                      {s.status !== 'Completed' && (
                        <button
                          type="button"
                          disabled={busyScheduleId === s.id}
                          onClick={() => handleStatusUpdate(s, 'Completed')}
                          className="text-blue-700 hover:underline font-medium cursor-pointer"
                        >
                          Mark Done
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function VendorAmendmentsView({
  user,
  data,
  initialPoId,
}: {
  user: UserProfile;
  data: ProcurementDataState;
  initialPoId?: string | null;
}) {
  const openPos = useMemo(
    () =>
      data.purchaseOrders.filter(
        (p) => p.poStatus !== 'Draft' && p.poStatus !== 'Completed' && p.poStatus !== 'Cancelled'
      ),
    [data.purchaseOrders]
  );

  const [poId, setPoId] = useState(initialPoId || openPos[0]?.id || '');
  const [poItemId, setPoItemId] = useState('');
  const [requestType, setRequestType] = useState<AmendmentType>('Delivery Date');
  const [currentValue, setCurrentValue] = useState('');
  const [requestedValue, setRequestedValue] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialPoId && openPos.some((p) => p.id === initialPoId)) {
      setPoId(initialPoId);
      return;
    }
    if ((!poId || !openPos.some((p) => p.id === poId)) && openPos.length > 0) {
      setPoId(openPos[0].id);
    }
  }, [initialPoId, openPos, poId]);

  const selectedPo = useMemo(() => openPos.find((p) => p.id === poId) || null, [openPos, poId]);
  const poLineItems = useMemo(
    () =>
      poId
        ? data.poItems.filter((it) => it.poId === poId).sort((a, b) => a.lineNumber - b.lineNumber)
        : [],
    [data.poItems, poId]
  );
  const selectedItem = useMemo(
    () => poLineItems.find((it) => it.id === poItemId) || null,
    [poLineItems, poItemId]
  );

  useEffect(() => {
    if (!selectedPo) {
      setCurrentValue('');
      return;
    }
    if (requestType === 'Delivery Date') {
      setCurrentValue(selectedItem?.expectedDeliveryDate || selectedPo.expectedDeliveryDate || '');
    } else if (requestType === 'Quantity') {
      setCurrentValue(
        selectedItem
          ? `${selectedItem.orderedQty} ${selectedItem.uom}`
          : `${selectedPo.totalOrderedQty} total units`
      );
    } else if (requestType === 'Price') {
      setCurrentValue(
        selectedItem
          ? `${selectedItem.unitPrice} ${selectedPo.currency}`
          : `${selectedPo.totalAmount} ${selectedPo.currency}`
      );
    } else if (requestType === 'Specification') {
      setCurrentValue(
        selectedItem
          ? [selectedItem.shortText, selectedItem.sp, selectedItem.size, selectedItem.pattern].filter(Boolean).join(' · ')
          : selectedPo.materialGroup || 'PO Specification'
      );
    } else if (requestType === 'Cancellation') {
      setCurrentValue(`${selectedPo.poStatus} (${formatNumber(selectedPo.totalOrderedQty)} units)`);
      if (!requestedValue) setRequestedValue('Cancel PO');
    }
  }, [selectedPo, selectedItem, requestType]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPo) {
      setError('Select an open PO.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await createAmendmentRequest(user, selectedPo, {
        poItemId: poItemId || undefined,
        requestType,
        currentValue: currentValue || selectedPo.expectedDeliveryDate,
        requestedValue,
        reason,
      });
      setSuccessMsg(`Amendment request (${requestType}) submitted for PO ${selectedPo.poNumber}.`);
      setRequestedValue('');
      setReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit amendment request.');
    } finally {
      setSaving(false);
    }
  };

  const itemById = useMemo(() => new Map(data.poItems.map((it) => [it.id, it])), [data.poItems]);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Amendment Requests"
        subtitle="Request buyer-approved changes to delivery dates, quantities, specifications, prices, or cancellation"
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-4 py-3 flex items-center gap-2 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
        <div>
          <label className="block font-medium text-slate-700 mb-1">Purchase Order *</label>
          <select
            value={poId}
            onChange={(e) => {
              setPoId(e.target.value);
              setPoItemId('');
            }}
            className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
            required
          >
            <option value="">Select PO...</option>
            {openPos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.poNumber}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Line Item (Optional)</label>
          <select
            value={poItemId}
            onChange={(e) => setPoItemId(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
          >
            <option value="">Entire PO Header</option>
            {poLineItems.map((it) => (
              <option key={it.id} value={it.id}>
                #{it.lineNumber} {it.materialCode}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Amendment Type *</label>
          <select
            value={requestType}
            onChange={(e) => {
              const next = e.target.value as AmendmentType;
              setRequestType(next);
              setRequestedValue(next === 'Cancellation' ? 'Cancel PO' : '');
            }}
            className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
          >
            <option value="Delivery Date">Delivery Date</option>
            <option value="Quantity">Quantity</option>
            <option value="Price">Price</option>
            <option value="Specification">Specification</option>
            <option value="Cancellation">Cancellation</option>
          </select>
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Current Value</label>
          <input
            type="text"
            value={currentValue}
            onChange={(e) => setCurrentValue(e.target.value)}
            placeholder="Current PO value"
            className="w-full px-3 py-2 border border-slate-300 rounded-md bg-slate-50"
          />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Requested Value *</label>
          <input
            type={requestType === 'Delivery Date' ? 'date' : 'text'}
            value={requestedValue}
            onChange={(e) => setRequestedValue(e.target.value)}
            placeholder={
              requestType === 'Delivery Date'
                ? 'YYYY-MM-DD'
                : requestType === 'Quantity'
                ? 'e.g. 250 PCS'
                : 'Proposed new value'
            }
            className="w-full px-3 py-2 border border-slate-300 rounded-md"
            required
          />
        </div>
        <div className="sm:col-span-2 lg:col-span-4">
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Detailed justification for amendment request..."
            className="w-full px-3 py-2 border border-slate-300 rounded-md"
            required
          />
        </div>
        <button
          type="submit"
          disabled={saving || openPos.length === 0}
          className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
        >
          {saving ? 'Submitting...' : 'Submit Request'}
        </button>
      </form>

      {data.amendmentRequests.length === 0 ? (
        <EmptyState
          title="No Amendment Requests"
          description="Submitted amendment requests and buyer approval statuses appear here."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">PO # / Scope</th>
                <th className="px-3 py-2.5 text-left font-medium">Type</th>
                <th className="px-3 py-2.5 text-left font-medium">Change Requested</th>
                <th className="px-3 py-2.5 text-left font-medium">Reason</th>
                <th className="px-3 py-2.5 text-left font-medium">Status</th>
                <th className="px-4 py-2.5 text-left font-medium">Buyer Decision Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.amendmentRequests.map((a) => {
                const line = a.poItemId ? itemById.get(a.poItemId) : undefined;
                return (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <div className="font-mono-tabular font-semibold text-slate-900">{a.poNumber}</div>
                      {line && (
                        <div className="text-[11px] text-slate-500">
                          #{line.lineNumber} {line.materialCode}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-medium">{a.requestType}</td>
                    <td className="px-3 py-2.5">
                      {a.currentValue ? `${a.currentValue} → ` : ''}
                      <span className="font-semibold text-slate-900">{a.requestedValue}</span>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{a.reason}</td>
                    <td className="px-3 py-2.5">
                      <StatusTag status={a.status} />
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{a.buyerDecisionRemarks || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function VendorRemarksView({
  user,
  data,
  initialPoId,
}: {
  user: UserProfile;
  data: ProcurementDataState;
  initialPoId?: string | null;
}) {
  const [poId, setPoId] = useState(initialPoId || data.purchaseOrders[0]?.id || '');
  const [filterPoId, setFilterPoId] = useState('ALL');
  const [category, setCategory] = useState<RemarkMessage['category']>('General');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialPoId && data.purchaseOrders.some((p) => p.id === initialPoId)) {
      setPoId(initialPoId);
      setFilterPoId(initialPoId);
      return;
    }
    if ((!poId || !data.purchaseOrders.some((p) => p.id === poId)) && data.purchaseOrders.length > 0) {
      setPoId(data.purchaseOrders[0].id);
    }
  }, [initialPoId, data.purchaseOrders, poId]);

  const filteredRemarks = useMemo(() => {
    return data.remarks.filter((r) => filterPoId === 'ALL' || r.poId === filterPoId);
  }, [data.remarks, filterPoId]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const po = data.purchaseOrders.find((p) => p.id === poId);
    if (!po) {
      setError('Select a purchase order.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await createPoRemark(user, po, { subject, message, category });
      setSuccessMsg(`Message posted to Buyer team on PO ${po.poNumber}.`);
      setSubject('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post remark.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Remarks and Communication"
        subtitle="Direct buyer-vendor order communication log synced with PO detail threads and alerts"
        actions={
          <select
            value={filterPoId}
            onChange={(e) => setFilterPoId(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
          >
            <option value="ALL">All Purchase Orders</option>
            {data.purchaseOrders.map((p) => (
              <option key={p.id} value={p.id}>
                Filter: {p.poNumber}
              </option>
            ))}
          </select>
        }
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-4 py-3 flex items-center gap-2 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <form onSubmit={handleSend} className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
        <select
          value={poId}
          onChange={(e) => setPoId(e.target.value)}
          className="sm:col-span-3 px-3 py-2 border border-slate-300 rounded-md bg-white"
          required
        >
          <option value="">Select PO...</option>
          {data.purchaseOrders.map((p) => (
            <option key={p.id} value={p.id}>
              {p.poNumber}
            </option>
          ))}
        </select>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as RemarkMessage['category'])}
          className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-md bg-white"
        >
          <option value="General">General</option>
          <option value="Delivery">Delivery</option>
          <option value="Quality">Quality</option>
          <option value="Invoice">Invoice</option>
          <option value="Amendment">Amendment</option>
        </select>
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Subject"
          className="sm:col-span-3 px-3 py-2 border border-slate-300 rounded-md"
          required
        />
        <input
          type="text"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Message to buyer..."
          className="sm:col-span-3 px-3 py-2 border border-slate-300 rounded-md"
          required
        />
        <button
          type="submit"
          disabled={saving || data.purchaseOrders.length === 0}
          className="sm:col-span-1 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
          aria-label="Send remark"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>

      {filteredRemarks.length === 0 ? (
        <EmptyState title="No Communication Logs" description="Messages exchanged with the buyer team appear here." />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          {filteredRemarks.map((r) => (
            <div key={r.id} className="p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500">
                <div className="flex flex-wrap items-center gap-2">
                  <MessageSquare className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                  <span className="font-mono-tabular font-semibold text-slate-900">{r.poNumber}</span>
                  <span>·</span>
                  <span className="font-medium text-slate-800">
                    {r.senderName} ({r.senderRole === 'vendor' ? 'Vendor' : 'Buyer'})
                  </span>
                  <span>·</span>
                  <span className="font-medium text-slate-700">
                    {r.category}: {r.subject}
                  </span>
                </div>
                <span className="font-mono-tabular text-[11px]">{formatTimestamp(r.createdAt)}</span>
              </div>
              <p className="mt-1.5 text-slate-700 pl-5">{r.message}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function VendorHistoryReportsAndProfileView({
  view,
  user,
  data,
  onSelectPo,
}: {
  view: 'v_order_history' | 'v_reports' | 'v_profile';
  user: UserProfile;
  data: ProcurementDataState;
  onSelectPo: (po: PurchaseOrder) => void;
}) {
  const vendor = data.vendors.find((v) => v.id === user.vendorId);
  const [profileForm, setProfileForm] = useState({
    supplyingPlant: vendor?.supplyingPlant || '',
    contactPerson: vendor?.contactPerson || '',
    phone: vendor?.phone || '',
    address: vendor?.address || '',
    city: vendor?.city || '',
    country: vendor?.country || '',
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!vendor) return;
    setProfileForm({
      supplyingPlant: vendor.supplyingPlant || '',
      contactPerson: vendor.contactPerson || '',
      phone: vendor.phone || '',
      address: vendor.address || '',
      city: vendor.city || '',
      country: vendor.country || '',
    });
  }, [
    vendor?.id,
    vendor?.supplyingPlant,
    vendor?.contactPerson,
    vendor?.phone,
    vendor?.address,
    vendor?.city,
    vendor?.country,
  ]);

  const visiblePoIds = useMemo(() => new Set(data.purchaseOrders.map((p) => p.id)), [data.purchaseOrders]);
  const visibleItems = useMemo(
    () => data.poItems.filter((it) => visiblePoIds.has(it.poId)),
    [data.poItems, visiblePoIds]
  );

  if (view === 'v_order_history') {
    const closed = data.purchaseOrders.filter((p) => p.poStatus === 'Completed' || p.poStatus === 'Cancelled');
    return (
      <div className="space-y-4">
        <SectionHeader
          title="Order History"
          subtitle="Completed and cancelled historical purchase orders"
        />
        {closed.length === 0 ? (
          <EmptyState
            title="No Historical Closed Orders"
            description="Orders move to history once fully received and verified complete by the buyer."
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">PO #</th>
                  <th className="px-3 py-2.5 text-left font-medium">Plant</th>
                  <th className="px-3 py-2.5 text-left font-medium">Dates</th>
                  <th className="px-3 py-2.5 text-right font-medium">Delivered / Ordered</th>
                  <th className="px-3 py-2.5 text-right font-medium">Amount</th>
                  <th className="px-4 py-2.5 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {closed.map((po) => (
                  <tr
                    key={po.id}
                    onClick={() => onSelectPo(po)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="px-4 py-2.5 font-mono-tabular font-semibold text-blue-700">{po.poNumber}</td>
                    <td className="px-3 py-2.5">{po.plantCode} · {po.plantName}</td>
                    <td className="px-3 py-2.5 font-mono-tabular">{po.poCreationDate} → {po.expectedDeliveryDate}</td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular">
                      {formatNumber(po.totalReceivedQty)} / {formatNumber(po.totalOrderedQty)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold">
                      {formatCurrency(po.totalAmount, po.currency)}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusTag status={po.poStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (view === 'v_reports') {
    return (
      <div className="space-y-5">
        <SectionHeader
          title="Vendor Reports"
          subtitle="Export your assigned purchase orders, dispatch records, and delivery progress"
        />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
            <div>
              <div className="text-xs font-medium text-blue-700">Excel (.xlsx)</div>
              <h2 className="mt-1 text-sm font-semibold text-slate-900">Assigned Purchase Orders</h2>
              <p className="mt-1 text-xs text-slate-600">All assigned PO headers and line items (SP, Size, Pattern, balances).</p>
            </div>
            <button
              type="button"
              onClick={() => exportPurchaseOrdersExcel(data.purchaseOrders, visibleItems)}
              className="mt-4 inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export PO Excel
            </button>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
            <div>
              <div className="text-xs font-medium text-blue-700">Excel (.xlsx)</div>
              <h2 className="mt-1 text-sm font-semibold text-slate-900">Dispatch & Delivery Balances</h2>
              <p className="mt-1 text-xs text-slate-600">Item-level pending dispatch and receipt quantities alongside dispatch tracking logs.</p>
            </div>
            <button
              type="button"
              onClick={() => exportDeliveryReportExcel(visibleItems, data.dispatches)}
              className="mt-4 inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Delivery Excel
            </button>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
            <div>
              <div className="text-xs font-medium text-blue-700">PDF (.pdf)</div>
              <h2 className="mt-1 text-sm font-semibold text-slate-900">Printable Delivery Statement</h2>
              <p className="mt-1 text-xs text-slate-600">Landscape PDF delivery summary for internal dispatch and accounting reconciliation.</p>
            </div>
            <button
              type="button"
              onClick={() => downloadDeliveryReportPdf('Vendor Delivery Summary', data.purchaseOrders, visibleItems)}
              className="mt-4 inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              Download PDF
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendor) return;
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await updateVendorOwnProfile(user, vendor.id, profileForm);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update vendor profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="My Company Profile"
        subtitle="Manage permitted vendor facility and contact information"
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {saved && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-4 py-3 flex items-center gap-2 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Company profile updated.</span>
        </div>
      )}

      {!vendor ? (
        <EmptyState title="Vendor Record Not Linked" description="Ask your administrator to link your user account to a vendor profile." />
      ) : (
        <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-lg p-6 max-w-2xl space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded p-3">
            <div>
              <div className="text-slate-500">Vendor Code (Read-only)</div>
              <div className="font-mono-tabular font-semibold text-slate-900 mt-0.5">{vendor.vendorCode}</div>
            </div>
            <div>
              <div className="text-slate-500">Registered Name</div>
              <div className="font-semibold text-slate-900 mt-0.5">{vendor.name}</div>
            </div>
            <div>
              <div className="text-slate-500">Payment Terms / Tax ID</div>
              <div className="text-slate-800 mt-0.5">{vendor.paymentTerms || 'Net 30'} · {vendor.gstVatNumber || '—'}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Supplying Plant</label>
              <input
                type="text"
                value={profileForm.supplyingPlant}
                onChange={(e) => setProfileForm({ ...profileForm, supplyingPlant: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Contact Person</label>
              <input
                type="text"
                value={profileForm.contactPerson}
                onChange={(e) => setProfileForm({ ...profileForm, contactPerson: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={profileForm.phone}
                onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">City</label>
              <input
                type="text"
                value={profileForm.city}
                onChange={(e) => setProfileForm({ ...profileForm, city: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Country</label>
              <input
                type="text"
                value={profileForm.country}
                onChange={(e) => setProfileForm({ ...profileForm, country: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Address</label>
              <input
                type="text"
                value={profileForm.address}
                onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
