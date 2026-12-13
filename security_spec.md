# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Strict Multi-Tenant Isolation**: Vendors may only read or mutate documents where `vendorId == caller.vendorId` and `companyId == caller.companyId`. Buyers may only access records within their `companyId` (and assigned `plantIds` when plant-scoped).
2. **No Self-Role Escalation**: Uninvited users registering themselves can only create `/users/{uid}` with `role: "pending"` and `status: "pending"`. Only an active `super_admin` (or the bootstrapped admin email `sspatil_b23@tx.vjti.ac.in` with `email_verified == true`) can assign or modify roles, `companyId`, `vendorId`, or `permissions`.
3. **Immutable Buyer PO Fields**: Vendors cannot create, delete, or modify PO numbers, `orderedQty`, `materialCode`, `unitPrice`, `lineAmount`, `companyId`, `plantId`, or `vendorId`.
4. **Quantity Conservation**: `dispatchedQty <= orderedQty + buyerAdjustmentQty` and `receivedQty <= dispatchedQty + buyerAdjustmentQty`. `pendingDispatchQty == orderedQty - dispatchedQty` and `pendingReceiptQty == dispatchedQty - receivedQty`.
5. **Terminal State Locking**: Once a PO reaches `poStatus == "Completed"` or `"Cancelled"`, non-admin edits to PO items, dispatches, or confirmations are denied.
6. **Append-Only Audit Trail**: `auditLogs` can only be created by authenticated active actors matching `actorUid == request.auth.uid`, and can never be updated or deleted.
7. **Server Timestamps**: All `createdAt` and `updatedAt` timestamps on protected records must equal `request.time`.

## 2. Adversarial Payloads ("Dirty Dozen")
1. **Self-Admin Registration**: User with unprivileged email creates `/users/{uid}` with `role: "super_admin"` -> `PERMISSION_DENIED`.
2. **Self-Role Escalation Update**: Buyer updates own `/users/{uid}` changing `role` to `"super_admin"` -> `PERMISSION_DENIED`.
3. **Spoofed Email Unverified**: Auth token has `email == "sspatil_b23@tx.vjti.ac.in"` and `email_verified: false` -> `PERMISSION_DENIED`.
4. **Cross-Vendor PO Read/List**: Vendor A queries `/purchaseOrders` without `vendorId == vendorA` or reads Vendor B's PO -> `PERMISSION_DENIED`.
5. **Vendor Modifying Ordered Quantity**: Vendor updates `/poItems/{itemId}` changing `orderedQty` or `unitPrice` -> `PERMISSION_DENIED`.
6. **Over-Dispatch Quantity**: Vendor creates/updates dispatch or `poItem` with `dispatchedQty > orderedQty` (no buyer adjustment) -> `PERMISSION_DENIED`.
7. **Over-Receipt Quantity**: Buyer updates `poItem` with `receivedQty > dispatchedQty` without `buyerAdjustmentQty` -> `PERMISSION_DENIED`.
8. **Shadow Field Injection**: Client sends extra ghost key `isApprovedBySystem: true` on `/invoices/{id}` -> `PERMISSION_DENIED`.
9. **ID Poisoning**: Client writes document with 300-character ID or invalid characters `../../admin` -> `PERMISSION_DENIED`.
10. **Vendor Self-Verifying Invoice**: Vendor updates `/invoices/{id}` setting `verificationStatus: "Verified"` -> `PERMISSION_DENIED`.
11. **Audit Log Tampering**: Any user (even Super Admin) attempts `update` or `delete` on `/auditLogs/{id}` -> `PERMISSION_DENIED`.
12. **Blanket Unscoped List**: Vendor attempts `getDocs(collection(db, 'dispatches'))` without `where('vendorId', '==', ...)` -> `PERMISSION_DENIED`.
