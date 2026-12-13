import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ExternalLink, FileUp, Plus, Receipt, Truck, Upload } from 'lucide-react';
import { ProcurementDataState } from '../../hooks/useProcurementData';
import {
  createVendorDispatch,
  createVendorInvoice,
  updateDispatchProgress,
  updateVendorDispatchDocument,
  updateVendorInvoiceDocument,
} from '../../services/procurementService';
import { DispatchRecord, DispatchStatus, PoItem, UserProfile } from '../../types/procurement';
import { formatCurrency, formatNumber } from '../../utils/validation';
import { EmptyState, ErrorBanner, Modal, SectionHeader, StatusTag } from '../common/UiPrimitives';

export function VendorDispatchManagementView({
  user,
  data,
  initialPoId,
}: {
  user: UserProfile;
  data: ProcurementDataState;
  initialPoId?: string | null;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [poFilter, setPoFilter] = useState('ALL');

  const eligiblePos = useMemo(
    () =>
      data.purchaseOrders.filter(
        (p) => p.poStatus !== 'Draft' && p.poStatus !== 'Cancelled' && p.poStatus !== 'Completed'
      ),
    [data.purchaseOrders]
  );

  const eligiblePoMap = useMemo(() => new Map(eligiblePos.map((p) => [p.id, p])), [eligiblePos]);

  const [poId, setPoId] = useState(initialPoId || eligiblePos[0]?.id || '');
  const poItems = useMemo(
    () => data.poItems.filter((i) => i.poId === poId && i.pendingDispatchQty > 0),
    [data.poItems, poId]
  );
  const [poItemId, setPoItemId] = useState('');
  const [dispatchNumber, setDispatchNumber] = useState('');
  const [dispatchDate, setDispatchDate] = useState(new Date().toISOString().slice(0, 10));
  const [dispatchQty, setDispatchQty] = useState(0);
  const [transporterName, setTransporterName] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [expectedArrivalDate, setExpectedArrivalDate] = useState(
    new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10)
  );
  const [vendorRemarks, setVendorRemarks] = useState('');
  const [file, setFile] = useState<File | null>(null);

  useEffect(() => {
    if (initialPoId && eligiblePos.some((p) => p.id === initialPoId)) {
      setPoId(initialPoId);
      setPoFilter(initialPoId);
      return;
    }
    if ((!poId || !eligiblePos.some((p) => p.id === poId)) && eligiblePos.length > 0) {
      setPoId(eligiblePos[0].id);
    }
  }, [initialPoId, eligiblePos, poId]);

  const dispatchCountsByItem = useMemo(() => {
    const map = new Map<string, number>();
    data.dispatches.forEach((d) => {
      map.set(d.poItemId, (map.get(d.poItemId) || 0) + 1);
    });
    return map;
  }, [data.dispatches]);

  const openItemsReadyForDispatch = useMemo(() => {
    return data.poItems
      .filter((it) => eligiblePoMap.has(it.poId) && it.pendingDispatchQty > 0)
      .sort((a, b) => a.poNumber.localeCompare(b.poNumber) || a.lineNumber - b.lineNumber);
  }, [data.poItems, eligiblePoMap]);

  const openModalFor = (targetPoId?: string, targetItem?: PoItem) => {
    const chosenPoId =
      targetPoId ||
      (targetItem ? targetItem.poId : undefined) ||
      (poId && eligiblePoMap.has(poId) ? poId : eligiblePos[0]?.id || '');
    const availableItems = data.poItems.filter((i) => i.poId === chosenPoId && i.pendingDispatchQty > 0);
    const chosenItem = targetItem || availableItems[0];

    setPoId(chosenPoId);
    setPoItemId(chosenItem?.id || '');
    setDispatchNumber(`DSP-${Date.now().toString().slice(-6)}`);
    setDispatchDate(new Date().toISOString().slice(0, 10));
    setDispatchQty(chosenItem?.pendingDispatchQty || 0);
    setTransporterName('');
    setVehicleNumber('');
    setTrackingNumber('');
    setExpectedArrivalDate(new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10));
    setVendorRemarks('');
    setFile(null);
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const po = eligiblePos.find((p) => p.id === poId);
    const item = data.poItems.find((i) => i.id === poItemId);
    if (!po || !item) {
      setError('Please select a valid Purchase Order and Line Item with pending dispatch quantity.');
      return;
    }
    const maxDispatchable = Number((item.orderedQty - item.dispatchedQty).toFixed(4));
    if (!Number.isFinite(dispatchQty) || dispatchQty <= 0 || dispatchQty > maxDispatchable) {
      setError(`Dispatch quantity must be greater than 0 and at most ${maxDispatchable} ${item.uom}.`);
      return;
    }
    if (expectedArrivalDate && dispatchDate && expectedArrivalDate < dispatchDate) {
      setError('Expected arrival date cannot be earlier than the dispatch date.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await createVendorDispatch(user, po, item, {
        dispatchNumber,
        dispatchDate,
        dispatchQty,
        transporterName,
        vehicleNumber,
        trackingNumber,
        expectedArrivalDate,
        vendorRemarks,
        file,
      });
      setSuccessMsg(
        `Dispatch ${dispatchNumber} created (${dispatchQty} ${item.uom} of ${item.materialCode}). PO & Buyer Dashboard updated.`
      );
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create dispatch.');
    } finally {
      setSaving(false);
    }
  };

  const handleAttachDispatchDocument = async (dispatch: DispatchRecord, selectedFile: File | null) => {
    if (!selectedFile) return;
    setUploadingId(dispatch.id);
    setError(null);
    setSuccessMsg(null);
    try {
      const uploaded = await updateVendorDispatchDocument(user, dispatch, selectedFile);
      setSuccessMsg(`Attached "${uploaded.name}" to dispatch ${dispatch.dispatchNumber}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload dispatch document.');
    } finally {
      setUploadingId(null);
    }
  };

  const filteredDispatches = useMemo(() => {
    return data.dispatches.filter((d) => poFilter === 'ALL' || d.poId === poFilter);
  }, [data.dispatches, poFilter]);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Dispatch Management"
        subtitle="Create partial or multiple dispatches per line item with transport details, tracking references, and packing documents"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={poFilter}
              onChange={(e) => setPoFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="ALL">All Assigned POs</option>
              {data.purchaseOrders.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.poNumber}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => openModalFor(poFilter !== 'ALL' ? poFilter : undefined)}
              disabled={openItemsReadyForDispatch.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Dispatch
            </button>
          </div>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-4 py-3 flex items-center gap-2 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {openItemsReadyForDispatch.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
              Open PO Line Items Ready for Dispatch ({openItemsReadyForDispatch.length})
            </h2>
            <span className="text-[11px] text-slate-500">
              Create multiple partial shipments until pending dispatch reaches 0
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">PO #</th>
                  <th className="px-3 py-2 text-left font-medium">Line / Material</th>
                  <th className="px-3 py-2 text-left font-medium">Due Date</th>
                  <th className="px-3 py-2 text-right font-medium">Ordered</th>
                  <th className="px-3 py-2 text-right font-medium">Dispatched</th>
                  <th className="px-3 py-2 text-right font-medium">Received</th>
                  <th className="px-3 py-2 text-right font-medium">Pending Disp.</th>
                  <th className="px-3 py-2 text-right font-medium">Pending Rcpt.</th>
                  <th className="px-3 py-2 text-right font-medium">Dispatches</th>
                  <th className="px-4 py-2 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {openItemsReadyForDispatch.slice(0, 12).map((it) => {
                  const po = eligiblePoMap.get(it.poId);
                  return (
                    <tr key={it.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2 font-mono-tabular font-semibold text-blue-700">{it.poNumber}</td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-900">
                          #{it.lineNumber} {it.materialCode} — {it.shortText}
                        </div>
                        {(it.sp || it.size || it.pattern) && (
                          <div className="text-[11px] text-slate-500">
                            {[it.sp, it.size, it.pattern].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono-tabular">
                        {it.expectedDeliveryDate || po?.expectedDeliveryDate || '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-tabular">
                        {formatNumber(it.orderedQty)} {it.uom}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-tabular text-blue-700">
                        {formatNumber(it.dispatchedQty)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-tabular text-emerald-700">
                        {formatNumber(it.receivedQty)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-tabular font-semibold text-amber-800">
                        {formatNumber(it.pendingDispatchQty)} {it.uom}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-tabular text-slate-700">
                        {formatNumber(it.pendingReceiptQty)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-tabular text-slate-600">
                        {dispatchCountsByItem.get(it.id) || 0}
                      </td>
                      <td className="px-4 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => openModalFor(it.poId, it)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-blue-700 rounded hover:bg-blue-800 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Plus className="w-3 h-3" />
                          Add Dispatch
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {filteredDispatches.length === 0 ? (
        <EmptyState
          title="No Dispatches Created"
          description="Create your first dispatch shipment against an assigned purchase order line item."
          action={
            openItemsReadyForDispatch.length > 0 ? (
              <button
                type="button"
                onClick={() => openModalFor()}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md cursor-pointer"
              >
                Create Dispatch
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Dispatch #</th>
                <th className="px-3 py-2.5 text-left font-medium">PO # / Item</th>
                <th className="px-3 py-2.5 text-left font-medium">Dispatch / ETA</th>
                <th className="px-3 py-2.5 text-left font-medium">Transporter / Vehicle / LR</th>
                <th className="px-3 py-2.5 text-right font-medium">Disp / Rcpt / Pend</th>
                <th className="px-3 py-2.5 text-left font-medium">Dispatch Document</th>
                <th className="px-4 py-2.5 text-left font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDispatches.map((d) => {
                const canAttachDoc = d.dispatchStatus !== 'Fully Received' && d.dispatchStatus !== 'Cancelled';
                const pendingRcpt = Math.max(0, Number((d.dispatchQty - d.receivedQty).toFixed(4)));
                return (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono-tabular font-semibold text-slate-900">{d.dispatchNumber}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-mono-tabular font-medium text-blue-700">{d.poNumber}</div>
                      <div className="text-[11px] text-slate-500">
                        {d.materialCode} · {d.shortText}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono-tabular">
                      <div>{d.dispatchDate}</div>
                      <div className="text-[11px] text-slate-500">ETA: {d.expectedArrivalDate || '—'}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-800">{d.transporterName}</div>
                      <div className="text-[11px] font-mono-tabular text-slate-500">
                        Veh: {d.vehicleNumber || '—'} · LR: {d.trackingNumber || '—'}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular">
                      <span className="font-semibold text-slate-900">{formatNumber(d.dispatchQty)}</span> /{' '}
                      <span className="text-emerald-700">{formatNumber(d.receivedQty)}</span> /{' '}
                      <span className="text-amber-700">{formatNumber(pendingRcpt)}</span>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {d.documentUrl ? (
                          <a
                            href={d.documentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span className="truncate max-w-[140px]">{d.documentName || 'Attachment'}</span>
                          </a>
                        ) : (
                          <span className="text-slate-400">No file</span>
                        )}
                        {canAttachDoc && (
                          <label className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-slate-100 border border-slate-300 rounded hover:bg-slate-200 cursor-pointer whitespace-nowrap">
                            <FileUp className="w-3 h-3" />
                            <span>
                              {uploadingId === d.id ? 'Uploading...' : d.documentUrl ? 'Replace' : 'Upload Doc'}
                            </span>
                            <input
                              type="file"
                              accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
                              disabled={uploadingId === d.id}
                              onChange={(e) => {
                                const picked = e.target.files?.[0] || null;
                                e.target.value = '';
                                void handleAttachDispatchDocument(d, picked);
                              }}
                              className="hidden"
                            />
                          </label>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusTag status={d.dispatchStatus} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create Dispatch Record"
        subtitle="Supports partial deliveries and multiple dispatches against a PO line item"
      >
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Linked PO Number *</label>
            <select
              value={poId}
              onChange={(e) => {
                const nextPoId = e.target.value;
                setPoId(nextPoId);
                const nextItems = data.poItems.filter((i) => i.poId === nextPoId && i.pendingDispatchQty > 0);
                setPoItemId(nextItems[0]?.id || '');
                setDispatchQty(nextItems[0]?.pendingDispatchQty || 0);
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              required
            >
              <option value="">Select PO...</option>
              {eligiblePos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.poNumber} ({p.plantCode})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Linked PO Line Item *</label>
            <select
              value={poItemId}
              onChange={(e) => {
                setPoItemId(e.target.value);
                const it = poItems.find((x) => x.id === e.target.value);
                if (it) setDispatchQty(it.pendingDispatchQty);
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              required
            >
              <option value="">Select line item...</option>
              {poItems.map((it) => (
                <option key={it.id} value={it.id}>
                  #{it.lineNumber} {it.materialCode} (Pend: {it.pendingDispatchQty} {it.uom})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Dispatch Number *</label>
            <input
              type="text"
              value={dispatchNumber}
              onChange={(e) => setDispatchNumber(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Dispatch Quantity *</label>
            <input
              type="number"
              min={0.01}
              step="any"
              value={dispatchQty}
              onChange={(e) => setDispatchQty(Number(e.target.value))}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Dispatch Date *</label>
            <input
              type="date"
              value={dispatchDate}
              onChange={(e) => setDispatchDate(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Expected Arrival Date</label>
            <input
              type="date"
              value={expectedArrivalDate}
              onChange={(e) => setExpectedArrivalDate(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Transporter Name *</label>
            <input
              type="text"
              value={transporterName}
              onChange={(e) => setTransporterName(e.target.value)}
              placeholder="e.g. DHL Freight / BlueDart"
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Vehicle Number</label>
            <input
              type="text"
              value={vehicleNumber}
              onChange={(e) => setVehicleNumber(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">LR / Tracking Number</label>
            <input
              type="text"
              value={trackingNumber}
              onChange={(e) => setTrackingNumber(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Dispatch Document (PDF / Image)</label>
            <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-md bg-slate-50 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-blue-700 shrink-0" />
              <span className="truncate">{file ? file.name : 'Attach Packing Slip / LR'}</span>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
          </div>
          <div className="sm:col-span-2">
            <label className="block font-medium text-slate-700 mb-1">Vendor Remarks</label>
            <input
              type="text"
              value={vendorRemarks}
              onChange={(e) => setVendorRemarks(e.target.value)}
              placeholder="Lot batch numbers, gate pass info, or carrier instructions..."
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
            >
              <Truck className="w-3.5 h-3.5" />
              {saving ? 'Submitting...' : 'Submit Dispatch'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function VendorDeliveryUpdatesView({
  user,
  data,
}: {
  user: UserProfile;
  data: ProcurementDataState;
}) {
  const [selected, setSelected] = useState<DispatchRecord | null>(null);
  const [status, setStatus] = useState<DispatchStatus>('In Transit');
  const [eta, setEta] = useState('');
  const [tracking, setTracking] = useState('');
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const activeDispatches = useMemo(
    () => data.dispatches.filter((d) => d.dispatchStatus !== 'Fully Received' && d.dispatchStatus !== 'Cancelled'),
    [data.dispatches]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    if (eta && selected.dispatchDate && eta < selected.dispatchDate) {
      setError('Expected arrival date cannot be earlier than the dispatch date.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await updateDispatchProgress(user, selected, {
        dispatchStatus: status,
        expectedArrivalDate: eta,
        trackingNumber: tracking,
        vendorRemarks: remarks,
      });
      setSuccessMsg(`Delivery progress updated for ${selected.dispatchNumber} (${status}). Buyer notified.`);
      setSelected(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update dispatch progress.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Delivery Updates"
        subtitle="Update expected arrival dates, transit statuses, tracking references, and delivery remarks"
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-4 py-3 flex items-center gap-2 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {activeDispatches.length === 0 ? (
        <EmptyState
          title="No Active Dispatches in Transit"
          description="Active dispatches awaiting full buyer receipt can have their ETA, transit status, and remarks updated here."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Dispatch #</th>
                <th className="px-3 py-2.5 text-left font-medium">PO # / Material</th>
                <th className="px-3 py-2.5 text-right font-medium">Qty</th>
                <th className="px-3 py-2.5 text-left font-medium">Expected Arrival</th>
                <th className="px-3 py-2.5 text-left font-medium">Tracking #</th>
                <th className="px-3 py-2.5 text-left font-medium">Delivery Remarks</th>
                <th className="px-3 py-2.5 text-left font-medium">Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeDispatches.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono-tabular font-semibold text-slate-900">{d.dispatchNumber}</td>
                  <td className="px-3 py-2.5">
                    <div className="font-mono-tabular text-blue-700 font-medium">{d.poNumber}</div>
                    <div className="text-[11px] text-slate-500">{d.materialCode} · {d.shortText}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono-tabular">{formatNumber(d.dispatchQty)}</td>
                  <td className="px-3 py-2.5 font-mono-tabular">{d.expectedArrivalDate || '—'}</td>
                  <td className="px-3 py-2.5 font-mono-tabular">{d.trackingNumber || '—'}</td>
                  <td className="px-3 py-2.5 text-slate-600 max-w-[200px] truncate" title={d.vendorRemarks}>
                    {d.vendorRemarks || '—'}
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusTag status={d.dispatchStatus} />
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(d);
                        setStatus(d.dispatchStatus);
                        setEta(d.expectedArrivalDate || '');
                        setTracking(d.trackingNumber || '');
                        setRemarks(d.vendorRemarks || '');
                        setError(null);
                      }}
                      className="text-blue-700 hover:underline font-medium cursor-pointer"
                    >
                      Update ETA / Status
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Update Delivery Progress — ${selected.dispatchNumber}` : ''}
      >
        {selected && (
          <form onSubmit={handleSave} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Transit Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as DispatchStatus)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  <option value="Dispatched">Dispatched</option>
                  <option value="In Transit">In Transit</option>
                  <option value="Arrived">Arrived</option>
                  <option value="Overdue">Overdue</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Expected Arrival Date</label>
                <input
                  type="date"
                  value={eta}
                  onChange={(e) => setEta(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">LR / Tracking Reference</label>
              <input
                type="text"
                value={tracking}
                onChange={(e) => setTracking(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Delivery Remarks</label>
              <textarea
                rows={3}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Share transit checkpoint, delay cause, or gate-in arrival note..."
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
              >
                {saving ? 'Updating...' : 'Save Delivery Update'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export function VendorInvoiceManagementView({
  user,
  data,
  initialPoId,
}: {
  user: UserProfile;
  data: ProcurementDataState;
  initialPoId?: string | null;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const eligiblePos = useMemo(
    () => data.purchaseOrders.filter((p) => p.poStatus !== 'Draft' && p.poStatus !== 'Cancelled'),
    [data.purchaseOrders]
  );

  const [poId, setPoId] = useState(initialPoId || eligiblePos[0]?.id || '');
  const [dispatchId, setDispatchId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [invoiceAmount, setInvoiceAmount] = useState(0);
  const [taxRate, setTaxRate] = useState(18);
  const [taxDetails, setTaxDetails] = useState('GST / VAT 18%');
  const [file, setFile] = useState<File | null>(null);
  const [supportingFile, setSupportingFile] = useState<File | null>(null);
  const [supportingDocNotes, setSupportingDocNotes] = useState('');

  useEffect(() => {
    if (initialPoId && eligiblePos.some((p) => p.id === initialPoId)) {
      setPoId(initialPoId);
      return;
    }
    if ((!poId || !eligiblePos.some((p) => p.id === poId)) && eligiblePos.length > 0) {
      setPoId(eligiblePos[0].id);
    }
  }, [initialPoId, eligiblePos, poId]);

  const poDispatches = useMemo(
    () => data.dispatches.filter((d) => d.poId === poId),
    [data.dispatches, poId]
  );

  const taxAmount = Number(((invoiceAmount * taxRate) / 100).toFixed(2));
  const totalAmount = Number((invoiceAmount + taxAmount).toFixed(2));

  const openModal = () => {
    const chosenPo = eligiblePos.find((p) => p.id === poId) || eligiblePos[0];
    setPoId(chosenPo?.id || '');
    setDispatchId('');
    setInvoiceNumber(`INV-${Date.now().toString().slice(-6)}`);
    setInvoiceDate(new Date().toISOString().slice(0, 10));
    setInvoiceAmount(chosenPo?.totalAmount || 0);
    setFile(null);
    setSupportingFile(null);
    setSupportingDocNotes('');
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const po = eligiblePos.find((p) => p.id === poId);
    if (!po) {
      setError('Please select a purchase order.');
      return;
    }
    const disp = poDispatches.find((d) => d.id === dispatchId);
    setSaving(true);
    setError(null);
    try {
      await createVendorInvoice(user, po, {
        invoiceNumber,
        invoiceDate,
        dispatchId: disp?.id,
        dispatchNumber: disp?.dispatchNumber,
        invoiceAmount,
        taxRate,
        taxAmount,
        taxDetails,
        file,
        supportingFile,
        supportingDocNotes,
      });
      setSuccessMsg(`Invoice ${invoiceNumber} submitted for buyer verification.`);
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit invoice.');
    } finally {
      setSaving(false);
    }
  };

  const handleReplaceInvoiceFile = async (
    invId: string,
    docType: 'invoice' | 'supporting',
    pickedFile: File | null
  ) => {
    if (!pickedFile) return;
    const inv = data.invoices.find((i) => i.id === invId);
    if (!inv) return;
    setUploadingId(`${inv.id}_${docType}`);
    setError(null);
    setSuccessMsg(null);
    try {
      const uploaded = await updateVendorInvoiceDocument(
        user,
        inv,
        docType === 'invoice' ? { file: pickedFile } : { supportingFile: pickedFile }
      );
      setSuccessMsg(
        `Uploaded ${uploaded.docType === 'supporting' ? 'supporting document' : 'invoice file'} "${uploaded.name}" for invoice ${inv.invoiceNumber}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload invoice document.');
    } finally {
      setUploadingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Invoice Management"
        subtitle="Upload tax invoices against assigned purchase orders and dispatches, and monitor verification status"
        actions={
          <button
            type="button"
            onClick={openModal}
            disabled={eligiblePos.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Receipt className="w-3.5 h-3.5" />
            Upload Invoice
          </button>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-4 py-3 flex items-center gap-2 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {data.invoices.length === 0 ? (
        <EmptyState
          title="No Invoices Uploaded"
          description="Submit invoices linked to your purchase orders and dispatches for buyer verification."
          action={
            eligiblePos.length > 0 ? (
              <button
                type="button"
                onClick={openModal}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md cursor-pointer"
              >
                Submit First Invoice
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Invoice #</th>
                <th className="px-3 py-2.5 text-left font-medium">PO # / Dispatch</th>
                <th className="px-3 py-2.5 text-left font-medium">Invoice / Submitted</th>
                <th className="px-3 py-2.5 text-right font-medium">Amount (incl. Tax)</th>
                <th className="px-3 py-2.5 text-left font-medium">Invoice &amp; Supporting Docs</th>
                <th className="px-3 py-2.5 text-left font-medium">Verification Status</th>
                <th className="px-4 py-2.5 text-left font-medium">Buyer Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.invoices.map((inv) => {
                const canUpdateFile =
                  inv.verificationStatus !== 'Verified' && inv.verificationStatus !== 'Approved';
                return (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono-tabular font-semibold text-slate-900">{inv.invoiceNumber}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-mono-tabular font-medium text-blue-700">{inv.poNumber}</div>
                      <div className="text-[11px] text-slate-500">{inv.dispatchNumber || 'PO-level'}</div>
                    </td>
                    <td className="px-3 py-2.5 font-mono-tabular">
                      <div>{inv.invoiceDate}</div>
                      <div className="text-[11px] text-slate-500">Sub: {inv.submissionDate}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold">
                      {formatCurrency(inv.totalInvoiceAmount, inv.currency)}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {inv.fileUrl ? (
                            <a
                              href={inv.fileUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              <span className="truncate max-w-[140px]">{inv.fileName || 'Invoice Doc'}</span>
                            </a>
                          ) : (
                            <span className="text-slate-400">No invoice file</span>
                          )}
                          {canUpdateFile && (
                            <label className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-slate-100 border border-slate-300 rounded hover:bg-slate-200 cursor-pointer whitespace-nowrap">
                              <FileUp className="w-3 h-3" />
                              <span>
                                {uploadingId === `${inv.id}_invoice`
                                  ? 'Uploading...'
                                  : inv.fileUrl
                                  ? 'Replace'
                                  : 'Attach Invoice'}
                              </span>
                              <input
                                type="file"
                                accept=".pdf,.png,.jpg,.jpeg,.webp"
                                disabled={uploadingId !== null}
                                onChange={(e) => {
                                  const picked = e.target.files?.[0] || null;
                                  e.target.value = '';
                                  void handleReplaceInvoiceFile(inv.id, 'invoice', picked);
                                }}
                                className="hidden"
                              />
                            </label>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          {inv.supportingDocUrl ? (
                            <a
                              href={inv.supportingDocUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-slate-700 hover:underline"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              <span className="truncate max-w-[140px]">
                                {inv.supportingDocName || 'Supporting Doc'}
                              </span>
                            </a>
                          ) : (
                            <span className="text-slate-400">No supporting doc</span>
                          )}
                          {canUpdateFile && (
                            <label className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100 cursor-pointer whitespace-nowrap">
                              <FileUp className="w-3 h-3" />
                              <span>
                                {uploadingId === `${inv.id}_supporting`
                                  ? 'Uploading...'
                                  : inv.supportingDocUrl
                                  ? 'Update Support'
                                  : '+ Support Doc'}
                              </span>
                              <input
                                type="file"
                                accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv"
                                disabled={uploadingId !== null}
                                onChange={(e) => {
                                  const picked = e.target.files?.[0] || null;
                                  e.target.value = '';
                                  void handleReplaceInvoiceFile(inv.id, 'supporting', picked);
                                }}
                                className="hidden"
                              />
                            </label>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusTag status={inv.verificationStatus} />
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{inv.buyerVerificationRemarks || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Submit Vendor Invoice">
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Linked PO Number *</label>
            <select
              value={poId}
              onChange={(e) => {
                const nextPo = eligiblePos.find((p) => p.id === e.target.value);
                setPoId(e.target.value);
                setDispatchId('');
                if (nextPo) setInvoiceAmount(nextPo.totalAmount);
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              required
            >
              <option value="">Select PO...</option>
              {eligiblePos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.poNumber} ({formatCurrency(p.totalAmount, p.currency)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Linked Dispatch (Optional)</label>
            <select
              value={dispatchId}
              onChange={(e) => setDispatchId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
            >
              <option value="">PO-level / All dispatches</option>
              {poDispatches.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.dispatchNumber} ({d.dispatchQty} units)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Invoice Number *</label>
            <input
              type="text"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Invoice Date *</label>
            <input
              type="date"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Base Invoice Amount *</label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={invoiceAmount}
              onChange={(e) => setInvoiceAmount(Number(e.target.value))}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Tax Rate (%)</label>
            <input
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={taxRate}
              onChange={(e) => setTaxRate(Number(e.target.value))}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Tax Details</label>
            <input
              type="text"
              value={taxDetails}
              onChange={(e) => setTaxDetails(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Invoice File (PDF / Image)</label>
            <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-md bg-slate-50 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-blue-700 shrink-0" />
              <span className="truncate">{file ? file.name : 'Attach Invoice PDF'}</span>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Supporting Document (Optional)</label>
            <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-md bg-slate-50 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              <span className="truncate">{supportingFile ? supportingFile.name : 'Attach E-Way Bill / POD / Packing List'}</span>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv"
                onChange={(e) => setSupportingFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Supporting Document Notes</label>
            <input
              type="text"
              value={supportingDocNotes}
              onChange={(e) => setSupportingDocNotes(e.target.value)}
              placeholder="e.g. Signed POD / E-way bill reference..."
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div className="sm:col-span-2 bg-slate-50 border border-slate-200 rounded p-3 flex items-center justify-between">
            <span>Calculated Tax: {taxAmount.toFixed(2)}</span>
            <span className="font-semibold text-slate-900 font-mono-tabular">
              Total Invoice Amount: {totalAmount.toFixed(2)}
            </span>
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
            >
              {saving ? 'Uploading...' : 'Submit Invoice'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
