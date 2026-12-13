import { ProcurementDataState } from '../hooks/useProcurementData';
import {
  DeliveryStatus,
  InvoiceVerificationStatus,
  PoStatus,
  UserProfile,
  VendorConfirmationStatus,
} from '../types/procurement';
import { computePendingDispatch, computePendingReceipt, getMonthLabel, isOverdueDate } from './validation';

export interface ReportFilterOptions {
  plantId?: string;
  vendorId?: string;
  monthKey?: string;
  poStatus?: string;
  verificationStatus?: string;
  search?: string;
}

export interface VendorReportRow {
  vendorId: string;
  vendorCode: string;
  vendorName: string;
  email: string;
  totalPos: number;
  openPos: number;
  completedPos: number;
  overduePos: number;
  orderedQty: number;
  dispatchedQty: number;
  receivedQty: number;
  pendingDispatchQty: number;
  pendingReceiptQty: number;
  fulfillmentPct: number;
  poValue: number;
  invoicedValue: number;
  approvedInvoiceValue: number;
  currency: string;
}

export interface PlantReportRow {
  plantId: string;
  plantCode: string;
  plantName: string;
  totalPos: number;
  openPos: number;
  completedPos: number;
  overduePos: number;
  orderedQty: number;
  dispatchedQty: number;
  receivedQty: number;
  pendingDispatchQty: number;
  pendingReceiptQty: number;
  fulfillmentPct: number;
  poSpend: number;
  invoicedSpend: number;
  currency: string;
}

export interface MonthReportRow {
  monthKey: string;
  monthLabel: string;
  poCount: number;
  orderedQty: number;
  dispatchedQty: number;
  receivedQty: number;
  poAmount: number;
  dispatchCount: number;
  grnCount: number;
  invoiceCount: number;
  invoicedAmount: number;
  approvedInvoiceAmount: number;
  currency: string;
}

export interface PoReportRow {
  poId: string;
  poNumber: string;
  poCreationDate: string;
  expectedDeliveryDate: string;
  month: string;
  weekNumber: number;
  plantCode: string;
  plantName: string;
  vendorCode: string;
  vendorName: string;
  poStatus: PoStatus;
  vendorConfirmationStatus: VendorConfirmationStatus;
  deliveryStatus: DeliveryStatus;
  orderedQty: number;
  dispatchedQty: number;
  receivedQty: number;
  pendingDispatchQty: number;
  pendingReceiptQty: number;
  poAmount: number;
  invoicedAmount: number;
  invoiceCount: number;
  currency: string;
}

export interface DeliveryReportRow {
  itemId: string;
  poId: string;
  poNumber: string;
  lineNumber: number;
  materialCode: string;
  shortText: string;
  sp: string;
  size: string;
  pattern: string;
  plantCode: string;
  vendorName: string;
  expectedDeliveryDate: string;
  orderedQty: number;
  dispatchedQty: number;
  receivedQty: number;
  pendingDispatchQty: number;
  pendingReceiptQty: number;
  dispatchCount: number;
  grnCount: number;
  deliveryStatus: DeliveryStatus;
  uom: string;
}

export interface InvoiceReportRow {
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  submissionDate: string;
  poId: string;
  poNumber: string;
  dispatchNumber: string;
  plantId: string;
  plantCode: string;
  plantName: string;
  vendorId: string;
  vendorCode: string;
  vendorName: string;
  invoiceAmount: number;
  taxRate: number;
  taxAmount: number;
  totalInvoiceAmount: number;
  currency: string;
  taxDetails: string;
  verificationStatus: InvoiceVerificationStatus;
  hasInvoiceFile: boolean;
  hasSupportingDoc: boolean;
  buyerVerificationRemarks: string;
}

export interface ScopedReportBundle {
  role: UserProfile['role'];
  scopeLabel: string;
  canViewVendorComparison: boolean;
  allowedPlantIds: string[];
  availableMonths: { key: string; label: string }[];
  vendorRows: VendorReportRow[];
  plantRows: PlantReportRow[];
  monthRows: MonthReportRow[];
  poRows: PoReportRow[];
  deliveryRows: DeliveryReportRow[];
  invoiceRows: InvoiceReportRow[];
  scopedPosCount: number;
  scopedItemsCount: number;
  scopedInvoicesCount: number;
}

export function scopeProcurementDataForUser(
  user: UserProfile,
  data: ProcurementDataState
): ProcurementDataState & {
  scopeLabel: string;
  canViewVendorComparison: boolean;
  allowedPlantIds: string[];
} {
  if (user.status !== 'active' || user.role === 'pending') {
    return {
      ...data,
      companies: [],
      plants: [],
      vendors: [],
      materials: [],
      purchaseOrders: [],
      poItems: [],
      dispatches: [],
      goodsReceipts: [],
      invoices: [],
      scopeLabel: 'Restricted (Inactive Account)',
      canViewVendorComparison: false,
      allowedPlantIds: [],
    };
  }

  if (user.role === 'super_admin') {
    return {
      ...data,
      scopeLabel: 'Super Admin — Global Organization Scope',
      canViewVendorComparison: true,
      allowedPlantIds: data.plants.map((p) => p.id),
    };
  }

  if (user.role === 'vendor') {
    const allowedPos = data.purchaseOrders.filter(
      (p) => p.companyId === user.companyId && p.vendorId === user.vendorId && p.poStatus !== 'Draft'
    );
    const allowedPoIds = new Set(allowedPos.map((p) => p.id));
    const allowedItems = data.poItems.filter(
      (i) => i.companyId === user.companyId && i.vendorId === user.vendorId && allowedPoIds.has(i.poId)
    );
    const allowedDispatches = data.dispatches.filter(
      (d) => d.companyId === user.companyId && d.vendorId === user.vendorId && allowedPoIds.has(d.poId)
    );
    const allowedGrns = data.goodsReceipts.filter(
      (g) => g.companyId === user.companyId && g.vendorId === user.vendorId && allowedPoIds.has(g.poId)
    );
    const allowedInvoices = data.invoices.filter(
      (inv) => inv.companyId === user.companyId && inv.vendorId === user.vendorId && allowedPoIds.has(inv.poId)
    );
    const plantIdsFromPos = new Set(allowedPos.map((p) => p.plantId));
    const allowedPlants = data.plants.filter(
      (pl) => pl.companyId === user.companyId && plantIdsFromPos.has(pl.id)
    );
    const ownVendor = data.vendors.filter(
      (v) => v.companyId === user.companyId && v.id === user.vendorId
    );
    return {
      ...data,
      companies: data.companies.filter((c) => c.id === user.companyId),
      plants: allowedPlants,
      vendors: ownVendor,
      purchaseOrders: allowedPos,
      poItems: allowedItems,
      dispatches: allowedDispatches,
      goodsReceipts: allowedGrns,
      invoices: allowedInvoices,
      scopeLabel: `Vendor Scope — ${ownVendor[0]?.name || user.vendorId} Only (Draft & Other Vendors Excluded)`,
      canViewVendorComparison: false,
      allowedPlantIds: Array.from(plantIdsFromPos),
    };
  }

  // Buyer role: scoped by companyId and optional user.plantIds
  const assignedPlants = (user.plantIds || []).filter(Boolean);
  const plantSet = new Set(assignedPlants);
  const matchPlant = (companyId: string, plantId: string) =>
    companyId === user.companyId && (plantSet.size === 0 || plantSet.has(plantId));

  const scopedPlants = data.plants.filter((pl) => matchPlant(pl.companyId, pl.id));
  const scopedPos = data.purchaseOrders.filter((p) => matchPlant(p.companyId, p.plantId));
  const scopedItems = data.poItems.filter((it) => matchPlant(it.companyId, it.plantId));
  const scopedDispatches = data.dispatches.filter((d) => matchPlant(d.companyId, d.plantId));
  const scopedGrns = data.goodsReceipts.filter((g) => matchPlant(g.companyId, g.plantId));
  const scopedInvoices = data.invoices.filter((inv) => matchPlant(inv.companyId, inv.plantId));
  const scopedVendors = data.vendors.filter((v) => v.companyId === user.companyId);

  const scopeLabel =
    plantSet.size > 0
      ? `Plant-Scoped Buyer (${scopedPlants.map((p) => p.plantCode).join(', ') || `${plantSet.size} plant(s)`})`
      : 'Company-Wide Buyer Scope';

  return {
    ...data,
    companies: data.companies.filter((c) => c.id === user.companyId),
    plants: scopedPlants,
    vendors: scopedVendors,
    purchaseOrders: scopedPos,
    poItems: scopedItems,
    dispatches: scopedDispatches,
    goodsReceipts: scopedGrns,
    invoices: scopedInvoices,
    scopeLabel,
    canViewVendorComparison: true,
    allowedPlantIds: scopedPlants.map((p) => p.id),
  };
}

function getMonthKey(dateStr: string | undefined): string {
  if (!dateStr || dateStr.length < 7) return 'Unknown';
  const candidate = dateStr.slice(0, 7);
  return /^\d{4}-\d{2}$/.test(candidate) ? candidate : 'Unknown';
}

export function buildScopedReportBundle(
  user: UserProfile,
  rawData: ProcurementDataState,
  filters: ReportFilterOptions = {}
): ScopedReportBundle {
  const scoped = scopeProcurementDataForUser(user, rawData);
  const q = (filters.search || '').trim().toLowerCase();

  const poMap = new Map(scoped.purchaseOrders.map((p) => [p.id, p]));
  const plantMap = new Map(scoped.plants.map((pl) => [pl.id, pl]));
  const vendorMap = new Map(scoped.vendors.map((v) => [v.id, v]));

  // Available months collected across scoped POs & Invoices prior to month filter
  const monthKeysSet = new Set<string>();
  scoped.purchaseOrders.forEach((p) => {
    const mk = getMonthKey(p.poCreationDate || p.expectedDeliveryDate);
    if (mk !== 'Unknown') monthKeysSet.add(mk);
  });
  scoped.invoices.forEach((inv) => {
    const mk = getMonthKey(inv.invoiceDate);
    if (mk !== 'Unknown') monthKeysSet.add(mk);
  });
  const availableMonths = Array.from(monthKeysSet)
    .sort((a, b) => b.localeCompare(a))
    .map((key) => ({ key, label: getMonthLabel(`${key}-01`) }));

  // Filter POs
  const filteredPos = scoped.purchaseOrders.filter((po) => {
    if (filters.plantId && filters.plantId !== 'ALL' && po.plantId !== filters.plantId) return false;
    if (filters.vendorId && filters.vendorId !== 'ALL' && po.vendorId !== filters.vendorId) return false;
    if (filters.poStatus && filters.poStatus !== 'ALL' && po.poStatus !== filters.poStatus) return false;
    if (filters.monthKey && filters.monthKey !== 'ALL') {
      const poMonth = getMonthKey(po.poCreationDate || po.expectedDeliveryDate);
      if (poMonth !== filters.monthKey) return false;
    }
    if (q) {
      const matchesPo =
        po.poNumber.toLowerCase().includes(q) ||
        po.vendorName.toLowerCase().includes(q) ||
        po.vendorCode.toLowerCase().includes(q) ||
        po.plantCode.toLowerCase().includes(q) ||
        po.plantName.toLowerCase().includes(q);
      if (!matchesPo) return false;
    }
    return true;
  });

  const filteredPoIds = new Set(filteredPos.map((p) => p.id));

  // Filter items, dispatches, GRNs to match scoped & filtered POs (when PO-level filters are active)
  const hasPoFilter = Boolean(
    (filters.plantId && filters.plantId !== 'ALL') ||
      (filters.vendorId && filters.vendorId !== 'ALL') ||
      (filters.monthKey && filters.monthKey !== 'ALL') ||
      (filters.poStatus && filters.poStatus !== 'ALL') ||
      q
  );

  const filteredItems = scoped.poItems.filter((it) => {
    if (filters.plantId && filters.plantId !== 'ALL' && it.plantId !== filters.plantId) return false;
    if (filters.vendorId && filters.vendorId !== 'ALL' && it.vendorId !== filters.vendorId) return false;
    if (hasPoFilter && !filteredPoIds.has(it.poId)) {
      if (q) {
        return (
          it.materialCode.toLowerCase().includes(q) ||
          it.shortText.toLowerCase().includes(q) ||
          it.poNumber.toLowerCase().includes(q) ||
          (it.sp || '').toLowerCase().includes(q)
        );
      }
      return false;
    }
    return true;
  });

  const filteredDispatches = scoped.dispatches.filter((d) => {
    if (filters.plantId && filters.plantId !== 'ALL' && d.plantId !== filters.plantId) return false;
    if (filters.vendorId && filters.vendorId !== 'ALL' && d.vendorId !== filters.vendorId) return false;
    if (filters.monthKey && filters.monthKey !== 'ALL' && getMonthKey(d.dispatchDate) !== filters.monthKey) {
      return false;
    }
    if ((filters.poStatus && filters.poStatus !== 'ALL') && !filteredPoIds.has(d.poId)) return false;
    return true;
  });

  const filteredGrns = scoped.goodsReceipts.filter((g) => {
    if (filters.plantId && filters.plantId !== 'ALL' && g.plantId !== filters.plantId) return false;
    if (filters.vendorId && filters.vendorId !== 'ALL' && g.vendorId !== filters.vendorId) return false;
    if (filters.monthKey && filters.monthKey !== 'ALL' && getMonthKey(g.receiptDate) !== filters.monthKey) {
      return false;
    }
    if ((filters.poStatus && filters.poStatus !== 'ALL') && !filteredPoIds.has(g.poId)) return false;
    return true;
  });

  const filteredInvoices = scoped.invoices.filter((inv) => {
    if (filters.plantId && filters.plantId !== 'ALL' && inv.plantId !== filters.plantId) return false;
    if (filters.vendorId && filters.vendorId !== 'ALL' && inv.vendorId !== filters.vendorId) return false;
    if (
      filters.verificationStatus &&
      filters.verificationStatus !== 'ALL' &&
      inv.verificationStatus !== filters.verificationStatus
    ) {
      return false;
    }
    if (filters.monthKey && filters.monthKey !== 'ALL' && getMonthKey(inv.invoiceDate) !== filters.monthKey) {
      return false;
    }
    if (q) {
      const vnd = vendorMap.get(inv.vendorId);
      const pl = plantMap.get(inv.plantId);
      const hit =
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.poNumber.toLowerCase().includes(q) ||
        (inv.dispatchNumber || '').toLowerCase().includes(q) ||
        (vnd?.name || '').toLowerCase().includes(q) ||
        (pl?.plantCode || '').toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });

  // 1) Vendor-wise aggregation
  const vendorAgg = new Map<string, VendorReportRow>();
  filteredPos.forEach((po) => {
    const v = vendorMap.get(po.vendorId);
    const cur = vendorAgg.get(po.vendorId) || {
      vendorId: po.vendorId,
      vendorCode: po.vendorCode,
      vendorName: po.vendorName,
      email: v?.email || '',
      totalPos: 0,
      openPos: 0,
      completedPos: 0,
      overduePos: 0,
      orderedQty: 0,
      dispatchedQty: 0,
      receivedQty: 0,
      pendingDispatchQty: 0,
      pendingReceiptQty: 0,
      fulfillmentPct: 0,
      poValue: 0,
      invoicedValue: 0,
      approvedInvoiceValue: 0,
      currency: po.currency || 'USD',
    };
    cur.totalPos += 1;
    if (po.poStatus === 'Completed') cur.completedPos += 1;
    else if (po.poStatus !== 'Cancelled') cur.openPos += 1;
    if (po.deliveryStatus === 'Overdue' || isOverdueDate(po.expectedDeliveryDate, po.deliveryStatus)) {
      cur.overduePos += 1;
    }
    cur.orderedQty += po.totalOrderedQty;
    cur.dispatchedQty += po.totalDispatchedQty;
    cur.receivedQty += po.totalReceivedQty;
    cur.pendingDispatchQty += computePendingDispatch(po.totalOrderedQty, po.totalDispatchedQty);
    cur.pendingReceiptQty += computePendingReceipt(po.totalDispatchedQty, po.totalReceivedQty);
    cur.poValue = Number((cur.poValue + po.totalAmount).toFixed(2));
    vendorAgg.set(po.vendorId, cur);
  });

  filteredInvoices.forEach((inv) => {
    const po = poMap.get(inv.poId);
    const v = vendorMap.get(inv.vendorId);
    const cur = vendorAgg.get(inv.vendorId) || {
      vendorId: inv.vendorId,
      vendorCode: v?.vendorCode || po?.vendorCode || '',
      vendorName: v?.name || po?.vendorName || 'Vendor',
      email: v?.email || '',
      totalPos: 0,
      openPos: 0,
      completedPos: 0,
      overduePos: 0,
      orderedQty: 0,
      dispatchedQty: 0,
      receivedQty: 0,
      pendingDispatchQty: 0,
      pendingReceiptQty: 0,
      fulfillmentPct: 0,
      poValue: 0,
      invoicedValue: 0,
      approvedInvoiceValue: 0,
      currency: inv.currency || 'USD',
    };
    cur.invoicedValue = Number((cur.invoicedValue + inv.totalInvoiceAmount).toFixed(2));
    if (inv.verificationStatus === 'Verified' || inv.verificationStatus === 'Approved') {
      cur.approvedInvoiceValue = Number((cur.approvedInvoiceValue + inv.totalInvoiceAmount).toFixed(2));
    }
    vendorAgg.set(inv.vendorId, cur);
  });

  const vendorRows = Array.from(vendorAgg.values())
    .map((r) => ({
      ...r,
      fulfillmentPct: r.orderedQty > 0 ? Number(((r.receivedQty / r.orderedQty) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.poValue - a.poValue || a.vendorName.localeCompare(b.vendorName));

  // 2) Plant-wise aggregation
  const plantAgg = new Map<string, PlantReportRow>();
  filteredPos.forEach((po) => {
    const cur = plantAgg.get(po.plantId) || {
      plantId: po.plantId,
      plantCode: po.plantCode,
      plantName: po.plantName,
      totalPos: 0,
      openPos: 0,
      completedPos: 0,
      overduePos: 0,
      orderedQty: 0,
      dispatchedQty: 0,
      receivedQty: 0,
      pendingDispatchQty: 0,
      pendingReceiptQty: 0,
      fulfillmentPct: 0,
      poSpend: 0,
      invoicedSpend: 0,
      currency: po.currency || 'USD',
    };
    cur.totalPos += 1;
    if (po.poStatus === 'Completed') cur.completedPos += 1;
    else if (po.poStatus !== 'Cancelled') cur.openPos += 1;
    if (po.deliveryStatus === 'Overdue' || isOverdueDate(po.expectedDeliveryDate, po.deliveryStatus)) {
      cur.overduePos += 1;
    }
    cur.orderedQty += po.totalOrderedQty;
    cur.dispatchedQty += po.totalDispatchedQty;
    cur.receivedQty += po.totalReceivedQty;
    cur.pendingDispatchQty += computePendingDispatch(po.totalOrderedQty, po.totalDispatchedQty);
    cur.pendingReceiptQty += computePendingReceipt(po.totalDispatchedQty, po.totalReceivedQty);
    cur.poSpend = Number((cur.poSpend + po.totalAmount).toFixed(2));
    plantAgg.set(po.plantId, cur);
  });

  filteredInvoices.forEach((inv) => {
    const pl = plantMap.get(inv.plantId);
    const po = poMap.get(inv.poId);
    const cur = plantAgg.get(inv.plantId) || {
      plantId: inv.plantId,
      plantCode: pl?.plantCode || po?.plantCode || '',
      plantName: pl?.name || po?.plantName || 'Plant',
      totalPos: 0,
      openPos: 0,
      completedPos: 0,
      overduePos: 0,
      orderedQty: 0,
      dispatchedQty: 0,
      receivedQty: 0,
      pendingDispatchQty: 0,
      pendingReceiptQty: 0,
      fulfillmentPct: 0,
      poSpend: 0,
      invoicedSpend: 0,
      currency: inv.currency || 'USD',
    };
    cur.invoicedSpend = Number((cur.invoicedSpend + inv.totalInvoiceAmount).toFixed(2));
    plantAgg.set(inv.plantId, cur);
  });

  const plantRows = Array.from(plantAgg.values())
    .map((r) => ({
      ...r,
      fulfillmentPct: r.orderedQty > 0 ? Number(((r.receivedQty / r.orderedQty) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.poSpend - a.poSpend || a.plantCode.localeCompare(b.plantCode));

  // 3) Month-wise aggregation
  const monthAgg = new Map<string, MonthReportRow>();
  const ensureMonth = (key: string, currency = 'USD'): MonthReportRow => {
    const existing = monthAgg.get(key);
    if (existing) return existing;
    const row: MonthReportRow = {
      monthKey: key,
      monthLabel: key === 'Unknown' ? 'Unscheduled' : getMonthLabel(`${key}-01`),
      poCount: 0,
      orderedQty: 0,
      dispatchedQty: 0,
      receivedQty: 0,
      poAmount: 0,
      dispatchCount: 0,
      grnCount: 0,
      invoiceCount: 0,
      invoicedAmount: 0,
      approvedInvoiceAmount: 0,
      currency,
    };
    monthAgg.set(key, row);
    return row;
  };

  filteredPos.forEach((po) => {
    const mk = getMonthKey(po.poCreationDate || po.expectedDeliveryDate);
    const row = ensureMonth(mk, po.currency || 'USD');
    row.poCount += 1;
    row.orderedQty += po.totalOrderedQty;
    row.dispatchedQty += po.totalDispatchedQty;
    row.receivedQty += po.totalReceivedQty;
    row.poAmount = Number((row.poAmount + po.totalAmount).toFixed(2));
  });

  filteredDispatches.forEach((d) => {
    const mk = getMonthKey(d.dispatchDate);
    const row = ensureMonth(mk);
    row.dispatchCount += 1;
  });

  filteredGrns.forEach((g) => {
    const mk = getMonthKey(g.receiptDate);
    const row = ensureMonth(mk);
    row.grnCount += 1;
  });

  filteredInvoices.forEach((inv) => {
    const mk = getMonthKey(inv.invoiceDate);
    const row = ensureMonth(mk, inv.currency || 'USD');
    row.invoiceCount += 1;
    row.invoicedAmount = Number((row.invoicedAmount + inv.totalInvoiceAmount).toFixed(2));
    if (inv.verificationStatus === 'Verified' || inv.verificationStatus === 'Approved') {
      row.approvedInvoiceAmount = Number((row.approvedInvoiceAmount + inv.totalInvoiceAmount).toFixed(2));
    }
  });

  const monthRows = Array.from(monthAgg.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));

  // 4) PO-wise aggregation
  const invoiceStatsByPo = new Map<string, { count: number; total: number }>();
  scoped.invoices.forEach((inv) => {
    const cur = invoiceStatsByPo.get(inv.poId) || { count: 0, total: 0 };
    cur.count += 1;
    cur.total = Number((cur.total + inv.totalInvoiceAmount).toFixed(2));
    invoiceStatsByPo.set(inv.poId, cur);
  });

  const poRows: PoReportRow[] = filteredPos
    .map((po) => {
      const invStats = invoiceStatsByPo.get(po.id) || { count: 0, total: 0 };
      return {
        poId: po.id,
        poNumber: po.poNumber,
        poCreationDate: po.poCreationDate,
        expectedDeliveryDate: po.expectedDeliveryDate,
        month: po.month || getMonthLabel(po.expectedDeliveryDate),
        weekNumber: po.weekNumber || 0,
        plantCode: po.plantCode,
        plantName: po.plantName,
        vendorCode: po.vendorCode,
        vendorName: po.vendorName,
        poStatus: po.poStatus,
        vendorConfirmationStatus: po.vendorConfirmationStatus,
        deliveryStatus: po.deliveryStatus,
        orderedQty: po.totalOrderedQty,
        dispatchedQty: po.totalDispatchedQty,
        receivedQty: po.totalReceivedQty,
        pendingDispatchQty: computePendingDispatch(po.totalOrderedQty, po.totalDispatchedQty),
        pendingReceiptQty: computePendingReceipt(po.totalDispatchedQty, po.totalReceivedQty),
        poAmount: po.totalAmount,
        invoicedAmount: invStats.total,
        invoiceCount: invStats.count,
        currency: po.currency || 'USD',
      };
    })
    .sort((a, b) => b.poCreationDate.localeCompare(a.poCreationDate));

  // 5) Delivery-wise aggregation
  const dispCountByItem = new Map<string, number>();
  scoped.dispatches.forEach((d) => {
    if (d.dispatchStatus !== 'Cancelled') {
      dispCountByItem.set(d.poItemId, (dispCountByItem.get(d.poItemId) || 0) + 1);
    }
  });
  const grnCountByItem = new Map<string, number>();
  scoped.goodsReceipts.forEach((g) => {
    grnCountByItem.set(g.poItemId, (grnCountByItem.get(g.poItemId) || 0) + 1);
  });

  const deliveryRows: DeliveryReportRow[] = filteredItems
    .map((it) => {
      const po = poMap.get(it.poId);
      const pl = plantMap.get(it.plantId);
      const v = vendorMap.get(it.vendorId);
      return {
        itemId: it.id,
        poId: it.poId,
        poNumber: it.poNumber,
        lineNumber: it.lineNumber,
        materialCode: it.materialCode,
        shortText: it.shortText,
        sp: it.sp || '',
        size: it.size || '',
        pattern: it.pattern || '',
        plantCode: po?.plantCode || pl?.plantCode || '',
        vendorName: po?.vendorName || v?.name || '',
        expectedDeliveryDate: it.expectedDeliveryDate || po?.expectedDeliveryDate || '',
        orderedQty: it.orderedQty,
        dispatchedQty: it.dispatchedQty,
        receivedQty: it.receivedQty,
        pendingDispatchQty: it.pendingDispatchQty,
        pendingReceiptQty: it.pendingReceiptQty,
        dispatchCount: dispCountByItem.get(it.id) || 0,
        grnCount: grnCountByItem.get(it.id) || 0,
        deliveryStatus: it.deliveryStatus,
        uom: it.uom,
      };
    })
    .sort((a, b) => a.poNumber.localeCompare(b.poNumber) || a.lineNumber - b.lineNumber);

  // 6) Invoice Register
  const invoiceRows: InvoiceReportRow[] = filteredInvoices
    .map((inv) => {
      const po = poMap.get(inv.poId);
      const pl = plantMap.get(inv.plantId);
      const v = vendorMap.get(inv.vendorId);
      return {
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: inv.invoiceDate,
        submissionDate: inv.submissionDate,
        poId: inv.poId,
        poNumber: inv.poNumber,
        dispatchNumber: inv.dispatchNumber || 'PO-level',
        plantId: inv.plantId,
        plantCode: po?.plantCode || pl?.plantCode || '',
        plantName: po?.plantName || pl?.name || '',
        vendorId: inv.vendorId,
        vendorCode: po?.vendorCode || v?.vendorCode || '',
        vendorName: po?.vendorName || v?.name || '',
        invoiceAmount: inv.invoiceAmount,
        taxRate: inv.taxRate || 0,
        taxAmount: inv.taxAmount,
        totalInvoiceAmount: inv.totalInvoiceAmount,
        currency: inv.currency || 'USD',
        taxDetails: inv.taxDetails || '',
        verificationStatus: inv.verificationStatus,
        hasInvoiceFile: Boolean(inv.fileUrl),
        hasSupportingDoc: Boolean(inv.supportingDocUrl),
        buyerVerificationRemarks: inv.buyerVerificationRemarks || '',
      };
    })
    .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));

  return {
    role: user.role,
    scopeLabel: scoped.scopeLabel,
    canViewVendorComparison: scoped.canViewVendorComparison,
    allowedPlantIds: scoped.allowedPlantIds,
    availableMonths,
    vendorRows: scoped.canViewVendorComparison ? vendorRows : vendorRows.slice(0, 1),
    plantRows,
    monthRows,
    poRows,
    deliveryRows,
    invoiceRows,
    scopedPosCount: filteredPos.length,
    scopedItemsCount: filteredItems.length,
    scopedInvoicesCount: filteredInvoices.length,
  };
}
