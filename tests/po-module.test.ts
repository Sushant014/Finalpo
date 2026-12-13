import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMonthAndWeek,
  computePendingDispatch,
  computePendingReceipt,
  deriveItemDeliveryStatus,
  derivePoDeliveryStatus,
  generateUniquePoRecordId,
  ID_PATTERN,
  validatePoEditConstraints,
} from '../src/utils/validation';

describe('Purchase Order Register Module Logic', () => {
  test('generates unique, Firestore-compliant PO record IDs', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 200; i += 1) {
      const id = generateUniquePoRecordId();
      assert.ok(id.startsWith('po_'), `Expected po_ prefix, got ${id}`);
      assert.ok(ID_PATTERN.test(id), `Invalid ID format: ${id}`);
      ids.add(id);
    }
    assert.equal(ids.size, 200);
  });

  test('computes Month and ISO Week automatically from Delivery Date', () => {
    assert.deepEqual(calculateMonthAndWeek('2026-01-01'), {
      month: 'Jan 2026',
      weekNumber: 1,
    });
    assert.deepEqual(calculateMonthAndWeek('2024-02-29'), {
      month: 'Feb 2024',
      weekNumber: 9,
    });
    assert.deepEqual(calculateMonthAndWeek('2026-12-31'), {
      month: 'Dec 2026',
      weekNumber: 53,
    });
    assert.deepEqual(calculateMonthAndWeek('2026-07-15'), {
      month: 'Jul 2026',
      weekNumber: 29,
    });
    assert.deepEqual(calculateMonthAndWeek(''), {
      month: '',
      weekNumber: 1,
    });
  });

  test('enforces Draft vs Issued vs Post-Dispatch PO edit constraints', () => {
    const draftPo = {
      poStatus: 'Draft' as const,
      poNumber: 'PO-2026-0001',
      plantId: 'plt_1',
      vendorId: 'vnd_1',
      totalDispatchedQty: 0,
    };
    const draftItems = [
      { id: 'poi_1', materialCode: 'MAT-1', dispatchedQty: 0 },
    ];

    // Draft allows changing PO Number, Plant, Vendor, and replacing items
    assert.doesNotThrow(() =>
      validatePoEditConstraints(draftPo, draftItems, {
        poNumber: 'PO-2026-0001-REV1',
        plantId: 'plt_2',
        vendorId: 'vnd_2',
        items: [
          { materialCode: 'MAT-2', shortText: 'New Cotton Canvas', orderedQty: 250 },
        ],
      })
    );

    // Issued PO locks Purchasing Document / PO Number
    const issuedPo = { ...draftPo, poStatus: 'Issued' as const };
    assert.throws(
      () =>
        validatePoEditConstraints(issuedPo, draftItems, {
          poNumber: 'PO-CHANGED',
          plantId: 'plt_1',
          vendorId: 'vnd_1',
          items: [{ id: 'poi_1', materialCode: 'MAT-1', shortText: 'Twill', orderedQty: 100 }],
        }),
      /PO Number cannot be changed/
    );

    // Dispatched PO locks plant/vendor and protects dispatched lines
    const dispatchedPo = {
      poStatus: 'In Progress' as const,
      poNumber: 'PO-2026-0002',
      plantId: 'plt_1',
      vendorId: 'vnd_1',
      totalDispatchedQty: 40,
    };
    const dispatchedItems = [
      { id: 'poi_1', materialCode: 'MAT-1', dispatchedQty: 40 },
      { id: 'poi_2', materialCode: 'MAT-2', dispatchedQty: 0 },
    ];

    // Can increase orderedQty, remove un-dispatched line, and add new line
    assert.doesNotThrow(() =>
      validatePoEditConstraints(dispatchedPo, dispatchedItems, {
        poNumber: 'PO-2026-0002',
        plantId: 'plt_1',
        vendorId: 'vnd_1',
        items: [
          { id: 'poi_1', materialCode: 'MAT-1', shortText: 'Twill', orderedQty: 80 },
          { materialCode: 'MAT-3', shortText: 'Packing Box', orderedQty: 50 },
        ],
      })
    );

    // Cannot reduce orderedQty below dispatchedQty
    assert.throws(
      () =>
        validatePoEditConstraints(dispatchedPo, dispatchedItems, {
          poNumber: 'PO-2026-0002',
          plantId: 'plt_1',
          vendorId: 'vnd_1',
          items: [
            { id: 'poi_1', materialCode: 'MAT-1', shortText: 'Twill', orderedQty: 30 },
          ],
        }),
      /cannot be less than dispatched qty/
    );

    // Cannot remove line with active dispatches
    assert.throws(
      () =>
        validatePoEditConstraints(dispatchedPo, dispatchedItems, {
          poNumber: 'PO-2026-0002',
          plantId: 'plt_1',
          vendorId: 'vnd_1',
          items: [
            { id: 'poi_2', materialCode: 'MAT-2', shortText: 'Other', orderedQty: 20 },
          ],
        }),
      /cannot be removed/
    );

    // Cannot edit Cancelled or Completed POs
    assert.throws(
      () =>
        validatePoEditConstraints(
          { ...draftPo, poStatus: 'Cancelled' },
          draftItems,
          {
            poNumber: 'PO-2026-0001',
            plantId: 'plt_1',
            vendorId: 'vnd_1',
            items: [{ id: 'poi_1', materialCode: 'MAT-1', shortText: 'Twill', orderedQty: 10 }],
          }
        ),
      /Cannot edit a cancelled/
    );
  });

  test('maintains pending dispatch, pending receipt, and cancellation status invariants', () => {
    assert.equal(computePendingDispatch(100, 35), 65);
    assert.equal(computePendingReceipt(35, 20), 15);
    assert.equal(
      deriveItemDeliveryStatus(100, 0, 0, '2099-01-01', true, false),
      'Cancelled'
    );
    assert.equal(
      derivePoDeliveryStatus(
        [{ orderedQty: 100, dispatchedQty: 0, receivedQty: 0 }],
        '2099-01-01',
        'Cancelled',
        false
      ),
      'Cancelled'
    );
  });
});
