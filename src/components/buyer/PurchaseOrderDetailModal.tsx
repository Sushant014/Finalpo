import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  FileDown,
  MessageSquare,
  Pencil,
  Receipt,
  Send,
  Truck,
  XCircle,
} from 'lucide-react';
import { ProcurementDataState } from '../../hooks/useProcurementData';
import { downloadPurchaseOrderPdf } from '../../services/excelPdfService';
import {
  createPoRemark,
  reviewAmendmentRequest,
  submitVendorPoConfirmation,
  updatePurchaseOrderStatus,
  verifyAndCompletePurchaseOrder,
} from '../../services/procurementService';
import {
  AmendmentRequest,
  PurchaseOrder,
  RemarkMessage,
  UserProfile,
  VendorNavRoute,
} from '../../types/procurement';
import { formatCurrency, formatNumber, formatTimestamp } from '../../utils/validation';
import { ErrorBanner, Modal, StatusTag } from '../common/UiPrimitives';

export function PurchaseOrderDetailModal({
  po,
  user,
  data,
  onClose,
  onEditPo,
  onVendorNavigate,
}: {
  po: PurchaseOrder | null;
  user: UserProfile;
  data: ProcurementDataState;
  onClose: () => void;
  onEditPo?: (po: PurchaseOrder) => void;
  onVendorNavigate?: (route: VendorNavRoute, poId: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [vendorDecisionMode, setVendorDecisionMode] = useState<'Accepted' | 'Rejected' | null>(null);
  const [vendorConfirmedDate, setVendorConfirmedDate] = useState('');
  const [vendorDecisionRemarks, setVendorDecisionRemarks] = useState('');
  const [vendorNotice, setVendorNotice] = useState<string | null>(null);
  const [remarkSubject, setRemarkSubject] = useState('');
  const [remarkBody, setRemarkBody] = useState('');
  const [remarkCategory, setRemarkCategory] = useState<RemarkMessage['category']>('General');

  useEffect(() => {
    setShowCancelConfirm(false);
    setCancelReason('');
    setVendorDecisionMode(null);
    setVendorConfirmedDate(po?.expectedDeliveryDate || '');
    setVendorDecisionRemarks('');
    setVendorNotice(null);
    setErr(null);
  }, [po?.id, po?.expectedDeliveryDate]);

  const items = useMemo(
    () => (po ? data.poItems.filter((i) => i.poId === po.id).sort((a, b) => a.lineNumber - b.lineNumber) : []),
    [po, data.poItems]
  );
  const dispatches = useMemo(
    () => (po ? data.dispatches.filter((d) => d.poId === po.id) : []),
    [po, data.dispatches]
  );
  const goodsReceipts = useMemo(
    () => (po ? data.goodsReceipts.filter((g) => g.poId === po.id) : []),
    [po, data.goodsReceipts]
  );
  const invoices = useMemo(
    () => (po ? data.invoices.filter((i) => i.poId === po.id) : []),
    [po, data.invoices]
  );
  const amendments = useMemo(
    () => (po ? data.amendmentRequests.filter((a) => a.poId === po.id) : []),
    [po, data.amendmentRequests]
  );
  const remarks = useMemo(
    () => (po ? data.remarks.filter((r) => r.poId === po.id) : []),
    [po, data.remarks]
  );

  if (!po) return null;

  const isBuyerOrAdmin = user.role === 'super_admin' || user.role === 'buyer';

  const handleAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Operation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendRemark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remarkSubject.trim() || !remarkBody.trim()) return;
    await handleAction(async () => {
      await createPoRemark(user, po, {
        subject: remarkSubject,
        message: remarkBody,
        category: remarkCategory,
      });
      setRemarkSubject('');
      setRemarkBody('');
    });
  };

  const handleAmendmentDecision = async (amd: AmendmentRequest, decision: 'Approved' | 'Rejected') => {
    const decisionNote = decision === 'Approved' ? 'Approved by buyer procurement review.' : 'Rejected by buyer procurement review.';
    await handleAction(async () => {
      await reviewAmendmentRequest(user, amd, po, decision, decisionNote);
    });
  };

  return (
    <Modal
      open={Boolean(po)}
      onClose={onClose}
      maxWidth="max-w-5xl"
      title={`Purchase Order ${po.poNumber}`}
      subtitle={`${po.buyerCompanyName} · Plant ${po.plantCode} (${po.plantName}) · Vendor ${po.vendorCode} (${po.vendorName})`}
    >
      <div className="space-y-6">
        {err && <ErrorBanner message={err} onDismiss={() => setErr(null)} />}

        {/* Top Action & Status Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div className="flex flex-wrap items-center gap-2">
            <StatusTag status={po.poStatus} />
            <StatusTag status={po.vendorConfirmationStatus} />
            <StatusTag status={po.deliveryStatus} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadPurchaseOrderPdf(po, items)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileDown className="w-3.5 h-3.5" />
              Download PDF
            </button>
            {isBuyerOrAdmin &&
              onEditPo &&
              po.poStatus !== 'Completed' &&
              po.poStatus !== 'Cancelled' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    onClose();
                    onEditPo(po);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit PO
                </button>
              )}
            {isBuyerOrAdmin && po.poStatus === 'Draft' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleAction(() => updatePurchaseOrderStatus(user, po, 'Issued'))}
                className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
              >
                Issue to Vendor
              </button>
            )}
            {isBuyerOrAdmin &&
              po.poStatus !== 'Completed' &&
              po.poStatus !== 'Cancelled' &&
              po.totalReceivedQty >= po.totalOrderedQty &&
              po.totalOrderedQty > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleAction(() => verifyAndCompletePurchaseOrder(user, po))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Verify & Complete PO
                </button>
              )}
            {isBuyerOrAdmin &&
              po.poStatus !== 'Completed' &&
              po.poStatus !== 'Cancelled' &&
              po.totalReceivedQty === 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowCancelConfirm((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Cancel PO
                </button>
              )}
            {user.role === 'vendor' &&
              po.poStatus !== 'Draft' &&
              po.poStatus !== 'Completed' &&
              po.poStatus !== 'Cancelled' && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setVendorDecisionMode('Accepted');
                      setVendorConfirmedDate(po.expectedDeliveryDate);
                      setVendorDecisionRemarks('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Accept / Confirm Date
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setVendorDecisionMode('Rejected');
                      setVendorDecisionRemarks('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject PO
                  </button>
                  {onVendorNavigate && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onVendorNavigate('v_amendments', po.id);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-300 rounded-md hover:bg-amber-100 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" />
                        Request Amendment
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onVendorNavigate('v_delivery_schedule', po.id);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <CalendarClock className="w-3.5 h-3.5" />
                        Schedule
                      </button>
                      {po.totalOrderedQty > po.totalDispatchedQty && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onVendorNavigate('v_dispatch_management', po.id);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          Dispatch
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onVendorNavigate('v_invoices', po.id);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        Upload Invoice
                      </button>
                    </>
                  )}
                </>
              )}
          </div>
        </div>

        {vendorNotice && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-4 py-2.5 flex items-center gap-2 text-xs font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{vendorNotice}</span>
          </div>
        )}

        {vendorDecisionMode && user.role === 'vendor' && (
          <div className="bg-slate-50 border border-slate-300 rounded-lg p-4 space-y-3 text-xs">
            <div className="font-semibold text-slate-900">
              {vendorDecisionMode === 'Accepted'
                ? `Accept Purchase Order & Confirm Delivery Date (${po.poNumber})`
                : `Reject Purchase Order (${po.poNumber})`}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {vendorDecisionMode === 'Accepted' && (
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Confirmed Delivery Date</label>
                  <input
                    type="date"
                    value={vendorConfirmedDate}
                    onChange={(e) => setVendorConfirmedDate(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-md font-mono-tabular"
                    required
                  />
                </div>
              )}
              <div className={vendorDecisionMode === 'Accepted' ? 'sm:col-span-2' : 'sm:col-span-3'}>
                <label className="block text-slate-600 font-medium mb-1">
                  {vendorDecisionMode === 'Accepted' ? 'Confirmation Remarks (Optional)' : 'Rejection Reason *'}
                </label>
                <input
                  type="text"
                  value={vendorDecisionRemarks}
                  onChange={(e) => setVendorDecisionRemarks(e.target.value)}
                  placeholder={
                    vendorDecisionMode === 'Accepted'
                      ? 'Confirm production lead time or shipping note...'
                      : 'Specify reason for rejecting this purchase order...'
                  }
                  className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setVendorDecisionMode(null)}
                className="px-3 py-1.5 font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || (vendorDecisionMode === 'Rejected' && !vendorDecisionRemarks.trim())}
                onClick={() =>
                  handleAction(async () => {
                    await submitVendorPoConfirmation(
                      user,
                      po,
                      vendorDecisionMode,
                      vendorDecisionRemarks,
                      vendorConfirmedDate || po.expectedDeliveryDate,
                      { syncDeliverySchedule: vendorDecisionMode === 'Accepted' }
                    );
                    setVendorNotice(
                      `PO ${po.poNumber} updated to ${vendorDecisionMode}${
                        vendorDecisionMode === 'Accepted' ? ` (${vendorConfirmedDate || po.expectedDeliveryDate})` : ''
                      }.`
                    );
                    setVendorDecisionMode(null);
                  })
                }
                className={`px-3.5 py-1.5 font-medium text-white rounded-md disabled:opacity-60 cursor-pointer ${
                  vendorDecisionMode === 'Accepted'
                    ? 'bg-emerald-700 hover:bg-emerald-800'
                    : 'bg-red-700 hover:bg-red-800'
                }`}
              >
                {busy
                  ? 'Saving...'
                  : vendorDecisionMode === 'Accepted'
                  ? 'Confirm Acceptance'
                  : 'Submit Rejection'}
              </button>
            </div>
          </div>
        )}

        {showCancelConfirm && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 space-y-3 text-xs">
            <div className="font-semibold text-red-900">
              Confirm Purchase Order Cancellation ({po.poNumber})
            </div>
            <p className="text-red-800">
              Cancelling sets this PO and all {items.length} line item(s) to Cancelled status. Dispatches and receipts will no longer be permitted.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason for cancellation (e.g., schedule superseded, duplicate PO)..."
                className="flex-1 px-3 py-1.5 bg-white border border-red-300 rounded-md text-slate-900"
              />
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowCancelConfirm(false)}
                  className="px-3 py-1.5 font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  Keep PO
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    handleAction(async () => {
                      await updatePurchaseOrderStatus(user, po, 'Cancelled', cancelReason.trim() || 'Cancelled by buyer');
                      setShowCancelConfirm(false);
                    })
                  }
                  className="px-3 py-1.5 font-medium text-white bg-red-700 rounded-md hover:bg-red-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {busy ? 'Cancelling...' : 'Confirm Cancel PO'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* PO Header Summary Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs bg-slate-50 border border-slate-200 rounded-lg p-4">
          <div>
            <div className="text-slate-500">PO Record ID</div>
            <div className="mt-0.5 font-mono-tabular font-medium text-slate-900 truncate" title={po.id}>
              {po.id}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Delivery Plant</div>
            <div className="mt-0.5 font-medium text-slate-900">
              {po.deliveryPlant || `${po.plantCode} - ${po.plantName}`}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Vendor / Supplying Plant</div>
            <div className="mt-0.5 font-medium text-slate-900">
              {po.supplyingPlant || 'Main Facility'}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Material Group</div>
            <div className="mt-0.5 font-medium text-slate-900">
              {po.materialGroup || 'General'}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Creation / Approval Date</div>
            <div className="mt-0.5 font-mono-tabular font-medium text-slate-900">
              {po.poCreationDate} / {po.poApprovalDate || '—'}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Delivery Date (Month · Week)</div>
            <div className="mt-0.5 font-mono-tabular font-medium text-slate-900">
              {po.expectedDeliveryDate} ({po.month || '—'} · W{po.weekNumber || '—'})
            </div>
          </div>
          <div>
            <div className="text-slate-500">Currency & Terms</div>
            <div className="mt-0.5 font-medium text-slate-900">
              {po.currency} · {po.paymentTerms || 'Standard'}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Total Order Value</div>
            <div className="mt-0.5 font-mono-tabular font-semibold text-slate-900">
              {formatCurrency(po.totalAmount, po.currency)}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Ordered Qty</div>
            <div className="mt-0.5 font-mono-tabular font-semibold text-slate-900">{formatNumber(po.totalOrderedQty)}</div>
          </div>
          <div>
            <div className="text-slate-500">Dispatched Qty</div>
            <div className="mt-0.5 font-mono-tabular font-semibold text-blue-700">{formatNumber(po.totalDispatchedQty)}</div>
          </div>
          <div>
            <div className="text-slate-500">Received Qty</div>
            <div className="mt-0.5 font-mono-tabular font-semibold text-emerald-700">{formatNumber(po.totalReceivedQty)}</div>
          </div>
          <div>
            <div className="text-slate-500">Pending Disp / Rcpt</div>
            <div className="mt-0.5 font-mono-tabular font-medium text-slate-900">
              {formatNumber(Math.max(0, po.totalOrderedQty - po.totalDispatchedQty))} /{' '}
              {formatNumber(Math.max(0, po.totalDispatchedQty - po.totalReceivedQty))}
            </div>
          </div>
        </div>

        {po.poStatus === 'Cancelled' && po.cancellationReason && (
          <div className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-md px-3.5 py-2.5">
            <span className="font-semibold text-red-900">Cancellation Reason: </span>
            {po.cancellationReason}
          </div>
        )}

        {po.buyerRemarks && (
          <div className="text-xs text-slate-700 bg-white border border-slate-200 rounded-md px-3.5 py-2.5">
            <span className="font-semibold text-slate-900">Buyer Remarks: </span>
            {po.buyerRemarks}
          </div>
        )}

        {/* Line Items Table */}
        <div>
          <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider mb-2">
            Material Line Items ({items.length})
          </h3>
          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="text-left px-3 py-2 font-medium">#</th>
                  <th className="text-left px-3 py-2 font-medium">Material / EAN</th>
                  <th className="text-left px-3 py-2 font-medium">Short Text / Remarks</th>
                  <th className="text-left px-3 py-2 font-medium">SP / Size / Pattern</th>
                  <th className="text-left px-3 py-2 font-medium">Group / Due Date</th>
                  <th className="text-right px-3 py-2 font-medium">Ordered</th>
                  <th className="text-right px-3 py-2 font-medium">Dispatched</th>
                  <th className="text-right px-3 py-2 font-medium">Received</th>
                  <th className="text-right px-3 py-2 font-medium">Pend. Disp</th>
                  <th className="text-right px-3 py-2 font-medium">Pend. Rcpt</th>
                  <th className="text-right px-3 py-2 font-medium">Unit Price</th>
                  <th className="text-right px-3 py-2 font-medium">Amount</th>
                  <th className="text-left px-3 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((it) => (
                  <tr key={it.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono-tabular">{it.lineNumber}</td>
                    <td className="px-3 py-2">
                      <div className="font-mono-tabular font-medium text-slate-900">{it.materialCode}</div>
                      {it.eanUpc && <div className="text-[11px] font-mono-tabular text-slate-500">{it.eanUpc}</div>}
                    </td>
                    <td className="px-3 py-2">
                      <div className="text-slate-800">{it.shortText}</div>
                      {it.buyerRemarks && <div className="text-[11px] text-slate-500">{it.buyerRemarks}</div>}
                    </td>
                    <td className="px-3 py-2 text-slate-600">
                      {[it.sp, it.size, it.pattern].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="px-3 py-2">
                      <div className="text-slate-700">{it.materialGroup || po.materialGroup || 'General'}</div>
                      <div className="text-[11px] font-mono-tabular text-slate-500">
                        {it.expectedDeliveryDate || po.expectedDeliveryDate}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular font-medium">
                      {formatNumber(it.orderedQty)} {it.uom}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular text-blue-700">
                      {formatNumber(it.dispatchedQty)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular text-emerald-700">
                      {formatNumber(it.receivedQty)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular text-amber-700">
                      {formatNumber(it.pendingDispatchQty)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular">
                      {formatNumber(it.pendingReceiptQty)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular">
                      {formatCurrency(it.unitPrice, po.currency)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular font-semibold">
                      {formatCurrency(it.lineAmount, po.currency)}
                    </td>
                    <td className="px-3 py-2">
                      <StatusTag status={it.deliveryStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Pending Amendment Requests */}
        {amendments.length > 0 && (
          <div>
            <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider mb-2">
              Amendment Requests ({amendments.length})
            </h3>
            <div className="space-y-2">
              {amendments.map((amd) => (
                <div
                  key={amd.id}
                  className="border border-slate-200 rounded-md p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">{amd.requestType}</span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-700">
                        {amd.currentValue ? `${amd.currentValue} → ` : ''}
                        <span className="font-medium text-slate-900">{amd.requestedValue}</span>
                      </span>
                      <StatusTag status={amd.status} />
                    </div>
                    <p className="mt-1 text-slate-600">{amd.reason}</p>
                  </div>
                  {isBuyerOrAdmin && amd.status === 'Pending' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAmendmentDecision(amd, 'Approved')}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800 cursor-pointer"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAmendmentDecision(amd, 'Rejected')}
                        className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Linked Dispatches, Goods Receipts & Invoices */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="border border-slate-200 rounded-lg p-4">
            <h3 className="text-xs font-semibold text-slate-900 mb-2">
              Dispatches ({dispatches.length})
            </h3>
            {dispatches.length === 0 ? (
              <p className="text-xs text-slate-500">No dispatches submitted yet.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {dispatches.map((d) => (
                  <div key={d.id} className="flex items-start justify-between gap-2 py-1.5 border-b border-slate-100 last:border-0">
                    <div>
                      <div className="font-mono-tabular font-medium text-slate-900">
                        {d.dispatchNumber} · Disp {formatNumber(d.dispatchQty)} / Rcpt {formatNumber(d.receivedQty)}
                      </div>
                      <div className="text-slate-500">
                        {d.dispatchDate} {d.expectedArrivalDate ? `· ETA ${d.expectedArrivalDate}` : ''}
                      </div>
                      <div className="text-slate-500">
                        {d.transporterName} {d.vehicleNumber ? `· Veh ${d.vehicleNumber}` : ''}{' '}
                        {d.trackingNumber ? `· LR ${d.trackingNumber}` : ''}
                      </div>
                      {d.documentUrl && (
                        <a
                          href={d.documentUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-blue-700 hover:underline mt-0.5"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>{d.documentName || 'Dispatch Document'}</span>
                        </a>
                      )}
                    </div>
                    <StatusTag status={d.dispatchStatus} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border border-slate-200 rounded-lg p-4">
            <h3 className="text-xs font-semibold text-slate-900 mb-2">
              Goods Receipts ({goodsReceipts.length})
            </h3>
            {goodsReceipts.length === 0 ? (
              <p className="text-xs text-slate-500">No plant goods receipts recorded yet.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {goodsReceipts.map((grn) => (
                  <div key={grn.id} className="flex items-start justify-between gap-2 py-1.5 border-b border-slate-100 last:border-0">
                    <div>
                      <div className="font-mono-tabular font-medium text-slate-900">
                        {grn.receiptNumber} · {formatNumber(grn.receivedQty)} received
                      </div>
                      <div className="text-slate-500">
                        {grn.receiptDate} · Disp {grn.dispatchNumber}
                      </div>
                      <div className="text-[11px] font-mono-tabular text-slate-600">
                        Accepted: {formatNumber(grn.acceptedQty)} · Rejected: {formatNumber(grn.rejectedQty)}
                      </div>
                    </div>
                    <StatusTag status={grn.qualityStatus} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border border-slate-200 rounded-lg p-4">
            <h3 className="text-xs font-semibold text-slate-900 mb-2">
              Invoices ({invoices.length})
            </h3>
            {invoices.length === 0 ? (
              <p className="text-xs text-slate-500">No invoices uploaded yet.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {invoices.map((inv) => (
                  <div key={inv.id} className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 last:border-0">
                    <div>
                      <div className="font-mono-tabular font-medium text-slate-900">
                        {inv.invoiceNumber} · {formatCurrency(inv.totalInvoiceAmount, inv.currency)}
                      </div>
                      <div className="text-slate-500">Date {inv.invoiceDate}</div>
                      {inv.fileUrl && (
                        <a
                          href={inv.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-blue-700 hover:underline mt-0.5"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>{inv.fileName || 'Invoice File'}</span>
                        </a>
                      )}
                    </div>
                    <StatusTag status={inv.verificationStatus} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Remarks Thread */}
        <div className="border border-slate-200 rounded-lg p-4">
          <div className="flex items-center gap-2 mb-3">
            <MessageSquare className="w-4 h-4 text-slate-600" />
            <h3 className="text-xs font-semibold text-slate-900">Communication & Remarks ({remarks.length})</h3>
          </div>
          {remarks.length > 0 && (
            <div className="space-y-2 mb-4 max-h-48 overflow-y-auto">
              {remarks.map((r) => (
                <div key={r.id} className="bg-slate-50 border border-slate-200 rounded p-2.5 text-xs">
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="font-medium text-slate-900">
                      {r.senderName} ({r.senderRole}) · {r.category} — {r.subject}
                    </span>
                    <span className="font-mono-tabular text-[11px]">{formatTimestamp(r.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-slate-700">{r.message}</p>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleSendRemark} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <select
              value={remarkCategory}
              onChange={(e) => setRemarkCategory(e.target.value as RemarkMessage['category'])}
              className="sm:col-span-2 px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
            >
              <option value="General">General</option>
              <option value="Delivery">Delivery</option>
              <option value="Quality">Quality</option>
              <option value="Invoice">Invoice</option>
              <option value="Amendment">Amendment</option>
            </select>
            <input
              type="text"
              placeholder="Subject"
              value={remarkSubject}
              onChange={(e) => setRemarkSubject(e.target.value)}
              className="sm:col-span-3 px-2.5 py-1.5 text-xs border border-slate-300 rounded"
              required
            />
            <input
              type="text"
              placeholder="Write a remark to vendor/buyer..."
              value={remarkBody}
              onChange={(e) => setRemarkBody(e.target.value)}
              className="sm:col-span-5 px-2.5 py-1.5 text-xs border border-slate-300 rounded"
              required
            />
            <button
              type="submit"
              disabled={busy}
              className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded hover:bg-slate-800 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              Post
            </button>
          </form>
        </div>
      </div>
    </Modal>
  );
}
