import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { ProcurementDataState } from '../src/hooks/useProcurementData';
import {
  buildCalendarMonthGrid,
  computeBuyerDashboardMetrics,
  filterDashboardPurchaseOrders,
} from '../src/utils/buyerDashboardMetrics';
import { PurchaseOrder } from '../src/types/procurement';

function makeEmptyState(): ProcurementDataState {
  return {
    loading: false,
    companies: [],
    plants: [],
    vendors: [],
    materials: [],
    purchaseOrders: [],
    poItems: [],
    poConfirmations: [],
    amendmentRequests: [],
    deliverySchedules: [],
    dispatches: [],
    goodsReceipts: [],
    invoices: [],
    remarks: [],
    notifications: [],
    auditLogs: [],
    users: [],
    userInvites: [],
    settings: null,
  };
}

function makePo(overrides: Partial<PurchaseOrder>): PurchaseOrder {
  return {
    id: 'po_1',
    companyId: 'comp_1',
    buyerCompanyName: 'Corp',
    plantId: 'plt_1',
    plantCode: 'PLT-01',
    plantName: 'Chicago Plant',
    vendorId: 'vnd_1',
    vendorCode: 'VND-101',
    vendorName: 'Alpha Steels',
    poNumber: 'PO-2026-001',
    poCreationDate: '2026-12-01',
    expectedDeliveryDate: '2026-12-20',
    month: 'Dec 2026',
    weekNumber: 51,
    materialGroup: 'Metals',
    currency: 'USD',
    poStatus: 'Issued',
    vendorConfirmationStatus: 'Pending confirmation',
    deliveryStatus: 'Not dispatched',
    totalOrderedQty: 100,
    totalDispatchedQty: 0,
    totalReceivedQty: 0,
    totalAmount: 5000,
    itemCount: 1,
    completionVerified: false,
    createdBy: 'u1',
    updatedBy: 'u1',
    ...overrides,
  };
}

describe('Buyer Dashboard Live Database Calculations', () => {
  test('returns exact zero metrics when Firestore collections are empty', () => {
    const metrics = computeBuyerDashboardMetrics(makeEmptyState(), '2026-12-13');
    assert.equal(metrics.totalPos, 0);
    assert.equal(metrics.openPos, 0);
    assert.equal(metrics.awaitingConfirmation, 0);
    assert.equal(metrics.pendingDeliveriesCount, 0);
    assert.equal(metrics.overduePosCount, 0);
    assert.equal(metrics.completedPos, 0);
    assert.equal(metrics.totalCommittedSpend, 0);
    assert.equal(metrics.vendorAnalytics.length, 0);
    assert.equal(metrics.plantAnalytics.length, 0);
    assert.equal(metrics.recentActivities.length, 0);
  });

  test('computes KPIs, vendor/plant analytics, calendar events, and activities strictly from records', () => {
    const state = makeEmptyState();
    state.vendors = [
      {
        id: 'vnd_1',
        companyId: 'comp_1',
        vendorCode: 'V-100',
        name: 'Alpha Steels',
        email: 'alpha@example.com',
        status: 'active',
        createdBy: 'u1',
        updatedBy: 'u1',
      },
      {
        id: 'vnd_2',
        companyId: 'comp_1',
        vendorCode: 'V-200',
        name: 'Apex Fasteners',
        email: 'apex@example.com',
        status: 'active',
        createdBy: 'u1',
        updatedBy: 'u1',
      },
    ];
    state.plants = [
      {
        id: 'plt_1',
        companyId: 'comp_1',
        plantCode: 'PLT-01',
        name: 'Chicago Plant',
        status: 'active',
        createdBy: 'u1',
        updatedBy: 'u1',
      },
      {
        id: 'plt_2',
        companyId: 'comp_1',
        plantCode: 'PLT-02',
        name: 'Austin Hub',
        status: 'active',
        createdBy: 'u1',
        updatedBy: 'u1',
      },
    ];

    state.purchaseOrders = [
      // PO 1: Issued, Awaiting confirmation, upcoming due 2026-12-18
      makePo({
        id: 'po_1',
        poNumber: 'PO-1001',
        vendorId: 'vnd_1',
        vendorCode: 'V-100',
        vendorName: 'Alpha Steels',
        plantId: 'plt_1',
        plantCode: 'PLT-01',
        expectedDeliveryDate: '2026-12-18',
        poStatus: 'Issued',
        vendorConfirmationStatus: 'Pending confirmation',
        deliveryStatus: 'Not dispatched',
        totalOrderedQty: 100,
        totalDispatchedQty: 0,
        totalReceivedQty: 0,
        totalAmount: 10000,
      }),
      // PO 2: In progress, overdue (due 2026-12-10 < 2026-12-13), partially dispatched & received
      makePo({
        id: 'po_2',
        poNumber: 'PO-1002',
        vendorId: 'vnd_1',
        vendorCode: 'V-100',
        vendorName: 'Alpha Steels',
        plantId: 'plt_2',
        plantCode: 'PLT-02',
        plantName: 'Austin Hub',
        expectedDeliveryDate: '2026-12-10',
        poStatus: 'In Progress',
        vendorConfirmationStatus: 'Accepted',
        deliveryStatus: 'Partially received',
        totalOrderedQty: 200,
        totalDispatchedQty: 120,
        totalReceivedQty: 80,
        totalAmount: 20000,
      }),
      // PO 3: Completed
      makePo({
        id: 'po_3',
        poNumber: 'PO-1003',
        vendorId: 'vnd_2',
        vendorCode: 'V-200',
        vendorName: 'Apex Fasteners',
        plantId: 'plt_1',
        plantCode: 'PLT-01',
        expectedDeliveryDate: '2026-12-05',
        poStatus: 'Completed',
        vendorConfirmationStatus: 'Accepted',
        deliveryStatus: 'Completed',
        totalOrderedQty: 50,
        totalDispatchedQty: 50,
        totalReceivedQty: 50,
        totalAmount: 4000,
        completionVerified: true,
      }),
      // PO 4: Cancelled (excluded from open, pending, overdue, spend)
      makePo({
        id: 'po_4',
        poNumber: 'PO-1004',
        vendorId: 'vnd_2',
        vendorCode: 'V-200',
        vendorName: 'Apex Fasteners',
        plantId: 'plt_2',
        plantCode: 'PLT-02',
        expectedDeliveryDate: '2026-12-02',
        poStatus: 'Cancelled',
        vendorConfirmationStatus: 'Rejected',
        deliveryStatus: 'Cancelled',
        totalOrderedQty: 40,
        totalDispatchedQty: 0,
        totalReceivedQty: 0,
        totalAmount: 9999,
      }),
    ];

    state.deliverySchedules = [
      {
        id: 'sch_1',
        poId: 'po_1',
        poNumber: 'PO-1001',
        companyId: 'comp_1',
        vendorId: 'vnd_1',
        promisedDate: '2026-12-16',
        plannedQty: 60,
        status: 'Proposed',
        createdBy: 'v1',
        updatedBy: 'v1',
      },
    ];

    state.invoices = [
      {
        id: 'inv_1',
        invoiceNumber: 'INV-889',
        invoiceDate: '2026-12-11',
        poId: 'po_2',
        poNumber: 'PO-1002',
        companyId: 'comp_1',
        plantId: 'plt_2',
        vendorId: 'vnd_1',
        invoiceAmount: 8000,
        taxAmount: 800,
        totalInvoiceAmount: 8800,
        currency: 'USD',
        submissionDate: '2026-12-11',
        verificationStatus: 'Pending Verification',
        createdBy: 'v1',
        updatedBy: 'v1',
      },
    ];

    const m = computeBuyerDashboardMetrics(state, '2026-12-13');

    assert.equal(m.totalPos, 4);
    assert.equal(m.openPos, 2); // PO-1001 and PO-1002
    assert.equal(m.awaitingConfirmation, 1); // PO-1001
    assert.equal(m.pendingDeliveriesCount, 2); // PO-1001 (100 rem) + PO-1002 (120 rem)
    assert.equal(m.pendingDispatchQty, 180); // (100-0) + (200-120)
    assert.equal(m.pendingReceiptQty, 40); // (0-0) + (120-80)
    assert.equal(m.overduePosCount, 1); // PO-1002
    assert.equal(m.completedPos, 1); // PO-1003
    assert.equal(m.totalCommittedSpend, 34000); // 10000 + 20000 + 4000 (Cancelled excluded)
    assert.equal(m.pendingInvoicesCount, 1);

    // Vendor analytics
    assert.equal(m.vendorAnalytics[0].vendorId, 'vnd_1');
    assert.equal(m.vendorAnalytics[0].committedSpend, 30000);
    assert.equal(m.vendorAnalytics[0].overduePos, 1);
    assert.equal(m.vendorAnalytics[0].pendingInvoices, 1);
    assert.equal(m.vendorAnalytics[0].fulfillmentPct, 27); // 80 / 300 = 26.67 -> 27%

    // Plant analytics
    const plt1 = m.plantAnalytics.find((p) => p.plantId === 'plt_1');
    const plt2 = m.plantAnalytics.find((p) => p.plantId === 'plt_2');
    assert.equal(plt1?.totalPos, 2);
    assert.equal(plt1?.committedSpend, 14000);
    assert.equal(plt2?.overduePos, 1);
    assert.equal(plt2?.pendingDeliveryQty, 120);

    // Calendar events map
    assert.equal(m.calendarEventsByDate.get('2026-12-18')?.length, 1);
    assert.equal(m.calendarEventsByDate.get('2026-12-16')?.[0].kind, 'vendor_schedule');
    assert.equal(m.calendarEventsByDate.get('2026-12-02'), undefined); // Cancelled PO excluded

    // Recent activities includes invoice
    assert.ok(m.recentActivities.some((a) => a.title.includes('INV-889')));
  });

  test('filters searchable purchase order table across status KPIs, line items, and invoice numbers', () => {
    const state = makeEmptyState();
    state.purchaseOrders = [
      makePo({
        id: 'po_1',
        poNumber: 'PO-ALPHA-1',
        vendorId: 'vnd_1',
        plantId: 'plt_1',
        poStatus: 'Issued',
        vendorConfirmationStatus: 'Pending confirmation',
        expectedDeliveryDate: '2026-12-19',
      }),
      makePo({
        id: 'po_2',
        poNumber: 'PO-BETA-2',
        vendorId: 'vnd_2',
        vendorName: 'Beta Motors',
        plantId: 'plt_2',
        plantCode: 'PLT-02',
        poStatus: 'In Progress',
        vendorConfirmationStatus: 'Accepted',
        deliveryStatus: 'Partially dispatched',
        expectedDeliveryDate: '2026-12-09',
      }),
    ];
    state.poItems = [
      {
        id: 'poi_1',
        poId: 'po_2',
        poNumber: 'PO-BETA-2',
        companyId: 'comp_1',
        plantId: 'plt_2',
        vendorId: 'vnd_2',
        lineNumber: 1,
        materialCode: 'MAT-HYD-77',
        shortText: 'Hydraulic Valve Assembly',
        sp: 'SP-990',
        orderedQty: 100,
        dispatchedQty: 50,
        receivedQty: 0,
        pendingDispatchQty: 50,
        pendingReceiptQty: 50,
        uom: 'EA',
        unitPrice: 50,
        lineAmount: 5000,
        deliveryStatus: 'Partially dispatched',
        buyerAdjustmentQty: 0,
        createdBy: 'u1',
        updatedBy: 'u1',
      },
    ];
    state.invoices = [
      {
        id: 'inv_1',
        invoiceNumber: 'INV-SPECIAL-404',
        invoiceDate: '2026-12-10',
        poId: 'po_2',
        poNumber: 'PO-BETA-2',
        companyId: 'comp_1',
        plantId: 'plt_2',
        vendorId: 'vnd_2',
        invoiceAmount: 2500,
        taxAmount: 250,
        totalInvoiceAmount: 2750,
        currency: 'USD',
        submissionDate: '2026-12-10',
        verificationStatus: 'Pending Verification',
        createdBy: 'v2',
        updatedBy: 'v2',
      },
    ];

    // Search by line item SP & material code
    const byMaterial = filterDashboardPurchaseOrders(
      state.purchaseOrders,
      state.poItems,
      state.invoices,
      { searchText: 'MAT-HYD-77', statusFilter: 'ALL', vendorFilter: 'ALL', plantFilter: 'ALL' },
      '2026-12-13'
    );
    assert.deepEqual(byMaterial.map((p) => p.id), ['po_2']);

    // Search by invoice number
    const byInvoice = filterDashboardPurchaseOrders(
      state.purchaseOrders,
      state.poItems,
      state.invoices,
      { searchText: 'INV-SPECIAL-404', statusFilter: 'ALL', vendorFilter: 'ALL', plantFilter: 'ALL' },
      '2026-12-13'
    );
    assert.deepEqual(byInvoice.map((p) => p.id), ['po_2']);

    // Filter by KPI status: OVERDUE
    const overdue = filterDashboardPurchaseOrders(
      state.purchaseOrders,
      state.poItems,
      state.invoices,
      { searchText: '', statusFilter: 'OVERDUE', vendorFilter: 'ALL', plantFilter: 'ALL' },
      '2026-12-13'
    );
    assert.deepEqual(overdue.map((p) => p.id), ['po_2']);

    // Filter by KPI status: AWAITING_CONFIRMATION
    const awaiting = filterDashboardPurchaseOrders(
      state.purchaseOrders,
      state.poItems,
      state.invoices,
      { searchText: '', statusFilter: 'AWAITING_CONFIRMATION', vendorFilter: 'ALL', plantFilter: 'ALL' },
      '2026-12-13'
    );
    assert.deepEqual(awaiting.map((p) => p.id), ['po_1']);
  });

  test('builds valid 7-column calendar month grid', () => {
    const dec2026 = buildCalendarMonthGrid(2026, 11); // December 2026 (0-indexed 11)
    assert.ok(dec2026.length === 35 || dec2026.length === 42);
    const inMonthDays = dec2026.filter((c) => c.inCurrentMonth);
    assert.equal(inMonthDays.length, 31);
    assert.equal(inMonthDays[0].dateStr, '2026-12-01');
    assert.equal(inMonthDays[30].dateStr, '2026-12-31');
  });
});
