import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computePendingDispatch,
  computePendingReceipt,
  deriveItemDeliveryStatus,
  derivePoDeliveryStatus,
  validateDispatchInput,
  validateGoodsReceiptInput,
} from '../src/utils/validation';
import { DispatchStatus, PoItem, PurchaseOrder } from '../src/types/procurement';

function makePo(overrides: Partial<PurchaseOrder> = {}): PurchaseOrder {
  return {
    id: 'po_test_1',
    companyId: 'comp_1',
    buyerCompanyName: 'Acme Corp',
    plantId: 'plant_1',
    plantCode: 'PLT1',
    plantName: 'Main Plant',
    vendorId: 'vnd_1',
    vendorCode: 'V001',
    vendorName: 'Delta Components',
    poNumber: '4500001001',
    poCreationDate: '2026-06-01',
    expectedDeliveryDate: '2099-12-31',
    currency: 'USD',
    poStatus: 'Confirmed',
    vendorConfirmationStatus: 'Accepted',
    deliveryStatus: 'Not dispatched',
    totalOrderedQty: 100,
    totalDispatchedQty: 0,
    totalReceivedQty: 0,
    totalAmount: 1000,
    itemCount: 1,
    completionVerified: false,
    createdBy: 'u_buyer',
    updatedBy: 'u_buyer',
    ...overrides,
  };
}

function makePoItem(overrides: Partial<PoItem> = {}): PoItem {
  return {
    id: 'poi_test_1',
    poId: 'po_test_1',
    poNumber: '4500001001',
    companyId: 'comp_1',
    plantId: 'plant_1',
    vendorId: 'vnd_1',
    lineNumber: 1,
    materialCode: 'MAT-001',
    shortText: 'Steel Shaft',
    orderedQty: 100,
    dispatchedQty: 0,
    receivedQty: 0,
    pendingDispatchQty: 100,
    pendingReceiptQty: 0,
    uom: 'PCS',
    unitPrice: 10,
    lineAmount: 1000,
    expectedDeliveryDate: '2099-12-31',
    deliveryStatus: 'Not dispatched',
    buyerAdjustmentQty: 0,
    createdBy: 'u_buyer',
    updatedBy: 'u_buyer',
    ...overrides,
  };
}

describe('Dispatch & Goods Receipt Quantity Tracking and Status Automation', () => {
  test('tracks ordered, dispatched, received, pending dispatch, and pending receipt across partial dispatches and receipts', () => {
    let po = makePo();
    let item = makePoItem();

    // 1) First partial dispatch: 40 of 100
    const d1 = validateDispatchInput(po, item, {
      dispatchNumber: 'DSP-1001',
      dispatchDate: '2026-06-05',
      dispatchQty: 40,
      transporterName: 'DHL Freight',
      expectedArrivalDate: '2026-06-08',
    });
    assert.equal(d1.nextItemDispatched, 40);
    assert.equal(d1.nextPendingDispatch, 60);
    assert.equal(d1.nextPendingReceipt, 40);
    assert.equal(d1.nextItemStatus, 'Partially dispatched');
    assert.equal(d1.nextPoDispatched, 40);
    assert.equal(d1.nextPoDeliveryStatus, 'Partially dispatched');

    item = {
      ...item,
      dispatchedQty: d1.nextItemDispatched,
      pendingDispatchQty: d1.nextPendingDispatch,
      pendingReceiptQty: d1.nextPendingReceipt,
      deliveryStatus: d1.nextItemStatus,
    };
    po = {
      ...po,
      poStatus: 'In Progress',
      totalDispatchedQty: d1.nextPoDispatched,
      deliveryStatus: d1.nextPoDeliveryStatus,
    };

    let disp1 = {
      id: 'dsp_1',
      poId: po.id,
      poItemId: item.id,
      dispatchNumber: 'DSP-1001',
      dispatchQty: 40,
      receivedQty: 0,
      dispatchStatus: 'Dispatched' as DispatchStatus,
    };

    // 2) First partial receipt against DSP-1001: 25 of 40 (20 accepted, 5 rejected)
    const r1 = validateGoodsReceiptInput(po, item, disp1, {
      receiptNumber: 'GRN-1001',
      receiptDate: '2026-06-09',
      receivedQty: 25,
      acceptedQty: 20,
      rejectedQty: 5,
    });
    assert.equal(r1.nextDispReceived, 25);
    assert.equal(r1.nextDispStatus, 'Partially Received');
    assert.equal(r1.nextItemReceived, 25);
    assert.equal(r1.nextPendingReceipt, 15);
    assert.equal(r1.nextItemStatus, 'Partially received');
    assert.equal(r1.nextPoReceived, 25);
    assert.equal(r1.nextPoDeliveryStatus, 'Partially received');

    disp1 = { ...disp1, receivedQty: r1.nextDispReceived, dispatchStatus: r1.nextDispStatus };
    item = {
      ...item,
      receivedQty: r1.nextItemReceived,
      pendingReceiptQty: r1.nextPendingReceipt,
      deliveryStatus: r1.nextItemStatus,
    };
    po = { ...po, totalReceivedQty: r1.nextPoReceived, deliveryStatus: r1.nextPoDeliveryStatus };

    // 3) Second dispatch for remaining 60 units while 15 units are still pending receipt
    const d2 = validateDispatchInput(po, item, {
      dispatchNumber: 'DSP-1002',
      dispatchDate: '2026-06-10',
      dispatchQty: 60,
      transporterName: 'FedEx Freight',
      expectedArrivalDate: '2026-06-12',
    });
    assert.equal(d2.nextItemDispatched, 100);
    assert.equal(d2.nextPendingDispatch, 0);
    assert.equal(d2.nextPendingReceipt, 75);
    assert.equal(d2.nextItemStatus, 'Partially received');
    assert.equal(d2.nextPoDeliveryStatus, 'Partially received');

    item = {
      ...item,
      dispatchedQty: d2.nextItemDispatched,
      pendingDispatchQty: d2.nextPendingDispatch,
      pendingReceiptQty: d2.nextPendingReceipt,
      deliveryStatus: d2.nextItemStatus,
    };
    po = { ...po, totalDispatchedQty: d2.nextPoDispatched, deliveryStatus: d2.nextPoDeliveryStatus };

    // 4) Close remaining 15 on DSP-1001 -> DSP-1001 becomes Fully Received
    const r2 = validateGoodsReceiptInput(po, item, disp1, {
      receiptNumber: 'GRN-1002',
      receiptDate: '2026-06-11',
      receivedQty: 15,
      acceptedQty: 15,
      rejectedQty: 0,
    });
    assert.equal(r2.nextDispReceived, 40);
    assert.equal(r2.nextDispStatus, 'Fully Received');
    assert.equal(r2.nextItemReceived, 40);
    assert.equal(r2.nextPendingReceipt, 60);

    item = { ...item, receivedQty: r2.nextItemReceived, pendingReceiptQty: r2.nextPendingReceipt };
    po = { ...po, totalReceivedQty: r2.nextPoReceived };

    // 5) Receive full 60 on DSP-1002 -> Line item & PO transition automatically to Fully received
    const disp2 = {
      id: 'dsp_2',
      poId: po.id,
      poItemId: item.id,
      dispatchNumber: 'DSP-1002',
      dispatchQty: 60,
      receivedQty: 0,
      dispatchStatus: 'Dispatched' as DispatchStatus,
    };
    const r3 = validateGoodsReceiptInput(po, item, disp2, {
      receiptNumber: 'GRN-1003',
      receiptDate: '2026-06-13',
      receivedQty: 60,
      acceptedQty: 60,
      rejectedQty: 0,
    });
    assert.equal(r3.nextDispStatus, 'Fully Received');
    assert.equal(r3.nextItemReceived, 100);
    assert.equal(r3.nextPendingReceipt, 0);
    assert.equal(r3.nextItemStatus, 'Fully received');
    assert.equal(r3.nextPoDeliveryStatus, 'Fully received');

    // 6) Buyer verifies & completes PO
    assert.equal(
      deriveItemDeliveryStatus(100, 100, 100, '2099-12-31', false, true),
      'Completed'
    );
    assert.equal(
      derivePoDeliveryStatus([{ orderedQty: 100, dispatchedQty: 100, receivedQty: 100 }], '2099-12-31', 'Completed', true),
      'Completed'
    );
  });

  test('prevents invalid dispatch quantities, dates, and disallowed PO states', () => {
    const po = makePo();
    const item = makePoItem({ dispatchedQty: 70, pendingDispatchQty: 30, pendingReceiptQty: 70 });

    assert.throws(
      () =>
        validateDispatchInput(po, item, {
          dispatchNumber: 'DSP-BAD1',
          dispatchDate: '2026-06-05',
          dispatchQty: 0,
          transporterName: 'DHL',
        }),
      /greater than 0/
    );

    assert.throws(
      () =>
        validateDispatchInput(po, item, {
          dispatchNumber: 'DSP-BAD2',
          dispatchDate: '2026-06-05',
          dispatchQty: 35,
          transporterName: 'DHL',
        }),
      /exceeds pending dispatch limit/
    );

    assert.throws(
      () =>
        validateDispatchInput(po, item, {
          dispatchNumber: 'DSP-BAD3',
          dispatchDate: '2026-06-10',
          dispatchQty: 10,
          transporterName: 'DHL',
          expectedArrivalDate: '2026-06-08',
        }),
      /earlier than the dispatch date/
    );

    assert.throws(
      () =>
        validateDispatchInput(makePo({ poStatus: 'Draft' }), makePoItem(), {
          dispatchNumber: 'DSP-BAD4',
          dispatchDate: '2026-06-05',
          dispatchQty: 10,
          transporterName: 'DHL',
        }),
      /draft purchase order/i
    );

    assert.throws(
      () =>
        validateDispatchInput(makePo({ poStatus: 'Cancelled' }), makePoItem(), {
          dispatchNumber: 'DSP-BAD5',
          dispatchDate: '2026-06-05',
          dispatchQty: 10,
          transporterName: 'DHL',
        }),
      /cancelled purchase order/i
    );
  });

  test('prevents invalid goods receipt quantities, mismatched accepted/rejected splits, and unauthorized excess receipts', () => {
    const po = makePo({ poStatus: 'In Progress', totalDispatchedQty: 50 });
    const item = makePoItem({ dispatchedQty: 50, pendingDispatchQty: 50, pendingReceiptQty: 50 });
    const disp = {
      id: 'dsp_1',
      poId: po.id,
      poItemId: item.id,
      dispatchNumber: 'DSP-1001',
      dispatchQty: 50,
      receivedQty: 20,
      dispatchStatus: 'Partially Received' as DispatchStatus,
    };

    const itemPartiallyReceived = makePoItem({
      dispatchedQty: 50,
      receivedQty: 20,
      pendingDispatchQty: 50,
      pendingReceiptQty: 30,
    });

    // Pending is 30 -> 35 without adjustment must fail
    assert.throws(
      () =>
        validateGoodsReceiptInput(po, itemPartiallyReceived, disp, {
          receiptNumber: 'GRN-BAD1',
          receiptDate: '2026-06-09',
          receivedQty: 35,
          acceptedQty: 35,
          rejectedQty: 0,
        }),
      /exceeds pending receipt/
    );

    // accepted + rejected !== received must fail
    assert.throws(
      () =>
        validateGoodsReceiptInput(po, itemPartiallyReceived, disp, {
          receiptNumber: 'GRN-BAD2',
          receiptDate: '2026-06-09',
          receivedQty: 20,
          acceptedQty: 10,
          rejectedQty: 5,
        }),
      /must equal Received quantity/
    );

    // Zero accepted (100% rejected) MUST be allowed cleanly
    const fullReject = validateGoodsReceiptInput(po, itemPartiallyReceived, disp, {
      receiptNumber: 'GRN-REJ1',
      receiptDate: '2026-06-09',
      receivedQty: 30,
      acceptedQty: 0,
      rejectedQty: 30,
    });
    assert.equal(fullReject.nextDispReceived, 50);
    assert.equal(fullReject.nextDispStatus, 'Fully Received');

    // Authorized buyer adjustment requires reason
    assert.throws(
      () =>
        validateGoodsReceiptInput(po, itemPartiallyReceived, disp, {
          receiptNumber: 'GRN-ADJ1',
          receiptDate: '2026-06-09',
          receivedQty: 35,
          acceptedQty: 35,
          rejectedQty: 0,
          isBuyerAdjustment: true,
          adjustmentReason: '   ',
        }),
      /adjustment reason is required/i
    );

    // Authorized buyer adjustment with reason succeeds and tracks buyerAdjustmentQty
    const adjOk = validateGoodsReceiptInput(po, itemPartiallyReceived, disp, {
      receiptNumber: 'GRN-ADJ2',
      receiptDate: '2026-06-09',
      receivedQty: 35,
      acceptedQty: 35,
      rejectedQty: 0,
      isBuyerAdjustment: true,
      adjustmentReason: 'Vendor shipped 5 extra buffer units approved by plant manager.',
    });
    assert.equal(adjOk.nextItemReceived, 55);
    assert.equal(adjOk.nextAdjustmentQty, 5);
    assert.equal(computePendingDispatch(100, 50), 50);
    assert.equal(computePendingReceipt(50, 55), 0);

    // Cancelled dispatch blocked
    assert.throws(
      () =>
        validateGoodsReceiptInput(
          po,
          item,
          { ...disp, dispatchStatus: 'Cancelled' },
          {
            receiptNumber: 'GRN-CANC',
            receiptDate: '2026-06-09',
            receivedQty: 10,
            acceptedQty: 10,
            rejectedQty: 0,
          }
        ),
      /cancelled dispatch/i
    );
  });

  test('procurementService.ts uses ?? instead of || for acceptedQty zero preservation and syncs Completed line items', () => {
    const svc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/procurementService.ts'), 'utf-8');
    assert.doesNotMatch(svc, /acceptedQty:\s*Number\(input\.acceptedQty\s*\|\|\s*qty\)/);
    assert.match(svc, /validateDispatchInput/);
    assert.match(svc, /validateGoodsReceiptInput/);
    assert.match(svc, /batch\.update\(itemDoc\.ref,\s*\{\s*deliveryStatus:\s*'Completed'/);
  });
});
