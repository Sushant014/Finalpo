import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ProcurementDataState } from '../src/hooks/useProcurementData';
import { computeBuyerDashboardMetrics } from '../src/utils/buyerDashboardMetrics';
import {
  computePendingDispatch,
  computePendingReceipt,
  deriveItemDeliveryStatus,
  derivePoDeliveryStatus,
  validateAttachmentFile,
} from '../src/utils/validation';

const baseState = (): ProcurementDataState => ({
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
});

describe('Vendor Portal Isolation, Multi-Dispatch, Attachments & Buyer Sync', () => {
  test('firestore.rules and storage.rules enforce Draft PO exclusion, multi-dispatch after partial receipt, and scoped storage', () => {
    const fsRules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    const stRules = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf-8');

    // Draft POs hidden from vendors on purchaseOrders & poItems
    assert.match(fsRules, /vendorMatch\(existing\(\)\.companyId, existing\(\)\.vendorId\) && existing\(\)\.poStatus != 'Draft'/);
    assert.match(fsRules, /existing\(\)\.vendorId == caller\(\)\.vendorId && existing\(\)\.poStatus != 'Draft'/);
    assert.match(fsRules, /get\(\/databases\/\$\(database\)\/documents\/purchaseOrders\/\$\(existing\(\)\.poId\)\)\.data\.poStatus != 'Draft'/);

    // Multi-dispatch after partial receipt allowed on purchaseOrders
    assert.match(fsRules, /existing\(\)\.totalReceivedQty > 0 && incoming\(\)\.deliveryStatus == 'Partially received'/);

    // Pending dispatch rule handles buyerAdjustmentQty over-dispatch clamping
    assert.match(fsRules, /incoming\(\)\.dispatchedQty >= incoming\(\)\.orderedQty && incoming\(\)\.pendingDispatchQty == 0/);

    // Remarks notification allowed
    assert.match(fsRules, /'REMARK_POSTED'/);

    // Storage rules resolve user profile from named Firestore database
    assert.match(stRules, /\/databases\/ai-studio-96c2b833-c80d-44cd-8e66-8fc0b2339254\/documents\/users\/\$\(request\.auth\.uid\)/);
  });

  test('tracks sequential multiple dispatches and partial receipts cleanly', () => {
    const ordered = 120;

    // Dispatch #1: 50 units
    let dispatched = 50;
    let received = 0;
    assert.equal(computePendingDispatch(ordered, dispatched), 70);
    assert.equal(computePendingReceipt(dispatched, received), 50);
    assert.equal(deriveItemDeliveryStatus(ordered, dispatched, received, '2099-05-01'), 'Partially dispatched');

    // Plant partially receives 30 units of Dispatch #1
    received = 30;
    assert.equal(computePendingDispatch(ordered, dispatched), 70);
    assert.equal(computePendingReceipt(dispatched, received), 20);
    assert.equal(deriveItemDeliveryStatus(ordered, dispatched, received, '2099-05-01'), 'Partially received');

    // Dispatch #2: remaining 70 units after partial receipt
    dispatched += 70;
    assert.equal(computePendingDispatch(ordered, dispatched), 0);
    assert.equal(computePendingReceipt(dispatched, received), 90);
    assert.equal(
      derivePoDeliveryStatus(
        [{ orderedQty: ordered, dispatchedQty: dispatched, receivedQty: received }],
        '2099-05-01',
        'In Progress',
        false
      ),
      'Partially received'
    );

    // Plant receives remaining 90 units -> Fully received until buyer completion check
    received = 120;
    assert.equal(computePendingReceipt(dispatched, received), 0);
    assert.equal(
      derivePoDeliveryStatus(
        [{ orderedQty: ordered, dispatchedQty: dispatched, receivedQty: received }],
        '2099-05-01',
        'In Progress',
        false
      ),
      'Fully received'
    );
  });

  test('validates dispatch and invoice upload attachments against size and extension limits', () => {
    assert.doesNotThrow(() => validateAttachmentFile({ name: 'packing_slip.pdf', size: 256_000 }));
    assert.doesNotThrow(() => validateAttachmentFile({ name: 'invoice_scan.PNG', size: 1_024_000 }));
    assert.doesNotThrow(() => validateAttachmentFile({ name: 'eway_bill.xlsx', size: 48_000 }));

    assert.throws(() => validateAttachmentFile({ name: 'empty.pdf', size: 0 }), /is empty/);
    assert.throws(() => validateAttachmentFile({ name: 'huge.pdf', size: 16 * 1024 * 1024 }), /15 MB/);
    assert.throws(() => validateAttachmentFile({ name: 'script.exe', size: 1024 }), /Unsupported file format/);
  });

  test('synchronizes vendor confirmations, schedules, dispatches, invoices, and remarks into Buyer Dashboard metrics', () => {
    const state = baseState();
    state.purchaseOrders = [
      {
        id: 'po_sync_1',
        companyId: 'comp_1',
        buyerCompanyName: 'Global Corp',
        plantId: 'plt_1',
        plantCode: 'PLT-01',
        plantName: 'Central Plant',
        vendorId: 'vnd_1',
        vendorCode: 'VND-01',
        vendorName: 'Alpha Textiles',
        poNumber: 'PO-2026-5001',
        poCreationDate: '2026-12-01',
        expectedDeliveryDate: '2026-12-20',
        month: 'Dec 2026',
        weekNumber: 51,
        currency: 'USD',
        poStatus: 'In Progress',
        vendorConfirmationStatus: 'Accepted',
        deliveryStatus: 'Partially dispatched',
        totalOrderedQty: 200,
        totalDispatchedQty: 80,
        totalReceivedQty: 0,
        totalAmount: 4000,
        itemCount: 1,
        completionVerified: false,
        createdBy: 'u_buyer',
        updatedBy: 'u_vendor',
      },
    ];
    state.poConfirmations = [
      {
        id: 'cnf_1',
        poId: 'po_sync_1',
        poNumber: 'PO-2026-5001',
        companyId: 'comp_1',
        vendorId: 'vnd_1',
        action: 'Accepted',
        confirmedDeliveryDate: '2026-12-20',
        remarks: 'Ready for two split shipments',
        actorUid: 'u_vendor',
        actorName: 'Alpha User',
        createdAt: '2026-12-02T10:00:00Z',
        createdBy: 'u_vendor',
        updatedBy: 'u_vendor',
      },
    ];
    state.deliverySchedules = [
      {
        id: 'sch_1',
        poId: 'po_sync_1',
        poNumber: 'PO-2026-5001',
        companyId: 'comp_1',
        vendorId: 'vnd_1',
        promisedDate: '2026-12-18',
        plannedQty: 120,
        status: 'Confirmed',
        remarks: 'Second truck slot',
        createdBy: 'u_vendor',
        updatedBy: 'u_vendor',
      },
    ];
    state.dispatches = [
      {
        id: 'dsp_1',
        dispatchNumber: 'DSP-1001',
        poId: 'po_sync_1',
        poNumber: 'PO-2026-5001',
        poItemId: 'poi_1',
        materialCode: 'MAT-100',
        shortText: 'Twill Roll',
        companyId: 'comp_1',
        plantId: 'plt_1',
        vendorId: 'vnd_1',
        dispatchDate: '2026-12-10',
        dispatchQty: 80,
        receivedQty: 0,
        transporterName: 'DHL Freight',
        dispatchStatus: 'In Transit',
        createdAt: '2026-12-10T09:00:00Z',
        createdBy: 'u_vendor',
        updatedBy: 'u_vendor',
      },
    ];
    state.invoices = [
      {
        id: 'inv_1',
        invoiceNumber: 'INV-8801',
        invoiceDate: '2026-12-10',
        poId: 'po_sync_1',
        poNumber: 'PO-2026-5001',
        dispatchId: 'dsp_1',
        dispatchNumber: 'DSP-1001',
        companyId: 'comp_1',
        plantId: 'plt_1',
        vendorId: 'vnd_1',
        invoiceAmount: 1600,
        taxAmount: 288,
        totalInvoiceAmount: 1888,
        currency: 'USD',
        submissionDate: '2026-12-10',
        verificationStatus: 'Pending Verification',
        createdAt: '2026-12-10T11:00:00Z',
        createdBy: 'u_vendor',
        updatedBy: 'u_vendor',
      },
    ];
    state.remarks = [
      {
        id: 'rmk_1',
        poId: 'po_sync_1',
        poNumber: 'PO-2026-5001',
        companyId: 'comp_1',
        vendorId: 'vnd_1',
        senderUid: 'u_vendor',
        senderName: 'Alpha Dispatch Team',
        senderRole: 'vendor',
        subject: 'Truck gate pass issued',
        message: 'Batch #1 departed with LR #7742.',
        category: 'Delivery',
        createdAt: '2026-12-10T12:00:00Z',
        createdBy: 'u_vendor',
        updatedBy: 'u_vendor',
      },
    ];

    const metrics = computeBuyerDashboardMetrics(state, '2026-12-11');
    assert.equal(metrics.totalPos, 1);
    assert.equal(metrics.awaitingConfirmation, 0);
    assert.equal(metrics.pendingDispatchQty, 120);
    assert.equal(metrics.pendingReceiptQty, 80);
    assert.equal(metrics.pendingInvoicesCount, 1);
    assert.ok(metrics.calendarEventsByDate.has('2026-12-18'));
    assert.ok(metrics.calendarEventsByDate.has('2026-12-20'));
    assert.ok(metrics.recentActivities.some((a) => a.id === 'cnf_cnf_1'));
    assert.ok(metrics.recentActivities.some((a) => a.id === 'dsp_dsp_1'));
    assert.ok(metrics.recentActivities.some((a) => a.id === 'inv_inv_1'));
    assert.ok(metrics.recentActivities.some((a) => a.id === 'rmk_rmk_1'));
  });
});
