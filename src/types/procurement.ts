export type UserRole = 'super_admin' | 'buyer' | 'vendor' | 'pending';
export type UserStatus = 'active' | 'inactive' | 'pending';

export type PoStatus =
  | 'Draft'
  | 'Issued'
  | 'Confirmed'
  | 'In Progress'
  | 'Completed'
  | 'Cancelled';

export type VendorConfirmationStatus =
  | 'Pending confirmation'
  | 'Accepted'
  | 'Rejected'
  | 'Amendment requested'
  | 'Buyer review required';

export type DeliveryStatus =
  | 'Not dispatched'
  | 'Partially dispatched'
  | 'Fully dispatched'
  | 'In transit'
  | 'Partially received'
  | 'Fully received'
  | 'Completed'
  | 'Overdue'
  | 'Cancelled';

export type DispatchStatus =
  | 'Dispatched'
  | 'In Transit'
  | 'Arrived'
  | 'Partially Received'
  | 'Fully Received'
  | 'Overdue'
  | 'Cancelled';

export type InvoiceVerificationStatus =
  | 'Pending Verification'
  | 'Verified'
  | 'Approved'
  | 'Rejected'
  | 'On Hold';

export type AmendmentType =
  | 'Quantity'
  | 'Delivery Date'
  | 'Price'
  | 'Specification'
  | 'Cancellation';

export type AmendmentStatus = 'Pending' | 'Approved' | 'Rejected';

export type NotificationEventType =
  | 'NEW_PO_ISSUED'
  | 'PO_CONFIRMED'
  | 'PO_REJECTED'
  | 'AMENDMENT_REQUESTED'
  | 'AMENDMENT_REVIEWED'
  | 'DELIVERY_DATE_CHANGED'
  | 'DISPATCH_CREATED'
  | 'DISPATCH_OVERDUE'
  | 'INVOICE_UPLOADED'
  | 'INVOICE_VERIFIED'
  | 'INVOICE_REJECTED'
  | 'DELIVERY_COMPLETED'
  | 'REMARK_POSTED';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  companyId: string;
  vendorId: string;
  plantIds: string[];
  permissions: string[];
  phone?: string;
  department?: string;
  inviteId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface UserInvite {
  id: string;
  email: string;
  displayName: string;
  role: 'super_admin' | 'buyer' | 'vendor';
  companyId: string;
  vendorId: string;
  plantIds: string[];
  permissions: string[];
  autoActivate?: boolean;
  status: 'pending' | 'claimed' | 'revoked';
  claimedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface Company {
  id: string;
  code: string;
  name: string;
  taxId?: string;
  currency: string;
  address?: string;
  city?: string;
  country?: string;
  contactEmail?: string;
  contactPhone?: string;
  status: 'active' | 'inactive';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface Vendor {
  id: string;
  companyId: string;
  vendorCode: string;
  name: string;
  supplyingPlant?: string;
  email: string;
  phone?: string;
  contactPerson?: string;
  address?: string;
  city?: string;
  country?: string;
  gstVatNumber?: string;
  paymentTerms?: string;
  status: 'active' | 'pending_approval' | 'inactive';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface Plant {
  id: string;
  companyId: string;
  plantCode: string;
  name: string;
  location?: string;
  address?: string;
  city?: string;
  country?: string;
  managerName?: string;
  contactEmail?: string;
  status: 'active' | 'inactive';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface Material {
  id: string;
  companyId: string;
  materialCode: string;
  eanUpc?: string;
  shortText: string;
  sp?: string;
  size?: string;
  pattern?: string;
  materialGroup: string;
  uom: string;
  standardUnitPrice?: number;
  currency?: string;
  status: 'active' | 'inactive';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface PurchaseOrder {
  id: string;
  companyId: string;
  buyerCompanyName: string;
  plantId: string;
  plantCode: string;
  plantName: string;
  deliveryPlantId?: string;
  deliveryPlant?: string;
  vendorId: string;
  vendorCode: string;
  vendorName: string;
  supplyingPlant?: string;
  poNumber: string;
  poCreationDate: string;
  poApprovalDate?: string;
  expectedDeliveryDate: string;
  month?: string;
  weekNumber?: number;
  materialGroup?: string;
  currency: string;
  paymentTerms?: string;
  buyerRemarks?: string;
  cancellationReason?: string;
  poStatus: PoStatus;
  vendorConfirmationStatus: VendorConfirmationStatus;
  deliveryStatus: DeliveryStatus;
  totalOrderedQty: number;
  totalDispatchedQty: number;
  totalReceivedQty: number;
  totalAmount: number;
  itemCount: number;
  completionVerified: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface PoItem {
  id: string;
  poId: string;
  poNumber: string;
  companyId: string;
  plantId: string;
  vendorId: string;
  lineNumber: number;
  eanUpc?: string;
  materialId?: string;
  materialCode: string;
  shortText: string;
  sp?: string;
  size?: string;
  pattern?: string;
  materialGroup?: string;
  orderedQty: number;
  dispatchedQty: number;
  receivedQty: number;
  pendingDispatchQty: number;
  pendingReceiptQty: number;
  uom: string;
  unitPrice: number;
  lineAmount: number;
  expectedDeliveryDate?: string;
  buyerRemarks?: string;
  deliveryStatus: DeliveryStatus;
  buyerAdjustmentQty: number;
  buyerAdjustmentReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface PoConfirmation {
  id: string;
  poId: string;
  poNumber: string;
  companyId: string;
  vendorId: string;
  action: VendorConfirmationStatus;
  remarks?: string;
  confirmedDeliveryDate?: string;
  actorUid: string;
  actorName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface AmendmentRequest {
  id: string;
  poId: string;
  poNumber: string;
  poItemId?: string;
  companyId: string;
  vendorId: string;
  requestType: AmendmentType;
  currentValue?: string;
  requestedValue: string;
  reason: string;
  status: AmendmentStatus;
  buyerDecisionRemarks?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface DeliverySchedule {
  id: string;
  poId: string;
  poNumber: string;
  poItemId?: string;
  companyId: string;
  vendorId: string;
  promisedDate: string;
  plannedQty: number;
  status: 'Proposed' | 'Confirmed' | 'Revised' | 'Completed';
  remarks?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface DispatchRecord {
  id: string;
  dispatchNumber: string;
  poId: string;
  poNumber: string;
  poItemId: string;
  materialCode: string;
  shortText: string;
  companyId: string;
  plantId: string;
  vendorId: string;
  dispatchDate: string;
  dispatchQty: number;
  receivedQty: number;
  transporterName: string;
  vehicleNumber?: string;
  trackingNumber?: string;
  expectedArrivalDate?: string;
  documentUrl?: string;
  documentName?: string;
  vendorRemarks?: string;
  dispatchStatus: DispatchStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface GoodsReceipt {
  id: string;
  receiptNumber: string;
  poId: string;
  poNumber: string;
  poItemId: string;
  dispatchId: string;
  dispatchNumber: string;
  companyId: string;
  plantId: string;
  vendorId: string;
  receiptDate: string;
  receivedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  qualityStatus: 'Accepted' | 'Conditional' | 'Rejected';
  remarks?: string;
  isBuyerAdjustment: boolean;
  adjustmentReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  poId: string;
  poNumber: string;
  dispatchId?: string;
  dispatchNumber?: string;
  companyId: string;
  plantId: string;
  vendorId: string;
  invoiceAmount: number;
  taxRate?: number;
  taxAmount: number;
  totalInvoiceAmount: number;
  currency: string;
  taxDetails?: string;
  fileUrl?: string;
  fileName?: string;
  supportingDocUrl?: string;
  supportingDocName?: string;
  supportingDocNotes?: string;
  submissionDate: string;
  verificationStatus: InvoiceVerificationStatus;
  buyerVerificationRemarks?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface RemarkMessage {
  id: string;
  poId: string;
  poNumber: string;
  companyId: string;
  vendorId: string;
  senderUid: string;
  senderName: string;
  senderRole: 'super_admin' | 'buyer' | 'vendor';
  subject: string;
  message: string;
  category: 'General' | 'Delivery' | 'Quality' | 'Invoice' | 'Amendment';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface NotificationItem {
  id: string;
  companyId: string;
  vendorId?: string;
  targetRole: 'super_admin' | 'buyer' | 'vendor' | 'all';
  targetUid?: string;
  eventType: NotificationEventType;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  poNumber?: string;
  isRead: boolean;
  emailDispatched: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface AuditLogEntry {
  id: string;
  companyId?: string;
  vendorId?: string;
  actorUid: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  details?: string;
  createdAt?: unknown;
  createdBy: string;
}

export interface SystemSettings {
  id: string;
  companyId?: string;
  defaultCurrency: string;
  defaultPaymentTerms?: string;
  requireCompletionVerification: boolean;
  allowOverDispatchAdjustment: boolean;
  emailNotificationsEnabled: boolean;
  overdueGraceDays: number;
  poNumberPrefix: string;
  updatedAt?: unknown;
  updatedBy: string;
}

export type BuyerNavRoute =
  | 'dashboard'
  | 'purchase_orders'
  | 'create_po'
  | 'vendors'
  | 'plants'
  | 'materials'
  | 'delivery_tracking'
  | 'dispatch_monitoring'
  | 'invoices'
  | 'reports'
  | 'notifications'
  | 'users'
  | 'audit_logs'
  | 'settings';

export type VendorNavRoute =
  | 'v_dashboard'
  | 'v_purchase_orders'
  | 'v_po_confirmation'
  | 'v_delivery_schedule'
  | 'v_dispatch_management'
  | 'v_invoices'
  | 'v_delivery_updates'
  | 'v_amendments'
  | 'v_remarks'
  | 'v_order_history'
  | 'v_reports'
  | 'v_profile';

export type AppRoute = BuyerNavRoute | VendorNavRoute;
