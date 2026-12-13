import { ProcurementDataState } from '../hooks/useProcurementData';
import {
  DeliverySchedule,
  PurchaseOrder,
  PoItem,
  InvoiceRecord,
} from '../types/procurement';
import { computePendingDispatch, computePendingReceipt, isOverdueDate } from './validation';

export interface VendorAnalyticsRow {
  vendorId: string;
  vendorCode: string;
  vendorName: string;
  totalPos: number;
  openPos: number;
  completedPos: number;
  awaitingConfirmation: number;
  overduePos: number;
  orderedQty: number;
  dispatchedQty: number;
  receivedQty: number;
  pendingDispatchQty: number;
  pendingReceiptQty: number;
  committedSpend: number;
  currency: string;
  fulfillmentPct: number;
  pendingInvoices: number;
}

export interface PlantAnalyticsRow {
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
  pendingDeliveryQty: number;
  committedSpend: number;
  currency: string;
  receiptPct: number;
}

export interface MonthlyTrendRow {
  month: string;
  count: number;
  amount: number;
  orderedQty: number;
  receivedQty: number;
}

export interface MaterialGroupAnalyticsRow {
  group: string;
  itemCount: number;
  orderedQty: number;
  receivedQty: number;
  amount: number;
}

export interface CalendarDeliveryEvent {
  id: string;
  date: string;
  kind: 'po_due' | 'vendor_schedule';
  poId: string;
  poNumber: string;
  vendorName: string;
  plantCode: string;
  plannedQty: number;
  receivedQty: number;
  orderedQty: number;
  statusLabel: string;
  isOverdue: boolean;
  isCompleted: boolean;
  scheduleRemarks?: string;
}

export type ActivityCategory = 'confirmations' | 'dispatches' | 'invoices' | 'orders';

export interface RecentActivityItem {
  id: string;
  category: ActivityCategory;
  title: string;
  description: string;
  poId?: string;
  poNumber?: string;
  timestampMs: number;
  timestampLabel: string;
  actorLabel: string;
}

export interface BuyerDashboardMetrics {
  totalPos: number;
  openPos: number;
  awaitingConfirmation: number;
  pendingDeliveriesCount: number;
  pendingDispatchQty: number;
  pendingReceiptQty: number;
  overduePosCount: number;
  completedPos: number;
  totalCommittedSpend: number;
  primaryCurrency: string;
  pendingInvoicesCount: number;
  pendingAmendmentsCount: number;
  activeVendorsCount: number;
  activePlantsCount: number;
  vendorAnalytics: VendorAnalyticsRow[];
  plantAnalytics: PlantAnalyticsRow[];
  monthlyTrends: MonthlyTrendRow[];
  materialGroups: MaterialGroupAnalyticsRow[];
  calendarEventsByDate: Map<string, CalendarDeliveryEvent[]>;
  overduePos: PurchaseOrder[];
  upcomingPos: PurchaseOrder[];
  recentActivities: RecentActivityItem[];
}

export interface DashboardPoFilters {
  searchText: string;
  statusFilter: string;
  vendorFilter: string;
  plantFilter: string;
}

function toTimestampMsAndLabel(ts: unknown, fallbackDateStr?: string): { ms: number; label: string } {
  if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    const d = (ts as { toDate: () => Date }).toDate();
    return { ms: d.getTime(), label: d.toISOString().slice(0, 16).replace('T', ' ') };
  }
  if (typeof ts === 'string' && ts.trim()) {
    const parsed = Date.parse(ts);
    return {
      ms: Number.isNaN(parsed) ? 0 : parsed,
      label: ts.slice(0, 16).replace('T', ' '),
    };
  }
  if (typeof ts === 'number' && Number.isFinite(ts)) {
    const d = new Date(ts);
    return { ms: ts, label: d.toISOString().slice(0, 16).replace('T', ' ') };
  }
  if (fallbackDateStr) {
    const parsed = Date.parse(`${fallbackDateStr.slice(0, 10)}T00:00:00Z`);
    return {
      ms: Number.isNaN(parsed) ? 0 : parsed,
      label: fallbackDateStr.slice(0, 10),
    };
  }
  return { ms: 0, label: '—' };
}

export function isPoOverdue(po: PurchaseOrder, todayStr: string): boolean {
  if (po.poStatus === 'Completed' || po.poStatus === 'Cancelled') return false;
  if (po.deliveryStatus === 'Completed' || po.deliveryStatus === 'Fully received') return false;
  if (po.deliveryStatus === 'Overdue') return true;
  if (!po.expectedDeliveryDate) return false;
  return po.expectedDeliveryDate < todayStr;
}

export function isPoPendingDelivery(po: PurchaseOrder): boolean {
  if (po.poStatus === 'Cancelled' || po.poStatus === 'Completed') return false;
  if (po.deliveryStatus === 'Completed' || po.deliveryStatus === 'Fully received') return false;
  return po.totalOrderedQty > po.totalReceivedQty || po.deliveryStatus !== 'Not dispatched';
}

export function computeBuyerDashboardMetrics(
  data: ProcurementDataState,
  todayStr = new Date().toISOString().slice(0, 10)
): BuyerDashboardMetrics {
  const pos = data.purchaseOrders;
  const primaryCurrency =
    pos[0]?.currency || data.settings?.defaultCurrency || data.companies[0]?.currency || 'USD';

  const totalPos = pos.length;
  const openPos = pos.filter((p) => p.poStatus !== 'Completed' && p.poStatus !== 'Cancelled').length;
  const awaitingConfirmation = pos.filter(
    (p) => p.poStatus === 'Issued' && p.vendorConfirmationStatus === 'Pending confirmation'
  ).length;
  const completedPos = pos.filter((p) => p.poStatus === 'Completed').length;

  const overduePos = pos
    .filter((p) => isPoOverdue(p, todayStr))
    .sort((a, b) => a.expectedDeliveryDate.localeCompare(b.expectedDeliveryDate));

  const pendingDeliveriesPos = pos.filter(
    (p) =>
      p.poStatus !== 'Cancelled' &&
      p.poStatus !== 'Completed' &&
      p.deliveryStatus !== 'Completed' &&
      p.deliveryStatus !== 'Fully received' &&
      Math.max(0, p.totalOrderedQty - p.totalReceivedQty) > 0
  );

  const pendingDispatchQty = pos
    .filter((p) => p.poStatus !== 'Cancelled')
    .reduce((sum, p) => sum + computePendingDispatch(p.totalOrderedQty, p.totalDispatchedQty), 0);

  const pendingReceiptQty = pos
    .filter((p) => p.poStatus !== 'Cancelled')
    .reduce((sum, p) => sum + computePendingReceipt(p.totalDispatchedQty, p.totalReceivedQty), 0);

  const totalCommittedSpend = pos
    .filter((p) => p.poStatus !== 'Cancelled')
    .reduce((sum, p) => sum + (p.totalAmount || 0), 0);

  const pendingInvoicesCount = data.invoices.filter((i) => i.verificationStatus === 'Pending Verification').length;
  const pendingAmendmentsCount = data.amendmentRequests.filter((a) => a.status === 'Pending').length;
  const activeVendorsCount = data.vendors.filter((v) => v.status === 'active').length;
  const activePlantsCount = data.plants.filter((pl) => pl.status === 'active').length;

  // Vendor-wise analytics (seeded with active/known vendors + aggregated from POs & invoices)
  const vendorPendingInvoices = new Map<string, number>();
  data.invoices.forEach((inv) => {
    if (inv.verificationStatus === 'Pending Verification') {
      vendorPendingInvoices.set(inv.vendorId, (vendorPendingInvoices.get(inv.vendorId) || 0) + 1);
    }
  });

  const vendorMap = new Map<string, VendorAnalyticsRow>();
  data.vendors.forEach((v) => {
    vendorMap.set(v.id, {
      vendorId: v.id,
      vendorCode: v.vendorCode,
      vendorName: v.name,
      totalPos: 0,
      openPos: 0,
      completedPos: 0,
      awaitingConfirmation: 0,
      overduePos: 0,
      orderedQty: 0,
      dispatchedQty: 0,
      receivedQty: 0,
      pendingDispatchQty: 0,
      pendingReceiptQty: 0,
      committedSpend: 0,
      currency: primaryCurrency,
      fulfillmentPct: 0,
      pendingInvoices: vendorPendingInvoices.get(v.id) || 0,
    });
  });

  pos.forEach((p) => {
    const existing = vendorMap.get(p.vendorId) || {
      vendorId: p.vendorId,
      vendorCode: p.vendorCode,
      vendorName: p.vendorName,
      totalPos: 0,
      openPos: 0,
      completedPos: 0,
      awaitingConfirmation: 0,
      overduePos: 0,
      orderedQty: 0,
      dispatchedQty: 0,
      receivedQty: 0,
      pendingDispatchQty: 0,
      pendingReceiptQty: 0,
      committedSpend: 0,
      currency: p.currency || primaryCurrency,
      fulfillmentPct: 0,
      pendingInvoices: vendorPendingInvoices.get(p.vendorId) || 0,
    };

    existing.totalPos += 1;
    if (p.poStatus !== 'Completed' && p.poStatus !== 'Cancelled') existing.openPos += 1;
    if (p.poStatus === 'Completed') existing.completedPos += 1;
    if (p.poStatus === 'Issued' && p.vendorConfirmationStatus === 'Pending confirmation') {
      existing.awaitingConfirmation += 1;
    }
    if (isPoOverdue(p, todayStr)) existing.overduePos += 1;

    if (p.poStatus !== 'Cancelled') {
      existing.orderedQty += p.totalOrderedQty || 0;
      existing.dispatchedQty += p.totalDispatchedQty || 0;
      existing.receivedQty += p.totalReceivedQty || 0;
      existing.pendingDispatchQty += computePendingDispatch(p.totalOrderedQty, p.totalDispatchedQty);
      existing.pendingReceiptQty += computePendingReceipt(p.totalDispatchedQty, p.totalReceivedQty);
      existing.committedSpend += p.totalAmount || 0;
    }
    existing.currency = p.currency || existing.currency;
    existing.fulfillmentPct =
      existing.orderedQty > 0 ? Math.min(100, Math.round((existing.receivedQty / existing.orderedQty) * 100)) : 0;

    vendorMap.set(p.vendorId, existing);
  });

  const vendorAnalytics = Array.from(vendorMap.values())
    .filter((v) => v.totalPos > 0 || v.pendingInvoices > 0)
    .sort((a, b) => b.committedSpend - a.committedSpend || b.totalPos - a.totalPos);

  // Plant-wise analytics
  const plantMap = new Map<string, PlantAnalyticsRow>();
  data.plants.forEach((pl) => {
    plantMap.set(pl.id, {
      plantId: pl.id,
      plantCode: pl.plantCode,
      plantName: pl.name,
      totalPos: 0,
      openPos: 0,
      completedPos: 0,
      overduePos: 0,
      orderedQty: 0,
      dispatchedQty: 0,
      receivedQty: 0,
      pendingDeliveryQty: 0,
      committedSpend: 0,
      currency: primaryCurrency,
      receiptPct: 0,
    });
  });

  pos.forEach((p) => {
    const existing = plantMap.get(p.plantId) || {
      plantId: p.plantId,
      plantCode: p.plantCode,
      plantName: p.plantName,
      totalPos: 0,
      openPos: 0,
      completedPos: 0,
      overduePos: 0,
      orderedQty: 0,
      dispatchedQty: 0,
      receivedQty: 0,
      pendingDeliveryQty: 0,
      committedSpend: 0,
      currency: p.currency || primaryCurrency,
      receiptPct: 0,
    };

    existing.totalPos += 1;
    if (p.poStatus !== 'Completed' && p.poStatus !== 'Cancelled') existing.openPos += 1;
    if (p.poStatus === 'Completed') existing.completedPos += 1;
    if (isPoOverdue(p, todayStr)) existing.overduePos += 1;
    if (p.poStatus !== 'Cancelled') {
      existing.orderedQty += p.totalOrderedQty || 0;
      existing.dispatchedQty += p.totalDispatchedQty || 0;
      existing.receivedQty += p.totalReceivedQty || 0;
      existing.pendingDeliveryQty += Math.max(0, (p.totalOrderedQty || 0) - (p.totalReceivedQty || 0));
      existing.committedSpend += p.totalAmount || 0;
    }
    existing.currency = p.currency || existing.currency;
    existing.receiptPct =
      existing.orderedQty > 0 ? Math.min(100, Math.round((existing.receivedQty / existing.orderedQty) * 100)) : 0;

    plantMap.set(p.plantId, existing);
  });

  const plantAnalytics = Array.from(plantMap.values())
    .filter((pl) => pl.totalPos > 0)
    .sort((a, b) => b.committedSpend - a.committedSpend || b.totalPos - a.totalPos);

  // Monthly PO trends sorted chronologically by YYYY-MM
  const monthMap = new Map<string, { sortKey: string; row: MonthlyTrendRow }>();
  pos
    .filter((p) => p.poStatus !== 'Cancelled')
    .forEach((p) => {
      const sortKey = (p.expectedDeliveryDate || p.poCreationDate || '').slice(0, 7) || '9999-99';
      const label = p.month || sortKey;
      const entry = monthMap.get(label) || {
        sortKey,
        row: { month: label, count: 0, amount: 0, orderedQty: 0, receivedQty: 0 },
      };
      entry.row.count += 1;
      entry.row.amount += p.totalAmount || 0;
      entry.row.orderedQty += p.totalOrderedQty || 0;
      entry.row.receivedQty += p.totalReceivedQty || 0;
      monthMap.set(label, entry);
    });

  const monthlyTrends = Array.from(monthMap.values())
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
    .map((x) => x.row)
    .slice(-6);

  // Material group breakdown
  const mgMap = new Map<string, MaterialGroupAnalyticsRow>();
  data.poItems.forEach((it) => {
    const group = it.materialGroup || 'General';
    const cur = mgMap.get(group) || { group, itemCount: 0, orderedQty: 0, receivedQty: 0, amount: 0 };
    cur.itemCount += 1;
    cur.orderedQty += it.orderedQty || 0;
    cur.receivedQty += it.receivedQty || 0;
    cur.amount += it.lineAmount || 0;
    mgMap.set(group, cur);
  });
  const materialGroups = Array.from(mgMap.values())
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 6);

  // Upcoming deliveries & Calendar events map (PO expected dates + vendor promised delivery schedules)
  const calendarEventsByDate = new Map<string, CalendarDeliveryEvent[]>();
  const poById = new Map<string, PurchaseOrder>(pos.map((p) => [p.id, p]));

  const pushCalEvent = (ev: CalendarDeliveryEvent) => {
    if (!ev.date || ev.date.length < 10) return;
    const key = ev.date.slice(0, 10);
    const list = calendarEventsByDate.get(key) || [];
    list.push(ev);
    calendarEventsByDate.set(key, list);
  };

  pos
    .filter((p) => p.poStatus !== 'Cancelled' && Boolean(p.expectedDeliveryDate))
    .forEach((p) => {
      pushCalEvent({
        id: `po_${p.id}`,
        date: p.expectedDeliveryDate.slice(0, 10),
        kind: 'po_due',
        poId: p.id,
        poNumber: p.poNumber,
        vendorName: p.vendorName,
        plantCode: p.plantCode,
        plannedQty: p.totalOrderedQty,
        receivedQty: p.totalReceivedQty,
        orderedQty: p.totalOrderedQty,
        statusLabel: isPoOverdue(p, todayStr) ? 'Overdue' : p.deliveryStatus,
        isOverdue: isPoOverdue(p, todayStr),
        isCompleted: p.poStatus === 'Completed' || p.deliveryStatus === 'Fully received',
      });
    });

  data.deliverySchedules.forEach((s: DeliverySchedule) => {
    const linkedPo = poById.get(s.poId);
    if (!linkedPo || linkedPo.poStatus === 'Cancelled' || !s.promisedDate) return;
    pushCalEvent({
      id: `sch_${s.id}`,
      date: s.promisedDate.slice(0, 10),
      kind: 'vendor_schedule',
      poId: linkedPo.id,
      poNumber: s.poNumber,
      vendorName: linkedPo.vendorName,
      plantCode: linkedPo.plantCode,
      plannedQty: s.plannedQty,
      receivedQty: linkedPo.totalReceivedQty,
      orderedQty: linkedPo.totalOrderedQty,
      statusLabel: `Schedule: ${s.status}`,
      isOverdue: s.status !== 'Completed' && s.promisedDate.slice(0, 10) < todayStr && !linkedPo.completionVerified,
      isCompleted: s.status === 'Completed' || linkedPo.poStatus === 'Completed',
      scheduleRemarks: s.remarks,
    });
  });

  const upcomingPos = pos
    .filter(
      (p) =>
        p.poStatus !== 'Completed' &&
        p.poStatus !== 'Cancelled' &&
        Boolean(p.expectedDeliveryDate) &&
        p.expectedDeliveryDate >= todayStr
    )
    .sort((a, b) => a.expectedDeliveryDate.localeCompare(b.expectedDeliveryDate));

  // Unified live recent activity stream across notifications, confirmations, dispatches, GRNs, invoices, amendments
  const activities: RecentActivityItem[] = [];

  data.notifications.forEach((n) => {
    const ts = toTimestampMsAndLabel(n.createdAt);
    const cat: ActivityCategory =
      n.eventType.includes('PO_CONFIRMED') || n.eventType.includes('PO_REJECTED')
        ? 'confirmations'
        : n.eventType.includes('DISPATCH') || n.eventType.includes('DELIVERY')
        ? 'dispatches'
        : n.eventType.includes('INVOICE') || n.eventType.includes('AMENDMENT')
        ? 'invoices'
        : 'orders';
    const linked = pos.find((p) => p.poNumber === n.poNumber || p.id === n.entityId);
    activities.push({
      id: `ntf_${n.id}`,
      category: cat,
      title: n.title,
      description: n.message,
      poId: linked?.id,
      poNumber: n.poNumber || linked?.poNumber,
      timestampMs: ts.ms,
      timestampLabel: ts.label,
      actorLabel: n.eventType.replace(/_/g, ' '),
    });
  });

  data.poConfirmations.forEach((c) => {
    const ts = toTimestampMsAndLabel(c.createdAt, c.confirmedDeliveryDate);
    activities.push({
      id: `cnf_${c.id}`,
      category: 'confirmations',
      title: `Vendor ${c.action}: ${c.poNumber}`,
      description: c.remarks || `Vendor confirmation updated to ${c.action}.`,
      poId: c.poId,
      poNumber: c.poNumber,
      timestampMs: ts.ms,
      timestampLabel: ts.label,
      actorLabel: c.actorName || 'Vendor',
    });
  });

  data.dispatches.forEach((d) => {
    const ts = toTimestampMsAndLabel(d.createdAt, d.dispatchDate);
    activities.push({
      id: `dsp_${d.id}`,
      category: 'dispatches',
      title: `Dispatch ${d.dispatchNumber} (${d.dispatchStatus})`,
      description: `${d.dispatchQty} units of ${d.materialCode} via ${d.transporterName} for PO ${d.poNumber}.`,
      poId: d.poId,
      poNumber: d.poNumber,
      timestampMs: ts.ms,
      timestampLabel: ts.label,
      actorLabel: d.trackingNumber ? `LR ${d.trackingNumber}` : 'Dispatch',
    });
  });

  data.goodsReceipts.forEach((g) => {
    const ts = toTimestampMsAndLabel(g.createdAt, g.receiptDate);
    activities.push({
      id: `grn_${g.id}`,
      category: 'dispatches',
      title: `GRN ${g.receiptNumber} (${g.qualityStatus})`,
      description: `Received ${g.receivedQty} units (Accepted ${g.acceptedQty}) on dispatch ${g.dispatchNumber} · PO ${g.poNumber}.`,
      poId: g.poId,
      poNumber: g.poNumber,
      timestampMs: ts.ms,
      timestampLabel: ts.label,
      actorLabel: 'Plant Receipt',
    });
  });

  data.invoices.forEach((inv) => {
    const ts = toTimestampMsAndLabel(inv.createdAt, inv.submissionDate);
    activities.push({
      id: `inv_${inv.id}`,
      category: 'invoices',
      title: `Invoice ${inv.invoiceNumber} — ${inv.verificationStatus}`,
      description: `PO ${inv.poNumber} · Total ${inv.totalInvoiceAmount.toFixed(2)} ${inv.currency}.`,
      poId: inv.poId,
      poNumber: inv.poNumber,
      timestampMs: ts.ms,
      timestampLabel: ts.label,
      actorLabel: 'Invoice',
    });
  });

  data.amendmentRequests.forEach((am) => {
    const ts = toTimestampMsAndLabel(am.createdAt);
    activities.push({
      id: `amd_${am.id}`,
      category: 'invoices',
      title: `Amendment (${am.requestType}) — ${am.status}`,
      description: `PO ${am.poNumber}: requested "${am.requestedValue}" (${am.reason}).`,
      poId: am.poId,
      poNumber: am.poNumber,
      timestampMs: ts.ms,
      timestampLabel: ts.label,
      actorLabel: 'Amendment',
    });
  });

  data.remarks.forEach((rm) => {
    const ts = toTimestampMsAndLabel(rm.createdAt);
    activities.push({
      id: `rmk_${rm.id}`,
      category: 'orders',
      title: `${rm.category} Remark: ${rm.subject}`,
      description: `PO ${rm.poNumber}: ${rm.message}`,
      poId: rm.poId,
      poNumber: rm.poNumber,
      timestampMs: ts.ms,
      timestampLabel: ts.label,
      actorLabel: `${rm.senderName} (${rm.senderRole})`,
    });
  });

  const recentActivities = activities
    .sort((a, b) => b.timestampMs - a.timestampMs)
    .slice(0, 30);

  return {
    totalPos,
    openPos,
    awaitingConfirmation,
    pendingDeliveriesCount: pendingDeliveriesPos.length,
    pendingDispatchQty,
    pendingReceiptQty,
    overduePosCount: overduePos.length,
    completedPos,
    totalCommittedSpend,
    primaryCurrency,
    pendingInvoicesCount,
    pendingAmendmentsCount,
    activeVendorsCount,
    activePlantsCount,
    vendorAnalytics,
    plantAnalytics,
    monthlyTrends,
    materialGroups,
    calendarEventsByDate,
    overduePos,
    upcomingPos,
    recentActivities,
  };
}

export interface CalendarDayCell {
  dateStr: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

export function buildCalendarMonthGrid(year: number, monthIndexZeroBased: number): CalendarDayCell[] {
  const firstDayOfMonth = new Date(Date.UTC(year, monthIndexZeroBased, 1));
  const startWeekday = firstDayOfMonth.getUTCDay(); // 0=Sun..6=Sat
  const daysInMonth = new Date(Date.UTC(year, monthIndexZeroBased + 1, 0)).getUTCDate();
  const totalCells = startWeekday + daysInMonth > 35 ? 42 : 35;

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const cellDate = new Date(Date.UTC(year, monthIndexZeroBased, 1 - startWeekday + i));
    const dateStr = cellDate.toISOString().slice(0, 10);
    cells.push({
      dateStr,
      dayNumber: cellDate.getUTCDate(),
      inCurrentMonth: cellDate.getUTCMonth() === monthIndexZeroBased && cellDate.getUTCFullYear() === year,
    });
  }
  return cells;
}

export function filterDashboardPurchaseOrders(
  pos: PurchaseOrder[],
  poItems: PoItem[],
  invoices: InvoiceRecord[],
  filters: DashboardPoFilters,
  todayStr = new Date().toISOString().slice(0, 10)
): PurchaseOrder[] {
  const q = filters.searchText.trim().toLowerCase();

  const itemsByPo = new Map<string, PoItem[]>();
  poItems.forEach((it) => {
    const arr = itemsByPo.get(it.poId) || [];
    arr.push(it);
    itemsByPo.set(it.poId, arr);
  });

  const invoicesByPo = new Map<string, InvoiceRecord[]>();
  invoices.forEach((inv) => {
    const arr = invoicesByPo.get(inv.poId) || [];
    arr.push(inv);
    invoicesByPo.set(inv.poId, arr);
  });

  return pos.filter((po) => {
    if (filters.vendorFilter !== 'ALL' && po.vendorId !== filters.vendorFilter) return false;
    if (filters.plantFilter !== 'ALL' && po.plantId !== filters.plantFilter) return false;

    switch (filters.statusFilter) {
      case 'ALL':
        break;
      case 'OPEN':
        if (po.poStatus === 'Completed' || po.poStatus === 'Cancelled') return false;
        break;
      case 'AWAITING_CONFIRMATION':
        if (!(po.poStatus === 'Issued' && po.vendorConfirmationStatus === 'Pending confirmation')) return false;
        break;
      case 'PENDING_DELIVERY':
        if (
          po.poStatus === 'Completed' ||
          po.poStatus === 'Cancelled' ||
          po.deliveryStatus === 'Completed' ||
          po.deliveryStatus === 'Fully received' ||
          po.totalOrderedQty <= po.totalReceivedQty
        ) {
          return false;
        }
        break;
      case 'OVERDUE':
        if (!isPoOverdue(po, todayStr) && !isOverdueDate(po.expectedDeliveryDate, po.deliveryStatus)) return false;
        break;
      default:
        if (po.poStatus !== filters.statusFilter && po.deliveryStatus !== filters.statusFilter) return false;
        break;
    }

    if (!q) return true;
    if (
      po.poNumber.toLowerCase().includes(q) ||
      po.vendorName.toLowerCase().includes(q) ||
      po.vendorCode.toLowerCase().includes(q) ||
      po.plantName.toLowerCase().includes(q) ||
      po.plantCode.toLowerCase().includes(q) ||
      (po.materialGroup || '').toLowerCase().includes(q)
    ) {
      return true;
    }

    const lines = itemsByPo.get(po.id) || [];
    if (
      lines.some(
        (l) =>
          l.materialCode.toLowerCase().includes(q) ||
          (l.eanUpc || '').toLowerCase().includes(q) ||
          l.shortText.toLowerCase().includes(q) ||
          (l.sp || '').toLowerCase().includes(q)
      )
    ) {
      return true;
    }

    const invs = invoicesByPo.get(po.id) || [];
    if (invs.some((inv) => inv.invoiceNumber.toLowerCase().includes(q))) {
      return true;
    }

    return false;
  });
}
