import { DeliveryStatus, DispatchStatus, PoItem, PoStatus } from '../types/procurement';

export const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;

export function generateDocId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'doc';
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${cleanPrefix}_${ts}_${rand}`;
}

export function clampStr(val: string | undefined | null, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

export function isValidEntityId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && ID_PATTERN.test(id);
}

export function computePendingDispatch(orderedQty: number, dispatchedQty: number): number {
  return Math.max(0, Number((orderedQty - dispatchedQty).toFixed(4)));
}

export function computePendingReceipt(dispatchedQty: number, receivedQty: number): number {
  return Math.max(0, Number((dispatchedQty - receivedQty).toFixed(4)));
}

export function deriveItemDeliveryStatus(
  orderedQty: number,
  dispatchedQty: number,
  receivedQty: number,
  expectedDeliveryDate?: string,
  isCancelled?: boolean,
  isCompleted?: boolean
): DeliveryStatus {
  if (isCancelled) return 'Cancelled';
  if (isCompleted && receivedQty >= orderedQty) return 'Completed';
  if (receivedQty >= orderedQty && orderedQty > 0) return 'Fully received';
  if (receivedQty > 0 && receivedQty < orderedQty) return 'Partially received';
  if (dispatchedQty >= orderedQty && orderedQty > 0) return 'Fully dispatched';
  if (dispatchedQty > 0 && dispatchedQty < orderedQty) return 'Partially dispatched';
  if (expectedDeliveryDate) {
    const today = new Date().toISOString().slice(0, 10);
    if (expectedDeliveryDate < today && receivedQty < orderedQty) {
      return 'Overdue';
    }
  }
  return 'Not dispatched';
}

export function derivePoDeliveryStatus(
  items: Pick<PoItem, 'orderedQty' | 'dispatchedQty' | 'receivedQty'>[],
  expectedDeliveryDate: string,
  poStatus: PoStatus,
  completionVerified: boolean
): DeliveryStatus {
  if (poStatus === 'Cancelled') return 'Cancelled';
  const totalOrdered = items.reduce((s, i) => s + i.orderedQty, 0);
  const totalDispatched = items.reduce((s, i) => s + i.dispatchedQty, 0);
  const totalReceived = items.reduce((s, i) => s + i.receivedQty, 0);

  if (completionVerified && totalOrdered > 0 && totalReceived >= totalOrdered) {
    return 'Completed';
  }
  if (totalOrdered > 0 && totalReceived >= totalOrdered) {
    return 'Fully received';
  }
  if (totalReceived > 0) {
    return 'Partially received';
  }
  if (totalOrdered > 0 && totalDispatched >= totalOrdered) {
    return 'Fully dispatched';
  }
  if (totalDispatched > 0) {
    return 'Partially dispatched';
  }
  const today = new Date().toISOString().slice(0, 10);
  if (expectedDeliveryDate && expectedDeliveryDate < today) {
    return 'Overdue';
  }
  return 'Not dispatched';
}

export function generateUniquePoRecordId(): string {
  return generateDocId('po');
}

export function getMonthLabel(dateStr: string): string {
  if (!dateStr || dateStr.length < 7) return '';
  const d = new Date(`${dateStr.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr.slice(0, 7);
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function getISOWeek(dateStr: string): number {
  const d = new Date(`${dateStr.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return 1;
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
}

export function calculateMonthAndWeek(dateStr: string): { month: string; weekNumber: number } {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
    return { month: '', weekNumber: 1 };
  }
  return {
    month: getMonthLabel(dateStr),
    weekNumber: getISOWeek(dateStr),
  };
}

export interface PoEditConstraintLine {
  id?: string;
  materialCode: string;
  shortText: string;
  orderedQty: number;
}

export function validatePoEditConstraints(
  existingPo: {
    poStatus: PoStatus;
    poNumber: string;
    plantId: string;
    vendorId: string;
    totalDispatchedQty: number;
  },
  existingItems: Pick<PoItem, 'id' | 'materialCode' | 'dispatchedQty'>[],
  next: {
    poNumber: string;
    plantId: string;
    vendorId: string;
    items: PoEditConstraintLine[];
  }
): void {
  if (existingPo.poStatus === 'Completed' || existingPo.poStatus === 'Cancelled') {
    throw new Error(`Cannot edit a ${existingPo.poStatus.toLowerCase()} purchase order.`);
  }
  if (!next.poNumber.trim() || next.poNumber.trim().length < 2) {
    throw new Error('Purchasing Document / PO Number must be at least 2 characters.');
  }
  if (existingPo.poStatus !== 'Draft' && next.poNumber.trim() !== existingPo.poNumber) {
    throw new Error('PO Number cannot be changed after the purchase order has been issued.');
  }
  if (next.items.length === 0) {
    throw new Error('At least one material line item is required.');
  }
  if (
    next.items.some(
      (l) => !l.materialCode.trim() || !l.shortText.trim() || !Number.isFinite(l.orderedQty) || l.orderedQty <= 0
    )
  ) {
    throw new Error('Every line item requires Material Code, Short Text, and Ordered Qty > 0.');
  }

  if (existingPo.totalDispatchedQty > 0) {
    if (next.plantId !== existingPo.plantId) {
      throw new Error('Purchasing Plant cannot be changed after dispatches have started.');
    }
    if (next.vendorId !== existingPo.vendorId) {
      throw new Error('Assigned Vendor cannot be changed after dispatches have started.');
    }
    const nextById = new Map(next.items.filter((i) => i.id).map((i) => [i.id!, i]));
    for (const oldItem of existingItems) {
      const updated = nextById.get(oldItem.id);
      if (oldItem.dispatchedQty > 0) {
        if (!updated) {
          throw new Error(
            `Line item ${oldItem.materialCode} has already dispatched ${oldItem.dispatchedQty} units and cannot be removed.`
          );
        }
        if (updated.orderedQty < oldItem.dispatchedQty) {
          throw new Error(
            `Ordered Qty for ${oldItem.materialCode} cannot be less than dispatched qty (${oldItem.dispatchedQty}).`
          );
        }
      }
    }
  }
}

export function formatCurrency(amount: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount || 0);
  } catch {
    return `${currency || 'USD'} ${(amount || 0).toFixed(2)}`;
  }
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n || 0);
}

export function formatTimestamp(ts: unknown): string {
  if (!ts) return '—';
  if (typeof ts === 'string') return ts.slice(0, 16).replace('T', ' ');
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    const d = (ts as { toDate: () => Date }).toDate();
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
  return '—';
}

export function isOverdueDate(dateStr: string | undefined, status: DeliveryStatus | PoStatus): boolean {
  if (!dateStr) return false;
  if (status === 'Completed' || status === 'Cancelled' || status === 'Fully received') return false;
  const today = new Date().toISOString().slice(0, 10);
  return dateStr < today;
}

export const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;
export const ALLOWED_ATTACHMENT_EXTENSIONS = [
  'pdf',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'csv',
];

export function validateAttachmentFile(file: { name: string; size: number }): void {
  if (!file || !file.name?.trim()) {
    throw new Error('Please choose a valid file to upload.');
  }
  if (file.size <= 0) {
    throw new Error(`File "${file.name}" is empty.`);
  }
  if (file.size >= MAX_ATTACHMENT_BYTES) {
    throw new Error(`File "${file.name}" exceeds the 15 MB upload limit.`);
  }
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (!ALLOWED_ATTACHMENT_EXTENSIONS.includes(ext)) {
    throw new Error(
      `Unsupported file format ".${ext || 'unknown'}". Allowed formats: PDF, PNG, JPG, WEBP, DOC/DOCX, XLS/XLSX, CSV.`
    );
  }
}

export interface ValidatedDispatchComputation {
  nextItemDispatched: number;
  nextPendingDispatch: number;
  nextPendingReceipt: number;
  nextItemStatus: DeliveryStatus;
  nextPoDispatched: number;
  nextPoDeliveryStatus: DeliveryStatus;
}

export function validateDispatchInput(
  po: {
    id: string;
    poStatus: PoStatus;
    totalOrderedQty: number;
    totalDispatchedQty: number;
    totalReceivedQty: number;
    expectedDeliveryDate: string;
    completionVerified: boolean;
  },
  poItem: Pick<
    PoItem,
    'id' | 'poId' | 'uom' | 'orderedQty' | 'dispatchedQty' | 'receivedQty' | 'expectedDeliveryDate'
  >,
  input: {
    dispatchNumber: string;
    dispatchDate: string;
    dispatchQty: number;
    transporterName: string;
    expectedArrivalDate?: string;
  }
): ValidatedDispatchComputation {
  if (po.poStatus === 'Draft' || po.poStatus === 'Cancelled' || po.poStatus === 'Completed') {
    throw new Error(`Dispatches cannot be added to a ${po.poStatus.toLowerCase()} purchase order.`);
  }
  if (poItem.poId !== po.id) {
    throw new Error('Selected PO line item does not belong to the referenced purchase order.');
  }
  if (!input.dispatchNumber || input.dispatchNumber.trim().length < 2) {
    throw new Error('Dispatch number must be at least 2 characters.');
  }
  if (!input.dispatchDate || !input.dispatchDate.trim()) {
    throw new Error('Dispatch date is required.');
  }
  if (!input.transporterName || !input.transporterName.trim()) {
    throw new Error('Transporter name is required.');
  }
  if (input.expectedArrivalDate && input.expectedArrivalDate.trim() && input.expectedArrivalDate < input.dispatchDate) {
    throw new Error('Expected arrival date cannot be earlier than the dispatch date.');
  }

  const qty = Number(input.dispatchQty);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Dispatch quantity must be greater than 0.');
  }

  const pendingDispatch = computePendingDispatch(poItem.orderedQty, poItem.dispatchedQty);
  const nextItemDispatched = Number((poItem.dispatchedQty + qty).toFixed(4));
  if (nextItemDispatched > Number(poItem.orderedQty.toFixed(4)) + 0.0001) {
    throw new Error(
      `Dispatch quantity (${qty}) exceeds pending dispatch limit (${pendingDispatch} ${poItem.uom}).`
    );
  }

  const clampedItemDispatched = Math.min(poItem.orderedQty, nextItemDispatched);
  const nextPendingDispatch = computePendingDispatch(poItem.orderedQty, clampedItemDispatched);
  const nextPendingReceipt = computePendingReceipt(clampedItemDispatched, poItem.receivedQty);
  const nextItemStatus = deriveItemDeliveryStatus(
    poItem.orderedQty,
    clampedItemDispatched,
    poItem.receivedQty,
    poItem.expectedDeliveryDate
  );

  const nextPoDispatched = Math.min(
    po.totalOrderedQty,
    Number((po.totalDispatchedQty + qty).toFixed(4))
  );
  const nextPoDeliveryStatus = derivePoDeliveryStatus(
    [{ orderedQty: po.totalOrderedQty, dispatchedQty: nextPoDispatched, receivedQty: po.totalReceivedQty }],
    po.expectedDeliveryDate,
    po.poStatus,
    po.completionVerified
  );

  return {
    nextItemDispatched: clampedItemDispatched,
    nextPendingDispatch,
    nextPendingReceipt,
    nextItemStatus,
    nextPoDispatched,
    nextPoDeliveryStatus,
  };
}

export interface ValidatedGoodsReceiptComputation {
  nextDispReceived: number;
  nextDispStatus: DispatchStatus;
  nextItemReceived: number;
  nextPendingReceipt: number;
  nextAdjustmentQty: number;
  nextItemStatus: DeliveryStatus;
  nextPoReceived: number;
  nextPoDeliveryStatus: DeliveryStatus;
}

export function validateGoodsReceiptInput(
  po: {
    id: string;
    poStatus: PoStatus;
    totalOrderedQty: number;
    totalDispatchedQty: number;
    totalReceivedQty: number;
    expectedDeliveryDate: string;
    completionVerified: boolean;
  },
  poItem: Pick<
    PoItem,
    | 'id'
    | 'poId'
    | 'uom'
    | 'orderedQty'
    | 'dispatchedQty'
    | 'receivedQty'
    | 'expectedDeliveryDate'
    | 'buyerAdjustmentQty'
  >,
  dispatch: {
    id: string;
    poId: string;
    poItemId: string;
    dispatchNumber: string;
    dispatchQty: number;
    receivedQty: number;
    dispatchStatus: DispatchStatus;
  },
  input: {
    receiptNumber: string;
    receiptDate: string;
    receivedQty: number;
    acceptedQty: number;
    rejectedQty: number;
    isBuyerAdjustment?: boolean;
    adjustmentReason?: string;
  }
): ValidatedGoodsReceiptComputation {
  if (po.poStatus === 'Draft' || po.poStatus === 'Cancelled' || po.poStatus === 'Completed') {
    throw new Error(`Goods receipts cannot be recorded for a ${po.poStatus.toLowerCase()} purchase order.`);
  }
  if (dispatch.dispatchStatus === 'Cancelled') {
    throw new Error(`Cannot record receipt against cancelled dispatch ${dispatch.dispatchNumber}.`);
  }
  if (dispatch.poId !== po.id || dispatch.poItemId !== poItem.id || poItem.poId !== po.id) {
    throw new Error('Dispatch, PO line item, and purchase order references do not match.');
  }
  if (!input.receiptNumber || input.receiptNumber.trim().length < 2) {
    throw new Error('GRN / Receipt number must be at least 2 characters.');
  }
  if (!input.receiptDate || !input.receiptDate.trim()) {
    throw new Error('Receipt date is required.');
  }

  const qty = Number(input.receivedQty);
  const accepted = Number(input.acceptedQty);
  const rejected = Number(input.rejectedQty);

  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Received quantity must be greater than 0.');
  }
  if (!Number.isFinite(accepted) || accepted < 0 || !Number.isFinite(rejected) || rejected < 0) {
    throw new Error('Accepted and rejected quantities cannot be negative.');
  }
  if (Math.abs(accepted + rejected - qty) > 0.001) {
    throw new Error(
      `Accepted (${accepted}) + Rejected (${rejected}) quantities must equal Received quantity (${qty}).`
    );
  }

  const isAdjustment = Boolean(input.isBuyerAdjustment);
  if (isAdjustment && !input.adjustmentReason?.trim()) {
    throw new Error('Buyer adjustment reason is required when recording an excess receipt adjustment.');
  }

  const pendingForDispatch = computePendingReceipt(dispatch.dispatchQty, dispatch.receivedQty);
  const nextDispReceivedRaw = Number((dispatch.receivedQty + qty).toFixed(4));
  if (!isAdjustment && nextDispReceivedRaw > Number(dispatch.dispatchQty.toFixed(4)) + 0.0001) {
    throw new Error(
      `Received quantity (${qty}) exceeds pending receipt for dispatch ${dispatch.dispatchNumber} (${pendingForDispatch} ${poItem.uom}).`
    );
  }

  const nextItemReceived = Number((poItem.receivedQty + qty).toFixed(4));
  const adjustmentDelta = Math.max(0, Number((nextItemReceived - poItem.dispatchedQty).toFixed(4)));
  const nextAdjustmentQty = isAdjustment
    ? Math.max(poItem.buyerAdjustmentQty || 0, adjustmentDelta)
    : poItem.buyerAdjustmentQty || 0;

  if (!isAdjustment && nextItemReceived > Number(poItem.dispatchedQty.toFixed(4)) + (poItem.buyerAdjustmentQty || 0) + 0.0001) {
    throw new Error('Received quantity cannot exceed dispatched quantity without an authorized buyer adjustment.');
  }

  const nextPendingReceipt = computePendingReceipt(poItem.dispatchedQty, nextItemReceived);
  const nextItemStatus = deriveItemDeliveryStatus(
    poItem.orderedQty,
    poItem.dispatchedQty,
    nextItemReceived,
    poItem.expectedDeliveryDate
  );

  const nextPoReceived = Number((po.totalReceivedQty + qty).toFixed(4));
  const nextPoDeliveryStatus = derivePoDeliveryStatus(
    [{ orderedQty: po.totalOrderedQty, dispatchedQty: po.totalDispatchedQty, receivedQty: nextPoReceived }],
    po.expectedDeliveryDate,
    po.poStatus,
    po.completionVerified
  );

  const nextDispReceived = Math.min(dispatch.dispatchQty, nextDispReceivedRaw);
  const nextDispStatus: DispatchStatus =
    nextDispReceivedRaw >= dispatch.dispatchQty ? 'Fully Received' : 'Partially Received';

  return {
    nextDispReceived,
    nextDispStatus,
    nextItemReceived,
    nextPendingReceipt,
    nextAdjustmentQty,
    nextItemStatus,
    nextPoReceived,
    nextPoDeliveryStatus,
  };
}

export function validateInvoiceInput(
  po: { id: string; poStatus: PoStatus },
  input: {
    invoiceNumber: string;
    invoiceDate: string;
    invoiceAmount: number;
    taxRate: number;
    taxAmount: number;
  }
): { totalInvoiceAmount: number } {
  if (po.poStatus === 'Draft' || po.poStatus === 'Cancelled') {
    throw new Error(`Invoices cannot be submitted for a ${po.poStatus.toLowerCase()} purchase order.`);
  }
  if (!input.invoiceNumber || input.invoiceNumber.trim().length < 2) {
    throw new Error('Invoice number must be at least 2 characters.');
  }
  if (!input.invoiceDate || !input.invoiceDate.trim()) {
    throw new Error('Invoice date is required.');
  }
  const base = Number(input.invoiceAmount);
  const taxRate = Number(input.taxRate || 0);
  const taxAmt = Number(input.taxAmount || 0);
  if (!Number.isFinite(base) || base < 0) {
    throw new Error('Base invoice amount must be 0 or greater.');
  }
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
    throw new Error('Tax rate must be between 0% and 100%.');
  }
  if (!Number.isFinite(taxAmt) || taxAmt < 0) {
    throw new Error('Tax amount cannot be negative.');
  }
  if (base === 0 && taxAmt === 0) {
    throw new Error('Total invoice amount must be greater than 0.');
  }
  return {
    totalInvoiceAmount: Number((base + taxAmt).toFixed(2)),
  };
}

