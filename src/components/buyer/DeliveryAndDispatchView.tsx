import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileDown,
  FileSpreadsheet,
  PackageCheck,
  Search,
} from 'lucide-react';
import { ProcurementDataState } from '../../hooks/useProcurementData';
import { downloadDeliveryReportPdf, exportDeliveryReportExcel } from '../../services/excelPdfService';
import {
  recordGoodsReceipt,
  reviewAmendmentRequest,
  verifyAndCompletePurchaseOrder,
} from '../../services/procurementService';
import { DeliveryStatus, DispatchRecord, PurchaseOrder, UserProfile } from '../../types/procurement';
import { formatNumber, isOverdueDate } from '../../utils/validation';
import { EmptyState, ErrorBanner, Modal, SectionHeader, StatusTag } from '../common/UiPrimitives';

export function DeliveryTrackingView({
  data,
  onSelectPo,
}: {
  data: ProcurementDataState;
  onSelectPo?: (po: PurchaseOrder) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const poMap = useMemo(
    () => new Map(data.purchaseOrders.map((p) => [p.id, p])),
    [data.purchaseOrders]
  );

  const dispatchCounts = useMemo(() => {
    const map = new Map<string, number>();
    data.dispatches.forEach((d) => {
      if (d.dispatchStatus !== 'Cancelled') {
        map.set(d.poItemId, (map.get(d.poItemId) || 0) + 1);
      }
    });
    return map;
  }, [data.dispatches]);

  const receiptCounts = useMemo(() => {
    const map = new Map<string, number>();
    data.goodsReceipts.forEach((g) => {
      map.set(g.poItemId, (map.get(g.poItemId) || 0) + 1);
    });
    return map;
  }, [data.goodsReceipts]);

  const getEffectiveStatus = (
    status: DeliveryStatus,
    expectedDate: string | undefined,
    dispatchedQty: number,
    receivedQty: number,
    orderedQty: number
  ): DeliveryStatus => {
    if (
      status !== 'Completed' &&
      status !== 'Cancelled' &&
      status !== 'Fully received' &&
      receivedQty < orderedQty &&
      dispatchedQty === 0 &&
      isOverdueDate(expectedDate, status)
    ) {
      return 'Overdue';
    }
    return status;
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.poItems.filter((it) => {
      const po = poMap.get(it.poId);
      const effectiveStatus = getEffectiveStatus(
        it.deliveryStatus,
        it.expectedDeliveryDate || po?.expectedDeliveryDate,
        it.dispatchedQty,
        it.receivedQty,
        it.orderedQty
      );
      if (statusFilter === 'Overdue') {
        if (effectiveStatus !== 'Overdue' && !isOverdueDate(it.expectedDeliveryDate || po?.expectedDeliveryDate, effectiveStatus)) {
          return false;
        }
      } else if (statusFilter !== 'ALL' && effectiveStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        it.poNumber.toLowerCase().includes(q) ||
        it.materialCode.toLowerCase().includes(q) ||
        it.shortText.toLowerCase().includes(q) ||
        (it.eanUpc || '').toLowerCase().includes(q) ||
        (it.sp || '').toLowerCase().includes(q) ||
        (po?.vendorName || '').toLowerCase().includes(q)
      );
    });
  }, [data.poItems, poMap, search, statusFilter]);

  const totals = useMemo(() => {
    return filteredItems.reduce(
      (acc, it) => ({
        ordered: acc.ordered + it.orderedQty,
        dispatched: acc.dispatched + it.dispatchedQty,
        received: acc.received + it.receivedQty,
        pendingDispatch: acc.pendingDispatch + it.pendingDispatchQty,
        pendingReceipt: acc.pendingReceipt + it.pendingReceiptQty,
      }),
      { ordered: 0, dispatched: 0, received: 0, pendingDispatch: 0, pendingReceipt: 0 }
    );
  }, [filteredItems]);

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Delivery Tracking"
        subtitle="Line-item quantity reconciliation: Ordered vs Dispatched vs Received with Pending Dispatch & Pending Receipt"
        actions={
          <>
            <button
              type="button"
              onClick={() => exportDeliveryReportExcel(filteredItems, data.dispatches)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={() => downloadDeliveryReportPdf('Item Delivery Tracking Report', data.purchaseOrders, filteredItems)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileDown className="w-3.5 h-3.5" />
              Export PDF
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-slate-500">Ordered Qty</div>
          <div className="mt-1 text-lg font-semibold font-mono-tabular text-slate-900">{formatNumber(totals.ordered)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-slate-500">Dispatched Qty</div>
          <div className="mt-1 text-lg font-semibold font-mono-tabular text-blue-700">{formatNumber(totals.dispatched)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-slate-500">Received Qty</div>
          <div className="mt-1 text-lg font-semibold font-mono-tabular text-emerald-700">{formatNumber(totals.received)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-slate-500">Pending Dispatch</div>
          <div className="mt-1 text-lg font-semibold font-mono-tabular text-amber-700">{formatNumber(totals.pendingDispatch)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-slate-500">Pending Receipt</div>
          <div className="mt-1 text-lg font-semibold font-mono-tabular text-slate-900">{formatNumber(totals.pendingReceipt)}</div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search PO #, vendor, material code, EAN/UPC, SP, short text..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
        >
          <option value="ALL">All Delivery Statuses</option>
          <option value="Not dispatched">Not dispatched</option>
          <option value="Partially dispatched">Partially dispatched</option>
          <option value="Fully dispatched">Fully dispatched</option>
          <option value="In transit">In transit</option>
          <option value="Partially received">Partially received</option>
          <option value="Fully received">Fully received</option>
          <option value="Completed">Completed</option>
          <option value="Overdue">Overdue</option>
        </select>
      </div>

      {filteredItems.length === 0 ? (
        <EmptyState
          title="No Line Items to Track"
          description="PO material line items will appear here with real-time dispatch and receipt balances."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">PO # / Line</th>
                <th className="px-3 py-2.5 text-left font-medium">Material / SP</th>
                <th className="px-3 py-2.5 text-left font-medium">Description</th>
                <th className="px-3 py-2.5 text-right font-medium">Ordered</th>
                <th className="px-3 py-2.5 text-right font-medium">Dispatched</th>
                <th className="px-3 py-2.5 text-right font-medium">Received</th>
                <th className="px-3 py-2.5 text-right font-medium">Pending Disp.</th>
                <th className="px-3 py-2.5 text-right font-medium">Pending Rcpt.</th>
                <th className="px-3 py-2.5 text-center font-medium">Ship / GRN</th>
                <th className="px-3 py-2.5 text-left font-medium">Expected Date</th>
                <th className="px-4 py-2.5 text-left font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredItems.map((it) => {
                const po = poMap.get(it.poId);
                const dispCount = dispatchCounts.get(it.id) || 0;
                const grnCount = receiptCounts.get(it.id) || 0;
                const dueDate = it.expectedDeliveryDate || po?.expectedDeliveryDate || '';
                const effectiveStatus = getEffectiveStatus(
                  it.deliveryStatus,
                  dueDate,
                  it.dispatchedQty,
                  it.receivedQty,
                  it.orderedQty
                );
                return (
                  <tr key={it.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      {po && onSelectPo ? (
                        <button
                          type="button"
                          onClick={() => onSelectPo(po)}
                          className="font-mono-tabular font-semibold text-blue-700 hover:underline cursor-pointer"
                        >
                          {it.poNumber}
                        </button>
                      ) : (
                        <div className="font-mono-tabular font-semibold text-slate-900">{it.poNumber}</div>
                      )}
                      <div className="text-[11px] text-slate-500">
                        Line #{it.lineNumber} {po?.vendorName ? `· ${po.vendorName}` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-mono-tabular font-medium text-slate-900">{it.materialCode}</div>
                      <div className="text-[11px] text-slate-500">{it.sp || '—'} · {it.uom}</div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-700 max-w-[200px] truncate" title={it.shortText}>
                      {it.shortText}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular font-medium">
                      {formatNumber(it.orderedQty)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular text-blue-700">
                      {formatNumber(it.dispatchedQty)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular text-emerald-700 font-medium">
                      {formatNumber(it.receivedQty)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular font-medium text-amber-700">
                      {formatNumber(it.pendingDispatchQty)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular font-medium text-slate-900">
                      {formatNumber(it.pendingReceiptQty)}
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono-tabular text-slate-600">
                      {dispCount} / {grnCount}
                    </td>
                    <td className="px-3 py-2.5 font-mono-tabular text-slate-600">{dueDate || '—'}</td>
                    <td className="px-4 py-2.5">
                      <StatusTag status={effectiveStatus} />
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

export function DispatchMonitoringView({
  user,
  data,
  onSelectPo,
}: {
  user: UserProfile;
  data: ProcurementDataState;
  onSelectPo?: (po: PurchaseOrder) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedDispatch, setSelectedDispatch] = useState<DispatchRecord | null>(null);
  const [receiptNumber, setReceiptNumber] = useState('');
  const [receiptDate, setReceiptDate] = useState(new Date().toISOString().slice(0, 10));
  const [receivedQty, setReceivedQty] = useState(0);
  const [acceptedQty, setAcceptedQty] = useState(0);
  const [rejectedQty, setRejectedQty] = useState(0);
  const [qualityStatus, setQualityStatus] = useState<'Accepted' | 'Conditional' | 'Rejected'>('Accepted');
  const [remarks, setRemarks] = useState('');
  const [isAdjustment, setIsAdjustment] = useState(false);
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [completingPoId, setCompletingPoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const poMap = useMemo(
    () => new Map(data.purchaseOrders.map((p) => [p.id, p])),
    [data.purchaseOrders]
  );

  const pendingAmendments = data.amendmentRequests.filter((a) => a.status === 'Pending');

  const readyToCompletePos = useMemo(
    () =>
      data.purchaseOrders.filter(
        (po) =>
          po.poStatus !== 'Completed' &&
          po.poStatus !== 'Cancelled' &&
          po.totalOrderedQty > 0 &&
          po.totalReceivedQty >= po.totalOrderedQty
      ),
    [data.purchaseOrders]
  );

  const metrics = useMemo(() => {
    const active = data.dispatches.filter((d) => d.dispatchStatus !== 'Cancelled');
    const pendingReceiptQty = active.reduce(
      (sum, d) => sum + Math.max(0, d.dispatchQty - d.receivedQty),
      0
    );
    const awaitingReceiptCount = active.filter((d) => d.dispatchQty - d.receivedQty > 0).length;
    const partialCount = active.filter((d) => d.dispatchStatus === 'Partially Received').length;
    return {
      totalDispatches: data.dispatches.length,
      awaitingReceiptCount,
      pendingReceiptQty,
      partialCount,
      totalGrns: data.goodsReceipts.length,
    };
  }, [data.dispatches, data.goodsReceipts]);

  const filteredDispatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.dispatches.filter((d) => {
      if (statusFilter !== 'ALL' && d.dispatchStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        d.dispatchNumber.toLowerCase().includes(q) ||
        d.poNumber.toLowerCase().includes(q) ||
        d.materialCode.toLowerCase().includes(q) ||
        d.shortText.toLowerCase().includes(q) ||
        d.transporterName.toLowerCase().includes(q) ||
        (d.vehicleNumber || '').toLowerCase().includes(q) ||
        (d.trackingNumber || '').toLowerCase().includes(q)
      );
    });
  }, [data.dispatches, search, statusFilter]);

  const filteredReceipts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.goodsReceipts.filter((g) => {
      if (!q) return true;
      return (
        g.receiptNumber.toLowerCase().includes(q) ||
        g.dispatchNumber.toLowerCase().includes(q) ||
        g.poNumber.toLowerCase().includes(q) ||
        (g.remarks || '').toLowerCase().includes(q)
      );
    });
  }, [data.goodsReceipts, search]);

  const openReceiptModal = (d: DispatchRecord) => {
    const remaining = Math.max(0, Number((d.dispatchQty - d.receivedQty).toFixed(4)));
    setSelectedDispatch(d);
    setReceiptNumber(`GRN-${Date.now().toString().slice(-6)}`);
    setReceiptDate(new Date().toISOString().slice(0, 10));
    setReceivedQty(remaining);
    setAcceptedQty(remaining);
    setRejectedQty(0);
    setQualityStatus('Accepted');
    setRemarks('');
    setIsAdjustment(false);
    setAdjustmentReason('');
    setError(null);
  };

  const handleReceivedQtyChange = (nextVal: number) => {
    const safeTotal = Number.isFinite(nextVal) && nextVal >= 0 ? nextVal : 0;
    setReceivedQty(safeTotal);
    if (qualityStatus === 'Rejected') {
      setAcceptedQty(0);
      setRejectedQty(safeTotal);
    } else {
      const clampedRejected = Math.min(rejectedQty, safeTotal);
      setRejectedQty(clampedRejected);
      setAcceptedQty(Math.max(0, Number((safeTotal - clampedRejected).toFixed(4))));
    }
  };

  const handleAcceptedQtyChange = (nextAccepted: number) => {
    const safeAcc = Number.isFinite(nextAccepted) ? Math.max(0, Math.min(receivedQty, nextAccepted)) : 0;
    setAcceptedQty(safeAcc);
    setRejectedQty(Math.max(0, Number((receivedQty - safeAcc).toFixed(4))));
  };

  const handleRejectedQtyChange = (nextRejected: number) => {
    const safeRej = Number.isFinite(nextRejected) ? Math.max(0, Math.min(receivedQty, nextRejected)) : 0;
    setRejectedQty(safeRej);
    setAcceptedQty(Math.max(0, Number((receivedQty - safeRej).toFixed(4))));
  };

  const handleQualityChange = (nextQuality: 'Accepted' | 'Conditional' | 'Rejected') => {
    setQualityStatus(nextQuality);
    if (nextQuality === 'Accepted') {
      setAcceptedQty(receivedQty);
      setRejectedQty(0);
    } else if (nextQuality === 'Rejected') {
      setAcceptedQty(0);
      setRejectedQty(receivedQty);
    }
  };

  const selectedPendingReceipt = selectedDispatch
    ? Math.max(0, Number((selectedDispatch.dispatchQty - selectedDispatch.receivedQty).toFixed(4)))
    : 0;
  const qtySplitInvalid = Math.abs(acceptedQty + rejectedQty - receivedQty) > 0.001;
  const exceedsPendingWithoutAdjustment =
    Boolean(selectedDispatch) && !isAdjustment && receivedQty > selectedPendingReceipt + 0.0001;

  const handleRecordReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDispatch) return;
    const po = data.purchaseOrders.find((p) => p.id === selectedDispatch.poId);
    const poItem = data.poItems.find((i) => i.id === selectedDispatch.poItemId);
    if (!po || !poItem) {
      setError('Parent PO or line item could not be resolved.');
      return;
    }
    if (receivedQty <= 0) {
      setError('Received quantity must be greater than 0.');
      return;
    }
    if (exceedsPendingWithoutAdjustment) {
      setError(
        `Received quantity (${receivedQty}) exceeds pending dispatch receipt (${selectedPendingReceipt} ${poItem.uom}). Check Authorized Buyer Quantity Adjustment if receiving excess quantity.`
      );
      return;
    }
    if (qtySplitInvalid) {
      setError(`Accepted (${acceptedQty}) + Rejected (${rejectedQty}) must equal Received Qty (${receivedQty}).`);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await recordGoodsReceipt(user, po, poItem, selectedDispatch, {
        receiptNumber,
        receiptDate,
        receivedQty,
        acceptedQty,
        rejectedQty,
        qualityStatus,
        remarks,
        isBuyerAdjustment: isAdjustment,
        adjustmentReason,
      });
      setSuccessMsg(
        `Goods Receipt ${receiptNumber} recorded (${receivedQty} ${poItem.uom}) for dispatch ${selectedDispatch.dispatchNumber}. Delivery statuses updated.`
      );
      setSelectedDispatch(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record goods receipt.');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyCompletePo = async (po: PurchaseOrder) => {
    setCompletingPoId(po.id);
    setError(null);
    try {
      await verifyAndCompletePurchaseOrder(user, po);
      setSuccessMsg(`Verified full receipt and marked Purchase Order ${po.poNumber} as Completed.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to verify and complete PO.');
    } finally {
      setCompletingPoId(null);
    }
  };

  const handleAmendmentAction = async (amdId: string, decision: 'Approved' | 'Rejected') => {
    const amd = data.amendmentRequests.find((a) => a.id === amdId);
    const po = amd ? data.purchaseOrders.find((p) => p.id === amd.poId) : undefined;
    if (!amd || !po) return;
    setError(null);
    try {
      await reviewAmendmentRequest(
        user,
        amd,
        po,
        decision,
        decision === 'Approved' ? 'Approved by buyer.' : 'Rejected by buyer.'
      );
      setSuccessMsg(`Amendment ${amd.poNumber} ${decision.toLowerCase()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process amendment.');
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Dispatch Monitoring & Goods Receipts"
        subtitle="Monitor vendor shipments, verify transport tracking, record plant goods receipts, and approve PO amendment requests"
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-4 py-3 flex items-center gap-2 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Live Dispatch & Receipt Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-slate-500">Total Dispatches</div>
          <div className="mt-1 text-lg font-semibold font-mono-tabular text-slate-900">
            {formatNumber(metrics.totalDispatches)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-slate-500">Awaiting Receipt</div>
          <div className="mt-1 text-lg font-semibold font-mono-tabular text-blue-700">
            {formatNumber(metrics.awaitingReceiptCount)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-slate-500">Pending Receipt Qty</div>
          <div className="mt-1 text-lg font-semibold font-mono-tabular text-amber-700">
            {formatNumber(metrics.pendingReceiptQty)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-slate-500">Partial Receipts</div>
          <div className="mt-1 text-lg font-semibold font-mono-tabular text-slate-900">
            {formatNumber(metrics.partialCount)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-slate-500">Recorded GRNs</div>
          <div className="mt-1 text-lg font-semibold font-mono-tabular text-emerald-700">
            {formatNumber(metrics.totalGrns)}
          </div>
        </div>
      </div>

      {/* Fully Received POs ready for final Buyer closure */}
      {readyToCompletePos.length > 0 && (
        <div className="bg-white border border-emerald-200 rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 bg-emerald-50 border-b border-emerald-200 text-xs font-semibold text-emerald-900">
            POs Fully Received — Ready for Buyer Verification & Closure ({readyToCompletePos.length})
          </div>
          <div className="divide-y divide-slate-100">
            {readyToCompletePos.map((po) => (
              <div
                key={po.id}
                className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <span className="font-mono-tabular font-semibold text-slate-900">{po.poNumber}</span>
                  <span className="text-slate-500">
                    {' '}
                    · {po.vendorName} · Received {formatNumber(po.totalReceivedQty)} /{' '}
                    {formatNumber(po.totalOrderedQty)} units
                  </span>
                </div>
                <button
                  type="button"
                  disabled={completingPoId === po.id}
                  onClick={() => handleVerifyCompletePo(po)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {completingPoId === po.id ? 'Completing...' : 'Verify & Complete PO'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Pending Amendment Requests Queue */}
      {pendingAmendments.length > 0 && (
        <div className="bg-white border border-amber-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 bg-amber-50 border-b border-amber-200 text-xs font-semibold text-amber-900">
            Pending Vendor Amendment Requests ({pendingAmendments.length})
          </div>
          <div className="divide-y divide-slate-100">
            {pendingAmendments.map((amd) => (
              <div key={amd.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-900">
                    PO {amd.poNumber} · {amd.requestType}
                  </div>
                  <div className="text-slate-600 mt-0.5">
                    Requested: <span className="font-medium text-slate-900">{amd.requestedValue}</span> · {amd.reason}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleAmendmentAction(amd.id, 'Approved')}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800 cursor-pointer"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAmendmentAction(amd.id, 'Rejected')}
                    className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 cursor-pointer"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search & Filter */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search dispatch #, GRN #, PO #, material, transporter, vehicle #, LR #..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
        >
          <option value="ALL">All Dispatch Statuses</option>
          <option value="Dispatched">Dispatched</option>
          <option value="In Transit">In Transit</option>
          <option value="Arrived">Arrived</option>
          <option value="Partially Received">Partially Received</option>
          <option value="Fully Received">Fully Received</option>
          <option value="Overdue">Overdue</option>
          <option value="Cancelled">Cancelled</option>
        </select>
      </div>

      {/* Vendor Dispatches Table */}
      {filteredDispatches.length === 0 ? (
        <EmptyState
          title="No Dispatches Recorded"
          description="Dispatches submitted by vendors will appear here with transporter, vehicle, tracking number, and receipt actions."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Dispatch #</th>
                <th className="px-3 py-2.5 text-left font-medium">PO # / Material</th>
                <th className="px-3 py-2.5 text-left font-medium">Dispatch / ETA</th>
                <th className="px-3 py-2.5 text-left font-medium">Transporter / Vehicle / LR #</th>
                <th className="px-3 py-2.5 text-right font-medium">Dispatched</th>
                <th className="px-3 py-2.5 text-right font-medium">Received</th>
                <th className="px-3 py-2.5 text-right font-medium">Pending Rcpt.</th>
                <th className="px-3 py-2.5 text-left font-medium">Document</th>
                <th className="px-3 py-2.5 text-left font-medium">Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDispatches.map((d) => {
                const po = poMap.get(d.poId);
                const pendingRcpt = Math.max(0, Number((d.dispatchQty - d.receivedQty).toFixed(4)));
                const poClosed =
                  po?.poStatus === 'Draft' || po?.poStatus === 'Cancelled' || po?.poStatus === 'Completed';
                const canRecord =
                  !poClosed &&
                  d.dispatchStatus !== 'Cancelled' &&
                  (pendingRcpt > 0 || Boolean(data.settings?.allowOverDispatchAdjustment));
                return (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono-tabular font-semibold text-slate-900">
                      {d.dispatchNumber}
                    </td>
                    <td className="px-3 py-2.5">
                      {po && onSelectPo ? (
                        <button
                          type="button"
                          onClick={() => onSelectPo(po)}
                          className="font-mono-tabular font-medium text-blue-700 hover:underline cursor-pointer"
                        >
                          {d.poNumber}
                        </button>
                      ) : (
                        <div className="font-mono-tabular font-medium text-blue-700">{d.poNumber}</div>
                      )}
                      <div className="text-[11px] text-slate-500">{d.materialCode} · {d.shortText}</div>
                    </td>
                    <td className="px-3 py-2.5 font-mono-tabular text-slate-700">
                      <div>Disp: {d.dispatchDate}</div>
                      <div className="text-[11px] text-slate-500">ETA: {d.expectedArrivalDate || '—'}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-800">{d.transporterName}</div>
                      <div className="text-[11px] font-mono-tabular text-slate-500">
                        Veh: {d.vehicleNumber || '—'} · LR: {d.trackingNumber || '—'}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular font-medium">
                      {formatNumber(d.dispatchQty)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular text-emerald-700 font-semibold">
                      {formatNumber(d.receivedQty)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold text-amber-700">
                      {formatNumber(pendingRcpt)}
                    </td>
                    <td className="px-3 py-2.5">
                      {d.documentUrl ? (
                        <a
                          href={d.documentUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate max-w-[120px]">{d.documentName || 'View Doc'}</span>
                        </a>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusTag status={d.dispatchStatus} />
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      {canRecord ? (
                        <button
                          type="button"
                          onClick={() => openReceiptModal(d)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-slate-900 rounded hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <PackageCheck className="w-3.5 h-3.5" />
                          Record Receipt
                        </button>
                      ) : (
                        <span className="text-slate-400">
                          {d.dispatchStatus === 'Cancelled' ? 'Cancelled' : 'Fully Received'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Recorded Goods Receipts (GRN Ledger) */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
            Recorded Goods Receipts ({filteredReceipts.length})
          </h2>
          <span className="text-[11px] text-slate-500">
            Audit trail of partial & full plant receipts with quality inspection counts
          </span>
        </div>
        {filteredReceipts.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-slate-500">
            No goods receipts recorded yet. Use &quot;Record Receipt&quot; on an active dispatch above to confirm received quantities.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">GRN #</th>
                  <th className="px-3 py-2 text-left font-medium">Receipt Date</th>
                  <th className="px-3 py-2 text-left font-medium">PO #</th>
                  <th className="px-3 py-2 text-left font-medium">Dispatch #</th>
                  <th className="px-3 py-2 text-right font-medium">Received</th>
                  <th className="px-3 py-2 text-right font-medium">Accepted</th>
                  <th className="px-3 py-2 text-right font-medium">Rejected</th>
                  <th className="px-3 py-2 text-left font-medium">Quality</th>
                  <th className="px-4 py-2 text-left font-medium">Remarks / Adjustment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredReceipts.map((grn) => {
                  const po = poMap.get(grn.poId);
                  return (
                    <tr key={grn.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2 font-mono-tabular font-semibold text-slate-900">
                        {grn.receiptNumber}
                      </td>
                      <td className="px-3 py-2 font-mono-tabular text-slate-600">{grn.receiptDate}</td>
                      <td className="px-3 py-2">
                        {po && onSelectPo ? (
                          <button
                            type="button"
                            onClick={() => onSelectPo(po)}
                            className="font-mono-tabular font-medium text-blue-700 hover:underline cursor-pointer"
                          >
                            {grn.poNumber}
                          </button>
                        ) : (
                          <span className="font-mono-tabular font-medium text-blue-700">{grn.poNumber}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono-tabular text-slate-700">{grn.dispatchNumber}</td>
                      <td className="px-3 py-2 text-right font-mono-tabular font-semibold text-slate-900">
                        {formatNumber(grn.receivedQty)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-tabular text-emerald-700">
                        {formatNumber(grn.acceptedQty)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-tabular text-red-700">
                        {formatNumber(grn.rejectedQty)}
                      </td>
                      <td className="px-3 py-2">
                        <StatusTag status={grn.qualityStatus} />
                      </td>
                      <td className="px-4 py-2 text-slate-600">
                        <div>{grn.remarks || '—'}</div>
                        {grn.isBuyerAdjustment && grn.adjustmentReason && (
                          <div className="text-[11px] text-amber-800">
                            Excess Adjustment: {grn.adjustmentReason}
                          </div>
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

      <Modal
        open={Boolean(selectedDispatch)}
        onClose={() => setSelectedDispatch(null)}
        title={selectedDispatch ? `Record Goods Receipt — ${selectedDispatch.dispatchNumber}` : ''}
        subtitle={
          selectedDispatch
            ? `PO ${selectedDispatch.poNumber} · Dispatched: ${selectedDispatch.dispatchQty} · Already Received: ${selectedDispatch.receivedQty} · Pending Receipt: ${selectedPendingReceipt}`
            : ''
        }
      >
        {selectedDispatch && (
          <form onSubmit={handleRecordReceipt} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">GRN / Receipt Number *</label>
              <input
                type="text"
                value={receiptNumber}
                onChange={(e) => setReceiptNumber(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
                required
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Receipt Date *</label>
              <input
                type="date"
                value={receiptDate}
                onChange={(e) => setReceiptDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
                required
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Received Qty * (Pending: {formatNumber(selectedPendingReceipt)})
              </label>
              <input
                type="number"
                min={0.0001}
                step="any"
                max={isAdjustment ? undefined : selectedPendingReceipt}
                value={receivedQty}
                onChange={(e) => handleReceivedQtyChange(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
                required
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Quality Inspection Status</label>
              <select
                value={qualityStatus}
                onChange={(e) => handleQualityChange(e.target.value as 'Accepted' | 'Conditional' | 'Rejected')}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                <option value="Accepted">Accepted</option>
                <option value="Conditional">Conditional</option>
                <option value="Rejected">Rejected</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Accepted Qty</label>
              <input
                type="number"
                min={0}
                max={receivedQty}
                step="any"
                value={acceptedQty}
                onChange={(e) => handleAcceptedQtyChange(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Rejected Qty</label>
              <input
                type="number"
                min={0}
                max={receivedQty}
                step="any"
                value={rejectedQty}
                onChange={(e) => handleRejectedQtyChange(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>

            {(exceedsPendingWithoutAdjustment || qtySplitInvalid) && (
              <div className="sm:col-span-2 bg-red-50 border border-red-200 text-red-800 rounded-md px-3 py-2">
                {exceedsPendingWithoutAdjustment && (
                  <div>
                    Received qty ({receivedQty}) exceeds remaining dispatch balance ({selectedPendingReceipt}).
                  </div>
                )}
                {qtySplitInvalid && (
                  <div>
                    Accepted ({acceptedQty}) + Rejected ({rejectedQty}) must equal Received Qty ({receivedQty}).
                  </div>
                )}
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="inline-flex items-center gap-2 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={isAdjustment}
                  onChange={(e) => setIsAdjustment(e.target.checked)}
                />
                <span>Authorized Buyer Quantity Adjustment (allow receipt above dispatched quantity)</span>
              </label>
            </div>
            {isAdjustment && (
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Adjustment Reason *</label>
                <input
                  type="text"
                  value={adjustmentReason}
                  onChange={(e) => setAdjustmentReason(e.target.value)}
                  placeholder="Document authorization for excess delivery..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  required
                />
              </div>
            )}
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Receiving Remarks</label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSelectedDispatch(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || receivedQty <= 0 || exceedsPendingWithoutAdjustment || qtySplitInvalid}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Recording...' : 'Confirm Goods Receipt'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
