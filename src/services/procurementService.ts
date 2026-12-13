import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, handleFirestoreError, OperationType, storage } from '../firebase';
import {
  AmendmentRequest,
  AmendmentType,
  Company,
  DeliverySchedule,
  DispatchRecord,
  DispatchStatus,
  GoodsReceipt,
  InvoiceRecord,
  InvoiceVerificationStatus,
  Material,
  NotificationEventType,
  Plant,
  PoItem,
  PoStatus,
  PurchaseOrder,
  RemarkMessage,
  SystemSettings,
  UserInvite,
  UserProfile,
  UserRole,
  UserStatus,
  Vendor,
  VendorConfirmationStatus,
} from '../types/procurement';
import {
  calculateMonthAndWeek,
  clampStr,
  computePendingDispatch,
  computePendingReceipt,
  deriveItemDeliveryStatus,
  derivePoDeliveryStatus,
  generateDocId,
  generateUniquePoRecordId,
  getISOWeek,
  getMonthLabel,
  isValidEntityId,
  validateAttachmentFile,
  validateDispatchInput,
  validateGoodsReceiptInput,
  validateInvoiceInput,
  validatePoEditConstraints,
} from '../utils/validation';
import { ParsedPoImportRow } from './excelPdfService';

export { calculateMonthAndWeek, generateUniquePoRecordId };

async function triggerEmailRelay(payload: {
  to?: string[];
  subject: string;
  eventType: NotificationEventType;
  poNumber?: string;
  body: string;
}): Promise<boolean> {
  try {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return false;
    const resp = await fetch('/api/notifications/email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) return false;
    const data = (await resp.json()) as { dispatched?: boolean };
    return Boolean(data.dispatched);
  } catch {
    return false;
  }
}

export async function recordAuditLog(
  actor: UserProfile,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
  opts?: { companyId?: string; vendorId?: string; details?: string }
): Promise<void> {
  const id = generateDocId('aud');
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      id,
      companyId: clampStr(opts?.companyId ?? actor.companyId, 128),
      vendorId: clampStr(opts?.vendorId ?? actor.vendorId, 128),
      actorUid: actor.uid,
      actorEmail: clampStr(actor.email, 200),
      actorRole: actor.role,
      action: clampStr(action, 100),
      entityType: clampStr(entityType, 64),
      entityId: clampStr(entityId, 128),
      summary: clampStr(summary, 400),
      details: clampStr(opts?.details ?? '', 1500),
      createdAt: serverTimestamp(),
      createdBy: actor.uid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `auditLogs/${id}`);
  }
}

export async function createNotification(
  actor: UserProfile,
  input: {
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
    recipientEmails?: string[];
  }
): Promise<void> {
  const id = generateDocId('ntf');
  const emailDispatched = await triggerEmailRelay({
    to: input.recipientEmails,
    subject: input.title,
    eventType: input.eventType,
    poNumber: input.poNumber,
    body: input.message,
  });

  try {
    await setDoc(doc(db, 'notifications', id), {
      id,
      companyId: input.companyId,
      vendorId: clampStr(input.vendorId, 128),
      targetRole: input.targetRole,
      targetUid: clampStr(input.targetUid, 128),
      eventType: input.eventType,
      title: clampStr(input.title, 160),
      message: clampStr(input.message, 600),
      entityType: clampStr(input.entityType, 40),
      entityId: clampStr(input.entityId, 128),
      poNumber: clampStr(input.poNumber, 64),
      isRead: false,
      emailDispatched,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: actor.uid,
      updatedBy: actor.uid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notifications/${id}`);
  }
}

export async function markNotificationRead(actor: UserProfile, notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      isRead: true,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function uploadAttachment(
  companyId: string,
  vendorId: string,
  category: 'dispatches' | 'invoices',
  file: File
): Promise<{ url: string; name: string }> {
  validateAttachmentFile(file);
  const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const storageRef = ref(storage, `companies/${companyId}/vendors/${vendorId}/${category}/${safeName}`);
  try {
    await uploadBytes(storageRef, file, {
      contentType: file.type || undefined,
    });
    const url = await getDownloadURL(storageRef);
    return { url, name: file.name };
  } catch (error) {
    const code = (error as { code?: string })?.code || '';
    if (code === 'storage/unauthorized') {
      throw new Error('File upload rejected by Firebase Storage rules. Verify your account permissions and 15 MB size limit.');
    }
    throw new Error(
      `Failed to upload attachment "${file.name}": ${error instanceof Error ? error.message : 'Storage error'}`
    );
  }
}

// =========================================================================
// MASTER DATA & WORKSPACE INITIALIZATION
// =========================================================================

export async function initializeWorkspaceDefaults(actor: UserProfile): Promise<{ companyId: string }> {
  const batch = writeBatch(db);
  const companyId = 'comp_default_erp';
  const plant1Id = 'plt_main_01';
  const plant2Id = 'plt_west_02';
  const vendor1Id = 'vnd_alpha_101';
  const vendor2Id = 'vnd_apex_102';

  batch.set(doc(db, 'companies', companyId), {
    id: companyId,
    code: 'CORP-01',
    name: 'Global Manufacturing Corp',
    taxId: 'TAX-99041200',
    currency: 'USD',
    address: '400 Industrial Parkway',
    city: 'Chicago',
    country: 'United States',
    contactEmail: actor.email,
    contactPhone: '+1-312-555-0140',
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: actor.uid,
    updatedBy: actor.uid,
  });

  batch.set(doc(db, 'plants', plant1Id), {
    id: plant1Id,
    companyId,
    plantCode: 'PLT-01',
    name: 'Chicago Central Assembly Plant',
    location: 'North Wing Dock A',
    address: '400 Industrial Parkway',
    city: 'Chicago',
    country: 'United States',
    managerName: 'Plant Operations Lead',
    contactEmail: actor.email,
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: actor.uid,
    updatedBy: actor.uid,
  });

  batch.set(doc(db, 'plants', plant2Id), {
    id: plant2Id,
    companyId,
    plantCode: 'PLT-02',
    name: 'Austin Distribution Hub',
    location: 'South Logistics Bay',
    address: '820 Logistics Blvd',
    city: 'Austin',
    country: 'United States',
    managerName: 'Distribution Manager',
    contactEmail: actor.email,
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: actor.uid,
    updatedBy: actor.uid,
  });

  batch.set(doc(db, 'vendors', vendor1Id), {
    id: vendor1Id,
    companyId,
    vendorCode: 'VND-101',
    name: 'Precision Textiles & Fabrics Ltd',
    supplyingPlant: 'Surat Mill Unit 4',
    email: 'dispatch@precisiontextiles.example.com',
    phone: '+1-415-555-0192',
    contactPerson: 'A. Mehta',
    address: '120 Mill Road',
    city: 'Surat',
    country: 'India',
    gstVatNumber: '24AABCP1234F1Z5',
    paymentTerms: 'Net 30',
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: actor.uid,
    updatedBy: actor.uid,
  });

  batch.set(doc(db, 'vendors', vendor2Id), {
    id: vendor2Id,
    companyId,
    vendorCode: 'VND-102',
    name: 'Apex Packaging & Components Co',
    supplyingPlant: 'Newark Plant B',
    email: 'orders@apexcomponents.example.com',
    phone: '+1-973-555-0118',
    contactPerson: 'M. Carter',
    address: '75 Harbor Way',
    city: 'Newark',
    country: 'United States',
    gstVatNumber: 'US-8829104',
    paymentTerms: 'Net 45',
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: actor.uid,
    updatedBy: actor.uid,
  });

  const sampleMaterials = [
    {
      id: 'mat_twill_1001',
      materialCode: 'MAT-1001',
      eanUpc: '8901234567890',
      shortText: 'Industrial Cotton Twill Fabric 280GSM',
      sp: 'SP-440',
      size: '150cm',
      pattern: 'Solid Navy',
      materialGroup: 'Textiles',
      uom: 'MTR',
      standardUnitPrice: 12.5,
    },
    {
      id: 'mat_denim_1002',
      materialCode: 'MAT-1002',
      eanUpc: '8901234567891',
      shortText: 'Heavyweight Selvedge Canvas Roll',
      sp: 'SP-510',
      size: '160cm',
      pattern: 'Indigo Weave',
      materialGroup: 'Textiles',
      uom: 'MTR',
      standardUnitPrice: 18.0,
    },
    {
      id: 'mat_box_2001',
      materialCode: 'MAT-2001',
      eanUpc: '8901234567905',
      shortText: '5-Ply Corrugated Export Carton',
      sp: 'SP-220',
      size: '60x40x40cm',
      pattern: 'Kraft Plain',
      materialGroup: 'Packaging',
      uom: 'PCS',
      standardUnitPrice: 2.4,
    },
  ];

  sampleMaterials.forEach((m) => {
    batch.set(doc(db, 'materials', m.id), {
      ...m,
      companyId,
      currency: 'USD',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: actor.uid,
      updatedBy: actor.uid,
    });
  });

  batch.set(doc(db, 'systemSettings', 'global'), {
    id: 'global',
    companyId,
    defaultCurrency: 'USD',
    defaultPaymentTerms: 'Net 30',
    requireCompletionVerification: true,
    allowOverDispatchAdjustment: false,
    emailNotificationsEnabled: true,
    overdueGraceDays: 2,
    poNumberPrefix: 'PO-2026-',
    updatedAt: serverTimestamp(),
    updatedBy: actor.uid,
  });

  if (actor.companyId === '') {
    batch.update(doc(db, 'users', actor.uid), {
      companyId,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
  }

  try {
    await batch.commit();
    await recordAuditLog(actor, 'INITIALIZE_WORKSPACE', 'company', companyId, 'Initialized enterprise master data (company, plants, vendors, materials, settings).', { companyId });
    return { companyId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'companies/comp_default_erp');
  }
}

export async function saveCompany(
  actor: UserProfile,
  data: Omit<Company, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>,
  existingId?: string
): Promise<string> {
  const id = existingId || generateDocId('comp');
  try {
    if (existingId) {
      await updateDoc(doc(db, 'companies', id), {
        code: clampStr(data.code, 32),
        name: clampStr(data.name, 160),
        taxId: clampStr(data.taxId, 64),
        currency: clampStr(data.currency, 8),
        address: clampStr(data.address, 300),
        city: clampStr(data.city, 100),
        country: clampStr(data.country, 100),
        contactEmail: clampStr(data.contactEmail, 200),
        contactPhone: clampStr(data.contactPhone, 40),
        status: data.status,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });
    } else {
      await setDoc(doc(db, 'companies', id), {
        id,
        code: clampStr(data.code, 32),
        name: clampStr(data.name, 160),
        taxId: clampStr(data.taxId, 64),
        currency: clampStr(data.currency, 8),
        address: clampStr(data.address, 300),
        city: clampStr(data.city, 100),
        country: clampStr(data.country, 100),
        contactEmail: clampStr(data.contactEmail, 200),
        contactPhone: clampStr(data.contactPhone, 40),
        status: data.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: actor.uid,
        updatedBy: actor.uid,
      });
    }
    await recordAuditLog(actor, existingId ? 'UPDATE_COMPANY' : 'CREATE_COMPANY', 'company', id, `${existingId ? 'Updated' : 'Created'} company ${data.code} - ${data.name}`, { companyId: id });
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `companies/${id}`);
  }
}

export async function saveVendor(
  actor: UserProfile,
  data: Omit<Vendor, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>,
  existingId?: string
): Promise<string> {
  const id = existingId || generateDocId('vnd');
  try {
    if (existingId) {
      await updateDoc(doc(db, 'vendors', id), {
        vendorCode: clampStr(data.vendorCode, 40),
        name: clampStr(data.name, 160),
        supplyingPlant: clampStr(data.supplyingPlant, 120),
        email: clampStr(data.email.toLowerCase(), 200),
        phone: clampStr(data.phone, 40),
        contactPerson: clampStr(data.contactPerson, 120),
        address: clampStr(data.address, 300),
        city: clampStr(data.city, 100),
        country: clampStr(data.country, 100),
        gstVatNumber: clampStr(data.gstVatNumber, 64),
        paymentTerms: clampStr(data.paymentTerms, 80),
        status: data.status,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });
    } else {
      await setDoc(doc(db, 'vendors', id), {
        id,
        companyId: data.companyId,
        vendorCode: clampStr(data.vendorCode, 40),
        name: clampStr(data.name, 160),
        supplyingPlant: clampStr(data.supplyingPlant, 120),
        email: clampStr(data.email.toLowerCase(), 200),
        phone: clampStr(data.phone, 40),
        contactPerson: clampStr(data.contactPerson, 120),
        address: clampStr(data.address, 300),
        city: clampStr(data.city, 100),
        country: clampStr(data.country, 100),
        gstVatNumber: clampStr(data.gstVatNumber, 64),
        paymentTerms: clampStr(data.paymentTerms, 80),
        status: data.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: actor.uid,
        updatedBy: actor.uid,
      });
    }
    await recordAuditLog(actor, existingId ? 'UPDATE_VENDOR' : 'CREATE_VENDOR', 'vendor', id, `${existingId ? 'Updated' : 'Created'} vendor ${data.vendorCode} (${data.status})`, { companyId: data.companyId, vendorId: id });
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `vendors/${id}`);
  }
}

export async function updateVendorOwnProfile(
  actor: UserProfile,
  vendorId: string,
  updates: {
    supplyingPlant?: string;
    phone?: string;
    contactPerson?: string;
    address?: string;
    city?: string;
    country?: string;
  }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'vendors', vendorId), {
      supplyingPlant: clampStr(updates.supplyingPlant, 120),
      phone: clampStr(updates.phone, 40),
      contactPerson: clampStr(updates.contactPerson, 120),
      address: clampStr(updates.address, 300),
      city: clampStr(updates.city, 100),
      country: clampStr(updates.country, 100),
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
    await recordAuditLog(actor, 'VENDOR_PROFILE_UPDATE', 'vendor', vendorId, `Vendor updated contact & facility profile.`, { vendorId });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `vendors/${vendorId}`);
  }
}

export async function savePlant(
  actor: UserProfile,
  data: Omit<Plant, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>,
  existingId?: string
): Promise<string> {
  const id = existingId || generateDocId('plt');
  try {
    if (existingId) {
      await updateDoc(doc(db, 'plants', id), {
        plantCode: clampStr(data.plantCode, 40),
        name: clampStr(data.name, 160),
        location: clampStr(data.location, 160),
        address: clampStr(data.address, 300),
        city: clampStr(data.city, 100),
        country: clampStr(data.country, 100),
        managerName: clampStr(data.managerName, 120),
        contactEmail: clampStr(data.contactEmail, 200),
        status: data.status,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });
    } else {
      await setDoc(doc(db, 'plants', id), {
        id,
        companyId: data.companyId,
        plantCode: clampStr(data.plantCode, 40),
        name: clampStr(data.name, 160),
        location: clampStr(data.location, 160),
        address: clampStr(data.address, 300),
        city: clampStr(data.city, 100),
        country: clampStr(data.country, 100),
        managerName: clampStr(data.managerName, 120),
        contactEmail: clampStr(data.contactEmail, 200),
        status: data.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: actor.uid,
        updatedBy: actor.uid,
      });
    }
    await recordAuditLog(actor, existingId ? 'UPDATE_PLANT' : 'CREATE_PLANT', 'plant', id, `${existingId ? 'Updated' : 'Created'} plant ${data.plantCode} - ${data.name}`, { companyId: data.companyId });
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `plants/${id}`);
  }
}

export async function saveMaterial(
  actor: UserProfile,
  data: Omit<Material, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>,
  existingId?: string
): Promise<string> {
  const id = existingId || generateDocId('mat');
  try {
    if (existingId) {
      await updateDoc(doc(db, 'materials', id), {
        materialCode: clampStr(data.materialCode, 64),
        eanUpc: clampStr(data.eanUpc, 64),
        shortText: clampStr(data.shortText, 200),
        sp: clampStr(data.sp, 64),
        size: clampStr(data.size, 64),
        pattern: clampStr(data.pattern, 80),
        materialGroup: clampStr(data.materialGroup, 80),
        uom: clampStr(data.uom, 20),
        standardUnitPrice: Number(data.standardUnitPrice || 0),
        currency: clampStr(data.currency || 'USD', 8),
        status: data.status,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });
    } else {
      await setDoc(doc(db, 'materials', id), {
        id,
        companyId: data.companyId,
        materialCode: clampStr(data.materialCode, 64),
        eanUpc: clampStr(data.eanUpc, 64),
        shortText: clampStr(data.shortText, 200),
        sp: clampStr(data.sp, 64),
        size: clampStr(data.size, 64),
        pattern: clampStr(data.pattern, 80),
        materialGroup: clampStr(data.materialGroup, 80),
        uom: clampStr(data.uom, 20),
        standardUnitPrice: Number(data.standardUnitPrice || 0),
        currency: clampStr(data.currency || 'USD', 8),
        status: data.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: actor.uid,
        updatedBy: actor.uid,
      });
    }
    await recordAuditLog(actor, existingId ? 'UPDATE_MATERIAL' : 'CREATE_MATERIAL', 'material', id, `${existingId ? 'Updated' : 'Created'} material ${data.materialCode}`, { companyId: data.companyId });
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `materials/${id}`);
  }
}

// =========================================================================
// USER & INVITE MANAGEMENT (RBAC)
// =========================================================================

export async function createUserInvite(
  actor: UserProfile,
  input: {
    email: string;
    displayName: string;
    role: 'super_admin' | 'buyer' | 'vendor';
    companyId: string;
    vendorId: string;
    plantIds: string[];
    permissions: string[];
    autoActivate?: boolean;
  }
): Promise<string> {
  const id = generateDocId('inv');
  const normalizedEmail = input.email.trim().toLowerCase();
  try {
    await setDoc(doc(db, 'userInvites', id), {
      id,
      email: clampStr(normalizedEmail, 200),
      displayName: clampStr(input.displayName, 120),
      role: input.role,
      companyId: clampStr(input.companyId, 128),
      vendorId: clampStr(input.vendorId, 128),
      plantIds: input.plantIds.slice(0, 50),
      permissions: input.permissions.slice(0, 30),
      autoActivate: input.autoActivate ?? true,
      status: 'pending',
      claimedBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: actor.uid,
      updatedBy: actor.uid,
    });
    await recordAuditLog(actor, 'CREATE_USER_INVITE', 'userInvite', id, `Invited ${normalizedEmail} as ${input.role}`, { companyId: input.companyId, vendorId: input.vendorId });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `userInvites/${id}`);
  }
}

export async function updateUserAccess(
  actor: UserProfile,
  targetUid: string,
  updates: {
    role: UserRole;
    status: UserStatus;
    companyId: string;
    vendorId: string;
    plantIds: string[];
    permissions: string[];
  }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role: updates.role,
      status: updates.status,
      companyId: clampStr(updates.companyId, 128),
      vendorId: clampStr(updates.vendorId, 128),
      plantIds: updates.plantIds.slice(0, 50),
      permissions: updates.permissions.slice(0, 30),
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
    await recordAuditLog(actor, 'UPDATE_USER_ACCESS', 'user', targetUid, `Updated user ${targetUid} -> role=${updates.role}, status=${updates.status}`, { companyId: updates.companyId, vendorId: updates.vendorId });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function revokeInvite(actor: UserProfile, inviteId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'userInvites', inviteId), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
    await recordAuditLog(actor, 'REVOKE_INVITE', 'userInvite', inviteId, `Revoked invite ${inviteId}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `userInvites/${inviteId}`);
  }
}

export async function saveSystemSettings(
  actor: UserProfile,
  settings: Omit<SystemSettings, 'id' | 'updatedAt' | 'updatedBy'>
): Promise<void> {
  const refDoc = doc(db, 'systemSettings', 'global');
  try {
    const snap = await getDoc(refDoc);
    const payload = {
      id: 'global',
      companyId: clampStr(settings.companyId || actor.companyId || '', 128),
      defaultCurrency: clampStr(settings.defaultCurrency, 8),
      defaultPaymentTerms: clampStr(settings.defaultPaymentTerms, 80),
      requireCompletionVerification: Boolean(settings.requireCompletionVerification),
      allowOverDispatchAdjustment: Boolean(settings.allowOverDispatchAdjustment),
      emailNotificationsEnabled: Boolean(settings.emailNotificationsEnabled),
      overdueGraceDays: Math.min(90, Math.max(0, Number(settings.overdueGraceDays || 0))),
      poNumberPrefix: clampStr(settings.poNumberPrefix, 16),
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    };
    if (snap.exists()) {
      await updateDoc(refDoc, payload);
    } else {
      await setDoc(refDoc, payload);
    }
    await recordAuditLog(actor, 'UPDATE_SETTINGS', 'systemSetting', 'global', 'Updated procurement system settings');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'systemSettings/global');
  }
}

// =========================================================================
// PURCHASE ORDER CREATION, BULK IMPORT, AND MANAGEMENT
// =========================================================================

export interface NewPoLineInput {
  id?: string;
  eanUpc?: string;
  materialId?: string;
  materialCode: string;
  shortText: string;
  sp?: string;
  size?: string;
  pattern?: string;
  materialGroup?: string;
  orderedQty: number;
  uom: string;
  unitPrice: number;
  expectedDeliveryDate?: string;
  buyerRemarks?: string;
}

export interface CreatePoInput {
  recordId?: string;
  company: Company;
  plant: Plant;
  deliveryPlantId?: string;
  deliveryPlant?: string;
  vendor: Vendor;
  supplyingPlant?: string;
  poNumber: string;
  poCreationDate: string;
  poApprovalDate?: string;
  expectedDeliveryDate: string;
  materialGroup?: string;
  currency: string;
  paymentTerms?: string;
  buyerRemarks?: string;
  issueImmediately: boolean;
  items: NewPoLineInput[];
}

export type UpdatePoInput = Omit<CreatePoInput, 'recordId'>;

export async function createPurchaseOrder(actor: UserProfile, input: CreatePoInput): Promise<string> {
  const poNumber = clampStr(input.poNumber, 64);
  if (!poNumber || input.items.length === 0) {
    throw new Error('Purchasing Document / PO Number and at least one material line item are required.');
  }
  if (input.items.some((l) => !l.materialCode.trim() || !l.shortText.trim() || Number(l.orderedQty) <= 0)) {
    throw new Error('Every line item requires Material Code, Short Text, and Ordered Qty > 0.');
  }

  // Prevent duplicate PO numbers in the same company
  try {
    const dupQ = query(
      collection(db, 'purchaseOrders'),
      where('companyId', '==', input.company.id),
      where('poNumber', '==', poNumber),
      limit(1)
    );
    const dupSnap = await getDocs(dupQ);
    if (!dupSnap.empty) {
      throw new Error(`Purchase Order "${poNumber}" already exists.`);
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('already exists')) throw err;
    handleFirestoreError(err, OperationType.LIST, 'purchaseOrders');
  }

  const candidateId = input.recordId?.trim();
  const poId = candidateId && isValidEntityId(candidateId) ? candidateId : generateUniquePoRecordId();
  const batch = writeBatch(db);

  let totalOrderedQty = 0;
  let totalAmount = 0;
  const poStatus: PoStatus = input.issueImmediately ? 'Issued' : 'Draft';
  const { month, weekNumber } = calculateMonthAndWeek(input.expectedDeliveryDate);

  input.items.forEach((line, index) => {
    const qty = Number(line.orderedQty);
    const price = Number(line.unitPrice || 0);
    const lineAmt = Number((qty * price).toFixed(2));
    totalOrderedQty += qty;
    totalAmount += lineAmt;

    const itemId = generateDocId('poi');
    const itemExpected = line.expectedDeliveryDate || input.expectedDeliveryDate;
    batch.set(doc(db, 'poItems', itemId), {
      id: itemId,
      poId,
      poNumber,
      companyId: input.company.id,
      plantId: input.plant.id,
      vendorId: input.vendor.id,
      lineNumber: index + 1,
      eanUpc: clampStr(line.eanUpc, 64),
      materialId: clampStr(line.materialId, 128),
      materialCode: clampStr(line.materialCode, 64),
      shortText: clampStr(line.shortText, 200),
      sp: clampStr(line.sp, 64),
      size: clampStr(line.size, 64),
      pattern: clampStr(line.pattern, 80),
      materialGroup: clampStr(line.materialGroup || input.materialGroup, 80),
      orderedQty: qty,
      dispatchedQty: 0,
      receivedQty: 0,
      pendingDispatchQty: qty,
      pendingReceiptQty: 0,
      uom: clampStr(line.uom, 20),
      unitPrice: price,
      lineAmount: lineAmt,
      expectedDeliveryDate: clampStr(itemExpected, 32),
      buyerRemarks: clampStr(line.buyerRemarks, 500),
      deliveryStatus: 'Not dispatched',
      buyerAdjustmentQty: 0,
      buyerAdjustmentReason: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: actor.uid,
      updatedBy: actor.uid,
    });
  });

  const resolvedDeliveryPlantId = clampStr(input.deliveryPlantId ?? input.plant.id, 128);
  const resolvedDeliveryPlant = clampStr(
    input.deliveryPlant || `${input.plant.plantCode} - ${input.plant.name}`,
    160
  );
  const resolvedSupplyingPlant = clampStr(input.supplyingPlant ?? input.vendor.supplyingPlant, 120);
  const resolvedApprovalDate = clampStr(
    input.poApprovalDate || (input.issueImmediately ? input.poCreationDate : ''),
    32
  );

  const poPayload = {
    id: poId,
    companyId: input.company.id,
    buyerCompanyName: clampStr(input.company.name, 160),
    plantId: input.plant.id,
    plantCode: clampStr(input.plant.plantCode, 40),
    plantName: clampStr(input.plant.name, 160),
    deliveryPlantId: resolvedDeliveryPlantId,
    deliveryPlant: resolvedDeliveryPlant,
    vendorId: input.vendor.id,
    vendorCode: clampStr(input.vendor.vendorCode, 40),
    vendorName: clampStr(input.vendor.name, 160),
    supplyingPlant: resolvedSupplyingPlant,
    poNumber,
    poCreationDate: clampStr(input.poCreationDate, 32),
    poApprovalDate: resolvedApprovalDate,
    expectedDeliveryDate: clampStr(input.expectedDeliveryDate, 32),
    month,
    weekNumber,
    materialGroup: clampStr(input.materialGroup || input.items[0]?.materialGroup || 'General', 80),
    currency: clampStr(input.currency, 8),
    paymentTerms: clampStr(input.paymentTerms || input.vendor.paymentTerms || 'Net 30', 80),
    buyerRemarks: clampStr(input.buyerRemarks, 1000),
    cancellationReason: '',
    poStatus,
    vendorConfirmationStatus: 'Pending confirmation',
    deliveryStatus: 'Not dispatched',
    totalOrderedQty: Number(totalOrderedQty.toFixed(4)),
    totalDispatchedQty: 0,
    totalReceivedQty: 0,
    totalAmount: Number(totalAmount.toFixed(2)),
    itemCount: input.items.length,
    completionVerified: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: actor.uid,
    updatedBy: actor.uid,
  };

  batch.set(doc(db, 'purchaseOrders', poId), poPayload);

  try {
    await batch.commit();
    await recordAuditLog(
      actor,
      input.issueImmediately ? 'ISSUE_PO' : 'CREATE_PO_DRAFT',
      'purchaseOrder',
      poId,
      `${input.issueImmediately ? 'Issued' : 'Created draft'} PO ${poNumber} (${poId}) to ${input.vendor.name} (${input.items.length} lines, ${totalAmount.toFixed(2)} ${input.currency})`,
      { companyId: input.company.id, vendorId: input.vendor.id }
    );
    if (input.issueImmediately) {
      await createNotification(actor, {
        companyId: input.company.id,
        vendorId: input.vendor.id,
        targetRole: 'vendor',
        eventType: 'NEW_PO_ISSUED',
        title: `New PO Issued: ${poNumber}`,
        message: `${input.company.name} issued Purchase Order ${poNumber} for Delivery Plant ${resolvedDeliveryPlant} (${input.items.length} line items, due ${input.expectedDeliveryDate}).`,
        entityType: 'purchaseOrder',
        entityId: poId,
        poNumber,
        recipientEmails: input.vendor.email ? [input.vendor.email] : undefined,
      });
    }
    return poId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `purchaseOrders/${poId}`);
  }
}

export async function updatePurchaseOrder(
  actor: UserProfile,
  existingPo: PurchaseOrder,
  existingItems: PoItem[],
  input: UpdatePoInput
): Promise<void> {
  const poNumber = clampStr(input.poNumber, 64);

  validatePoEditConstraints(
    {
      poStatus: existingPo.poStatus,
      poNumber: existingPo.poNumber,
      plantId: existingPo.plantId,
      vendorId: existingPo.vendorId,
      totalDispatchedQty: existingPo.totalDispatchedQty,
    },
    existingItems,
    {
      poNumber,
      plantId: input.plant.id,
      vendorId: input.vendor.id,
      items: input.items,
    }
  );

  // If Draft and PO Number changed, verify uniqueness within company
  if (existingPo.poStatus === 'Draft' && poNumber !== existingPo.poNumber) {
    try {
      const dupQ = query(
        collection(db, 'purchaseOrders'),
        where('companyId', '==', existingPo.companyId),
        where('poNumber', '==', poNumber),
        limit(1)
      );
      const dupSnap = await getDocs(dupQ);
      if (dupSnap.docs.some((d) => d.id !== existingPo.id)) {
        throw new Error(`Purchase Order "${poNumber}" already exists.`);
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('already exists')) throw err;
      handleFirestoreError(err, OperationType.LIST, 'purchaseOrders');
    }
  }

  const batch = writeBatch(db);
  const existingMap = new Map(existingItems.map((it) => [it.id, it]));
  const retainedIds = new Set<string>();

  const transitioningToIssued = existingPo.poStatus === 'Draft' && input.issueImmediately;
  const nextPoStatus: PoStatus = transitioningToIssued ? 'Issued' : existingPo.poStatus;
  const { month, weekNumber } = calculateMonthAndWeek(input.expectedDeliveryDate);

  let totalOrderedQty = 0;
  let totalAmount = 0;
  const summaryItems: Pick<PoItem, 'orderedQty' | 'dispatchedQty' | 'receivedQty'>[] = [];

  input.items.forEach((line, index) => {
    const qty = Number(line.orderedQty);
    const price = Number(line.unitPrice || 0);
    const lineAmt = Number((qty * price).toFixed(2));
    totalOrderedQty += qty;
    totalAmount += lineAmt;

    const itemExpected = clampStr(line.expectedDeliveryDate || input.expectedDeliveryDate, 32);
    const existingItem = line.id ? existingMap.get(line.id) : undefined;

    if (existingItem) {
      retainedIds.add(existingItem.id);
      const pendingDispatchQty = computePendingDispatch(qty, existingItem.dispatchedQty);
      const pendingReceiptQty = computePendingReceipt(existingItem.dispatchedQty, existingItem.receivedQty);
      const deliveryStatus = deriveItemDeliveryStatus(
        qty,
        existingItem.dispatchedQty,
        existingItem.receivedQty,
        itemExpected,
        false,
        false
      );
      summaryItems.push({
        orderedQty: qty,
        dispatchedQty: existingItem.dispatchedQty,
        receivedQty: existingItem.receivedQty,
      });

      batch.update(doc(db, 'poItems', existingItem.id), {
        poNumber,
        plantId: input.plant.id,
        vendorId: input.vendor.id,
        lineNumber: index + 1,
        eanUpc: clampStr(line.eanUpc, 64),
        materialId: clampStr(line.materialId, 128),
        materialCode: clampStr(line.materialCode, 64),
        shortText: clampStr(line.shortText, 200),
        sp: clampStr(line.sp, 64),
        size: clampStr(line.size, 64),
        pattern: clampStr(line.pattern, 80),
        materialGroup: clampStr(line.materialGroup || input.materialGroup, 80),
        orderedQty: qty,
        pendingDispatchQty,
        pendingReceiptQty,
        uom: clampStr(line.uom, 20),
        unitPrice: price,
        lineAmount: lineAmt,
        expectedDeliveryDate: itemExpected,
        buyerRemarks: clampStr(line.buyerRemarks, 500),
        deliveryStatus,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });
    } else {
      const newItemId = generateDocId('poi');
      summaryItems.push({ orderedQty: qty, dispatchedQty: 0, receivedQty: 0 });
      batch.set(doc(db, 'poItems', newItemId), {
        id: newItemId,
        poId: existingPo.id,
        poNumber,
        companyId: existingPo.companyId,
        plantId: input.plant.id,
        vendorId: input.vendor.id,
        lineNumber: index + 1,
        eanUpc: clampStr(line.eanUpc, 64),
        materialId: clampStr(line.materialId, 128),
        materialCode: clampStr(line.materialCode, 64),
        shortText: clampStr(line.shortText, 200),
        sp: clampStr(line.sp, 64),
        size: clampStr(line.size, 64),
        pattern: clampStr(line.pattern, 80),
        materialGroup: clampStr(line.materialGroup || input.materialGroup, 80),
        orderedQty: qty,
        dispatchedQty: 0,
        receivedQty: 0,
        pendingDispatchQty: qty,
        pendingReceiptQty: 0,
        uom: clampStr(line.uom, 20),
        unitPrice: price,
        lineAmount: lineAmt,
        expectedDeliveryDate: itemExpected,
        buyerRemarks: clampStr(line.buyerRemarks, 500),
        deliveryStatus: 'Not dispatched',
        buyerAdjustmentQty: 0,
        buyerAdjustmentReason: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: actor.uid,
        updatedBy: actor.uid,
      });
    }
  });

  existingItems.forEach((oldItem) => {
    if (!retainedIds.has(oldItem.id)) {
      batch.delete(doc(db, 'poItems', oldItem.id));
    }
  });

  const nextDeliveryStatus = derivePoDeliveryStatus(
    summaryItems,
    input.expectedDeliveryDate,
    nextPoStatus,
    existingPo.completionVerified
  );
  const resolvedDeliveryPlantId = clampStr(input.deliveryPlantId ?? input.plant.id, 128);
  const resolvedDeliveryPlant = clampStr(
    input.deliveryPlant || `${input.plant.plantCode} - ${input.plant.name}`,
    160
  );
  const resolvedSupplyingPlant = clampStr(input.supplyingPlant ?? input.vendor.supplyingPlant, 120);
  const resolvedApprovalDate = clampStr(
    input.poApprovalDate ||
      (transitioningToIssued ? new Date().toISOString().slice(0, 10) : existingPo.poApprovalDate || ''),
    32
  );

  batch.update(doc(db, 'purchaseOrders', existingPo.id), {
    buyerCompanyName: clampStr(input.company.name, 160),
    plantId: input.plant.id,
    plantCode: clampStr(input.plant.plantCode, 40),
    plantName: clampStr(input.plant.name, 160),
    deliveryPlantId: resolvedDeliveryPlantId,
    deliveryPlant: resolvedDeliveryPlant,
    vendorId: input.vendor.id,
    vendorCode: clampStr(input.vendor.vendorCode, 40),
    vendorName: clampStr(input.vendor.name, 160),
    supplyingPlant: resolvedSupplyingPlant,
    poNumber,
    poCreationDate: clampStr(input.poCreationDate, 32),
    poApprovalDate: resolvedApprovalDate,
    expectedDeliveryDate: clampStr(input.expectedDeliveryDate, 32),
    month,
    weekNumber,
    materialGroup: clampStr(input.materialGroup || input.items[0]?.materialGroup || 'General', 80),
    currency: clampStr(input.currency, 8),
    paymentTerms: clampStr(input.paymentTerms || input.vendor.paymentTerms || 'Net 30', 80),
    buyerRemarks: clampStr(input.buyerRemarks, 1000),
    poStatus: nextPoStatus,
    deliveryStatus: nextDeliveryStatus,
    totalOrderedQty: Number(totalOrderedQty.toFixed(4)),
    totalAmount: Number(totalAmount.toFixed(2)),
    itemCount: input.items.length,
    updatedAt: serverTimestamp(),
    updatedBy: actor.uid,
  });

  try {
    await batch.commit();
    await recordAuditLog(
      actor,
      transitioningToIssued ? 'ISSUE_PO' : 'UPDATE_PO',
      'purchaseOrder',
      existingPo.id,
      `${transitioningToIssued ? 'Issued edited draft' : 'Updated'} PO ${poNumber} (${input.items.length} lines, ${totalAmount.toFixed(2)} ${input.currency})`,
      { companyId: existingPo.companyId, vendorId: input.vendor.id }
    );

    if (transitioningToIssued) {
      await createNotification(actor, {
        companyId: existingPo.companyId,
        vendorId: input.vendor.id,
        targetRole: 'vendor',
        eventType: 'NEW_PO_ISSUED',
        title: `New PO Issued: ${poNumber}`,
        message: `${input.company.name} issued Purchase Order ${poNumber} for Delivery Plant ${resolvedDeliveryPlant} (${input.items.length} lines, due ${input.expectedDeliveryDate}).`,
        entityType: 'purchaseOrder',
        entityId: existingPo.id,
        poNumber,
        recipientEmails: input.vendor.email ? [input.vendor.email] : undefined,
      });
    } else if (nextPoStatus !== 'Draft') {
      await createNotification(actor, {
        companyId: existingPo.companyId,
        vendorId: input.vendor.id,
        targetRole: 'vendor',
        eventType: 'DELIVERY_DATE_CHANGED',
        title: `PO Updated: ${poNumber}`,
        message: `Buyer updated Purchase Order ${poNumber} (Delivery Date: ${input.expectedDeliveryDate}, Delivery Plant: ${resolvedDeliveryPlant}).`,
        entityType: 'purchaseOrder',
        entityId: existingPo.id,
        poNumber,
        recipientEmails: input.vendor.email ? [input.vendor.email] : undefined,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `purchaseOrders/${existingPo.id}`);
  }
}

export async function bulkImportPurchaseOrders(
  actor: UserProfile,
  company: Company,
  plants: Plant[],
  vendors: Vendor[],
  validRows: ParsedPoImportRow[]
): Promise<{ createdPos: number; createdItems: number }> {
  const plantMap = new Map(plants.map((p) => [p.plantCode.trim().toUpperCase(), p]));
  const vendorMap = new Map(vendors.map((v) => [v.vendorCode.trim().toUpperCase(), v]));

  const grouped = new Map<string, ParsedPoImportRow[]>();
  validRows.forEach((r) => {
    const key = r.poNumber.trim();
    const list = grouped.get(key) || [];
    list.push(r);
    grouped.set(key, list);
  });

  let createdPos = 0;
  let createdItems = 0;

  for (const [poNumber, rows] of grouped.entries()) {
    const first = rows[0];
    const plant = plantMap.get(first.plantCode.trim().toUpperCase());
    const vendor = vendorMap.get(first.vendorCode.trim().toUpperCase());
    if (!plant || !vendor) continue;

    const deliveryPlantMatch = first.deliveryPlant
      ? plantMap.get(first.deliveryPlant.trim().toUpperCase())
      : undefined;

    await createPurchaseOrder(actor, {
      company,
      plant,
      deliveryPlantId: deliveryPlantMatch?.id ?? plant.id,
      deliveryPlant: deliveryPlantMatch
        ? `${deliveryPlantMatch.plantCode} - ${deliveryPlantMatch.name}`
        : first.deliveryPlant || `${plant.plantCode} - ${plant.name}`,
      vendor,
      supplyingPlant: first.supplyingPlant ?? vendor.supplyingPlant,
      poNumber,
      poCreationDate: first.poCreationDate,
      poApprovalDate: first.poApprovalDate,
      expectedDeliveryDate: first.expectedDeliveryDate,
      materialGroup: first.materialGroup,
      currency: first.currency,
      paymentTerms: first.paymentTerms,
      buyerRemarks: first.buyerRemarks,
      issueImmediately: true,
      items: rows.map((r) => ({
        eanUpc: r.eanUpc,
        materialCode: r.materialCode,
        shortText: r.shortText,
        sp: r.sp,
        size: r.size,
        pattern: r.pattern,
        materialGroup: r.materialGroup,
        orderedQty: r.orderedQty,
        uom: r.uom,
        unitPrice: r.unitPrice,
        expectedDeliveryDate: r.itemExpectedDate,
        buyerRemarks: r.itemRemarks,
      })),
    });
    createdPos += 1;
    createdItems += rows.length;
  }

  return { createdPos, createdItems };
}

export async function updatePurchaseOrderStatus(
  actor: UserProfile,
  po: PurchaseOrder,
  nextStatus: PoStatus,
  remarks?: string
): Promise<void> {
  if (nextStatus === 'Cancelled') {
    if (po.poStatus === 'Completed') {
      throw new Error('Completed purchase orders cannot be cancelled.');
    }
    if (po.totalReceivedQty > 0) {
      throw new Error('Cannot cancel a purchase order after goods have already been received.');
    }
  }

  try {
    if (nextStatus === 'Cancelled') {
      const batch = writeBatch(db);
      const poUpdates: Record<string, unknown> = {
        poStatus: 'Cancelled',
        deliveryStatus: 'Cancelled',
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      };
      if (remarks !== undefined && remarks.trim()) {
        poUpdates.cancellationReason = clampStr(remarks, 500);
      }
      batch.update(doc(db, 'purchaseOrders', po.id), poUpdates);

      const itemsSnap = await getDocs(
        query(collection(db, 'poItems'), where('poId', '==', po.id))
      );
      itemsSnap.docs.forEach((itemDoc) => {
        batch.update(itemDoc.ref, {
          deliveryStatus: 'Cancelled',
          updatedAt: serverTimestamp(),
          updatedBy: actor.uid,
        });
      });

      await batch.commit();

      if (po.poStatus !== 'Draft') {
        await createNotification(actor, {
          companyId: po.companyId,
          vendorId: po.vendorId,
          targetRole: 'vendor',
          eventType: 'AMENDMENT_REVIEWED',
          title: `PO Cancelled: ${po.poNumber}`,
          message: `Purchase Order ${po.poNumber} was cancelled by buyer.${remarks ? ` Reason: ${remarks}` : ''}`,
          entityType: 'purchaseOrder',
          entityId: po.id,
          poNumber: po.poNumber,
        });
      }
      await recordAuditLog(
        actor,
        'PO_STATUS_CANCELLED',
        'purchaseOrder',
        po.id,
        `Cancelled PO ${po.poNumber}${remarks ? ` (${remarks})` : ''}`,
        { companyId: po.companyId, vendorId: po.vendorId }
      );
      return;
    }

    const updates: Record<string, unknown> = {
      poStatus: nextStatus,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    };
    if (nextStatus === 'Issued') {
      updates.poApprovalDate = po.poApprovalDate || new Date().toISOString().slice(0, 10);
    }
    if (remarks !== undefined) {
      updates.buyerRemarks = clampStr(remarks, 1000);
    }
    await updateDoc(doc(db, 'purchaseOrders', po.id), updates);

    if (nextStatus === 'Issued') {
      await createNotification(actor, {
        companyId: po.companyId,
        vendorId: po.vendorId,
        targetRole: 'vendor',
        eventType: 'NEW_PO_ISSUED',
        title: `PO Issued: ${po.poNumber}`,
        message: `Purchase Order ${po.poNumber} has been issued and awaits your confirmation.`,
        entityType: 'purchaseOrder',
        entityId: po.id,
        poNumber: po.poNumber,
      });
    }
    await recordAuditLog(actor, `PO_STATUS_${nextStatus.toUpperCase()}`, 'purchaseOrder', po.id, `Changed PO ${po.poNumber} status to ${nextStatus}`, { companyId: po.companyId, vendorId: po.vendorId });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `purchaseOrders/${po.id}`);
  }
}

export async function verifyAndCompletePurchaseOrder(
  actor: UserProfile,
  po: PurchaseOrder
): Promise<void> {
  if (po.totalReceivedQty < po.totalOrderedQty) {
    throw new Error('Cannot complete PO until all ordered quantities are fully received.');
  }
  try {
    const itemsSnap = await getDocs(query(collection(db, 'poItems'), where('poId', '==', po.id)));
    const batch = writeBatch(db);
    batch.update(doc(db, 'purchaseOrders', po.id), {
      completionVerified: true,
      poStatus: 'Completed',
      deliveryStatus: 'Completed',
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
    itemsSnap.docs.forEach((itemDoc) => {
      const itemData = itemDoc.data() as PoItem;
      if (itemData.receivedQty >= itemData.orderedQty) {
        batch.update(itemDoc.ref, {
          deliveryStatus: 'Completed',
          updatedAt: serverTimestamp(),
          updatedBy: actor.uid,
        });
      }
    });
    await batch.commit();
    await createNotification(actor, {
      companyId: po.companyId,
      vendorId: po.vendorId,
      targetRole: 'vendor',
      eventType: 'DELIVERY_COMPLETED',
      title: `PO Completed: ${po.poNumber}`,
      message: `Buyer verified full receipt and closed Purchase Order ${po.poNumber}.`,
      entityType: 'purchaseOrder',
      entityId: po.id,
      poNumber: po.poNumber,
    });
    await recordAuditLog(actor, 'COMPLETE_PO', 'purchaseOrder', po.id, `Verified full receipt and marked PO ${po.poNumber} Completed`, { companyId: po.companyId, vendorId: po.vendorId });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `purchaseOrders/${po.id}`);
  }
}

// =========================================================================
// VENDOR CONFIRMATIONS, AMENDMENTS, SCHEDULES
// =========================================================================

export async function submitVendorPoConfirmation(
  actor: UserProfile,
  po: PurchaseOrder,
  action: VendorConfirmationStatus,
  remarks: string,
  confirmedDeliveryDate?: string,
  options?: { syncDeliverySchedule?: boolean }
): Promise<void> {
  if (po.poStatus === 'Draft' || po.poStatus === 'Cancelled' || po.poStatus === 'Completed') {
    throw new Error('Only issued or active purchase orders can be confirmed.');
  }
  const confirmationId = generateDocId('cnf');
  const resolvedDate = clampStr(confirmedDeliveryDate || po.expectedDeliveryDate, 32);

  try {
    await runTransaction(db, async (tx) => {
      const poRef = doc(db, 'purchaseOrders', po.id);
      const poSnap = await tx.get(poRef);
      if (!poSnap.exists()) throw new Error('Purchase order not found.');
      const currentPo = poSnap.data() as PurchaseOrder;
      if (currentPo.poStatus === 'Draft' || currentPo.poStatus === 'Cancelled' || currentPo.poStatus === 'Completed') {
        throw new Error('Cannot confirm a draft, cancelled, or completed purchase order.');
      }

      const nextPoStatus: PoStatus =
        action === 'Accepted'
          ? currentPo.totalDispatchedQty > 0
            ? 'In Progress'
            : 'Confirmed'
          : action === 'Rejected'
          ? 'Issued'
          : currentPo.poStatus;

      tx.update(poRef, {
        vendorConfirmationStatus: action,
        poStatus: nextPoStatus,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });

      tx.set(doc(db, 'poConfirmations', confirmationId), {
        id: confirmationId,
        poId: po.id,
        poNumber: po.poNumber,
        companyId: po.companyId,
        vendorId: po.vendorId,
        action,
        remarks: clampStr(remarks, 1000),
        confirmedDeliveryDate: resolvedDate,
        actorUid: actor.uid,
        actorName: clampStr(actor.displayName, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: actor.uid,
        updatedBy: actor.uid,
      });

      if (options?.syncDeliverySchedule && action === 'Accepted' && resolvedDate && currentPo.totalOrderedQty > 0) {
        const schId = generateDocId('sch');
        const remainingQty = Math.max(1, Number((currentPo.totalOrderedQty - currentPo.totalDispatchedQty).toFixed(4)));
        tx.set(doc(db, 'deliverySchedules', schId), {
          id: schId,
          poId: po.id,
          poNumber: po.poNumber,
          poItemId: '',
          companyId: po.companyId,
          vendorId: po.vendorId,
          promisedDate: resolvedDate,
          plannedQty: remainingQty,
          status: 'Confirmed',
          remarks: clampStr(remarks || `Confirmed delivery date during PO acceptance`, 500),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: actor.uid,
          updatedBy: actor.uid,
        });
      }
    });

    const eventType: NotificationEventType =
      action === 'Rejected'
        ? 'PO_REJECTED'
        : action === 'Amendment requested'
        ? 'AMENDMENT_REQUESTED'
        : 'PO_CONFIRMED';

    await createNotification(actor, {
      companyId: po.companyId,
      vendorId: po.vendorId,
      targetRole: 'buyer',
      eventType,
      title: `PO ${action}: ${po.poNumber}`,
      message: `${po.vendorName} set PO ${po.poNumber} confirmation to "${action}" (Confirmed delivery: ${resolvedDate || po.expectedDeliveryDate}).${remarks ? ` Remarks: ${remarks}` : ''}`,
      entityType: 'purchaseOrder',
      entityId: po.id,
      poNumber: po.poNumber,
    });
    await recordAuditLog(actor, 'VENDOR_CONFIRM_PO', 'purchaseOrder', po.id, `Vendor ${action} PO ${po.poNumber} (date ${resolvedDate})`, { companyId: po.companyId, vendorId: po.vendorId });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.toLowerCase().includes('cannot confirm') ||
        error.message.toLowerCase().includes('not found'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `purchaseOrders/${po.id}`);
  }
}

export async function createAmendmentRequest(
  actor: UserProfile,
  po: PurchaseOrder,
  input: {
    poItemId?: string;
    requestType: AmendmentType;
    currentValue?: string;
    requestedValue: string;
    reason: string;
  }
): Promise<string> {
  const id = generateDocId('amd');
  try {
    await runTransaction(db, async (tx) => {
      const poRef = doc(db, 'purchaseOrders', po.id);
      const poSnap = await tx.get(poRef);
      if (!poSnap.exists()) throw new Error('PO not found.');
      tx.set(doc(db, 'amendmentRequests', id), {
        id,
        poId: po.id,
        poNumber: po.poNumber,
        poItemId: clampStr(input.poItemId, 128),
        companyId: po.companyId,
        vendorId: po.vendorId,
        requestType: input.requestType,
        currentValue: clampStr(input.currentValue, 200),
        requestedValue: clampStr(input.requestedValue, 200),
        reason: clampStr(input.reason, 1000),
        status: 'Pending',
        buyerDecisionRemarks: '',
        reviewedBy: '',
        reviewedAt: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: actor.uid,
        updatedBy: actor.uid,
      });
      tx.update(poRef, {
        vendorConfirmationStatus: 'Amendment requested',
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });
    });

    await createNotification(actor, {
      companyId: po.companyId,
      vendorId: po.vendorId,
      targetRole: 'buyer',
      eventType: 'AMENDMENT_REQUESTED',
      title: `Amendment Requested: ${po.poNumber}`,
      message: `${po.vendorName} requested a ${input.requestType} amendment (${input.requestedValue}). Reason: ${input.reason}`,
      entityType: 'amendmentRequest',
      entityId: id,
      poNumber: po.poNumber,
    });
    await recordAuditLog(actor, 'CREATE_AMENDMENT_REQUEST', 'amendmentRequest', id, `Requested ${input.requestType} amendment on PO ${po.poNumber}`, { companyId: po.companyId, vendorId: po.vendorId });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `amendmentRequests/${id}`);
  }
}

export async function reviewAmendmentRequest(
  actor: UserProfile,
  amendment: AmendmentRequest,
  po: PurchaseOrder,
  decision: 'Approved' | 'Rejected',
  buyerDecisionRemarks: string
): Promise<void> {
  const reviewedAt = new Date().toISOString();
  try {
    await runTransaction(db, async (tx) => {
      const amdRef = doc(db, 'amendmentRequests', amendment.id);
      const poRef = doc(db, 'purchaseOrders', po.id);
      tx.update(amdRef, {
        status: decision,
        buyerDecisionRemarks: clampStr(buyerDecisionRemarks, 1000),
        reviewedBy: actor.uid,
        reviewedAt,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });

      const poUpdates: Record<string, unknown> = {
        vendorConfirmationStatus: decision === 'Approved' ? 'Accepted' : 'Buyer review required',
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      };
      if (decision === 'Approved' && amendment.requestType === 'Delivery Date' && /^\d{4}-\d{2}-\d{2}$/.test(amendment.requestedValue)) {
        poUpdates.expectedDeliveryDate = amendment.requestedValue;
        poUpdates.month = getMonthLabel(amendment.requestedValue);
        poUpdates.weekNumber = getISOWeek(amendment.requestedValue);
      }
      if (decision === 'Approved' && amendment.requestType === 'Cancellation') {
        poUpdates.poStatus = 'Cancelled';
        poUpdates.deliveryStatus = 'Cancelled';
      }
      tx.update(poRef, poUpdates);
    });

    await createNotification(actor, {
      companyId: amendment.companyId,
      vendorId: amendment.vendorId,
      targetRole: 'vendor',
      eventType: 'AMENDMENT_REVIEWED',
      title: `Amendment ${decision}: ${amendment.poNumber}`,
      message: `Your ${amendment.requestType} amendment request for PO ${amendment.poNumber} was ${decision}. ${buyerDecisionRemarks}`,
      entityType: 'amendmentRequest',
      entityId: amendment.id,
      poNumber: amendment.poNumber,
    });
    await recordAuditLog(actor, `AMENDMENT_${decision.toUpperCase()}`, 'amendmentRequest', amendment.id, `${decision} amendment on PO ${amendment.poNumber}`, { companyId: amendment.companyId, vendorId: amendment.vendorId });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `amendmentRequests/${amendment.id}`);
  }
}

export async function saveDeliverySchedule(
  actor: UserProfile,
  po: PurchaseOrder,
  input: {
    poItemId?: string;
    promisedDate: string;
    plannedQty: number;
    status: DeliverySchedule['status'];
    remarks?: string;
  }
): Promise<string> {
  const id = generateDocId('sch');
  try {
    await setDoc(doc(db, 'deliverySchedules', id), {
      id,
      poId: po.id,
      poNumber: po.poNumber,
      poItemId: clampStr(input.poItemId, 128),
      companyId: po.companyId,
      vendorId: po.vendorId,
      promisedDate: clampStr(input.promisedDate, 32),
      plannedQty: Number(input.plannedQty),
      status: input.status,
      remarks: clampStr(input.remarks, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: actor.uid,
      updatedBy: actor.uid,
    });
    await createNotification(actor, {
      companyId: po.companyId,
      vendorId: po.vendorId,
      targetRole: 'buyer',
      eventType: 'DELIVERY_DATE_CHANGED',
      title: `Delivery Schedule Updated: ${po.poNumber}`,
      message: `${po.vendorName} scheduled ${input.plannedQty} units for ${input.promisedDate} (${input.status}).`,
      entityType: 'deliverySchedule',
      entityId: id,
      poNumber: po.poNumber,
    });
    await recordAuditLog(actor, 'CREATE_DELIVERY_SCHEDULE', 'deliverySchedule', id, `Scheduled delivery ${input.promisedDate} for PO ${po.poNumber}`, { companyId: po.companyId, vendorId: po.vendorId });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `deliverySchedules/${id}`);
  }
}

export async function updateDeliverySchedule(
  actor: UserProfile,
  schedule: DeliverySchedule,
  updates: {
    promisedDate?: string;
    plannedQty?: number;
    status?: DeliverySchedule['status'];
    remarks?: string;
  }
): Promise<void> {
  const nextDate = clampStr(updates.promisedDate ?? schedule.promisedDate, 32);
  const nextQty = Number(updates.plannedQty ?? schedule.plannedQty);
  const nextStatus = updates.status ?? schedule.status;
  const nextRemarks = clampStr(updates.remarks ?? schedule.remarks, 500);
  if (!nextDate || !Number.isFinite(nextQty) || nextQty <= 0) {
    throw new Error('Valid promised date and planned quantity > 0 are required.');
  }

  try {
    await updateDoc(doc(db, 'deliverySchedules', schedule.id), {
      promisedDate: nextDate,
      plannedQty: nextQty,
      status: nextStatus,
      remarks: nextRemarks,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
    await createNotification(actor, {
      companyId: schedule.companyId,
      vendorId: schedule.vendorId,
      targetRole: 'buyer',
      eventType: 'DELIVERY_DATE_CHANGED',
      title: `Schedule ${nextStatus}: ${schedule.poNumber}`,
      message: `Delivery commitment for PO ${schedule.poNumber} updated to ${nextQty} units on ${nextDate} (${nextStatus}).`,
      entityType: 'deliverySchedule',
      entityId: schedule.id,
      poNumber: schedule.poNumber,
    });
    await recordAuditLog(
      actor,
      'UPDATE_DELIVERY_SCHEDULE',
      'deliverySchedule',
      schedule.id,
      `Updated schedule for PO ${schedule.poNumber} to ${nextStatus} (${nextDate})`,
      { companyId: schedule.companyId, vendorId: schedule.vendorId }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deliverySchedules/${schedule.id}`);
  }
}

// =========================================================================
// DISPATCHES & GOODS RECEIPTS (TRANSACTIONAL QUANTITY INVARIANTS)
// =========================================================================

export async function createVendorDispatch(
  actor: UserProfile,
  po: PurchaseOrder,
  poItem: PoItem,
  input: {
    dispatchNumber: string;
    dispatchDate: string;
    dispatchQty: number;
    transporterName: string;
    vehicleNumber?: string;
    trackingNumber?: string;
    expectedArrivalDate?: string;
    vendorRemarks?: string;
    file?: File | null;
  }
): Promise<string> {
  const dispatchNumber = clampStr(input.dispatchNumber, 64);
  const dispatchDate = clampStr(input.dispatchDate, 32);
  const transporterName = clampStr(input.transporterName, 120);
  const expectedArrivalDate = clampStr(input.expectedArrivalDate, 32);
  const qty = Number(input.dispatchQty);

  // Pre-validate before any storage upload
  validateDispatchInput(po, poItem, {
    dispatchNumber,
    dispatchDate,
    dispatchQty: qty,
    transporterName,
    expectedArrivalDate,
  });

  let documentUrl = '';
  let documentName = '';
  if (input.file) {
    const uploaded = await uploadAttachment(po.companyId, po.vendorId, 'dispatches', input.file);
    documentUrl = uploaded.url;
    documentName = uploaded.name;
  }

  const dispatchId = generateDocId('dsp');

  try {
    await runTransaction(db, async (tx) => {
      const poRef = doc(db, 'purchaseOrders', po.id);
      const itemRef = doc(db, 'poItems', poItem.id);
      const [poSnap, itemSnap] = await Promise.all([tx.get(poRef), tx.get(itemRef)]);
      if (!poSnap.exists() || !itemSnap.exists()) {
        throw new Error('Referenced PO or PO line item no longer exists.');
      }

      const curPo = poSnap.data() as PurchaseOrder;
      const curItem = itemSnap.data() as PoItem;
      const computed = validateDispatchInput(curPo, curItem, {
        dispatchNumber,
        dispatchDate,
        dispatchQty: qty,
        transporterName,
        expectedArrivalDate,
      });

      tx.set(doc(db, 'dispatches', dispatchId), {
        id: dispatchId,
        dispatchNumber,
        poId: po.id,
        poNumber: po.poNumber,
        poItemId: poItem.id,
        materialCode: curItem.materialCode,
        shortText: curItem.shortText,
        companyId: po.companyId,
        plantId: po.plantId,
        vendorId: po.vendorId,
        dispatchDate,
        dispatchQty: qty,
        receivedQty: 0,
        transporterName,
        vehicleNumber: clampStr(input.vehicleNumber, 40),
        trackingNumber: clampStr(input.trackingNumber, 80),
        expectedArrivalDate,
        documentUrl: clampStr(documentUrl, 1000),
        documentName: clampStr(documentName, 200),
        vendorRemarks: clampStr(input.vendorRemarks, 500),
        dispatchStatus: 'Dispatched',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: actor.uid,
        updatedBy: actor.uid,
      });

      tx.update(itemRef, {
        dispatchedQty: computed.nextItemDispatched,
        pendingDispatchQty: computed.nextPendingDispatch,
        pendingReceiptQty: computed.nextPendingReceipt,
        deliveryStatus: computed.nextItemStatus,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });

      tx.update(poRef, {
        totalDispatchedQty: computed.nextPoDispatched,
        deliveryStatus: computed.nextPoDeliveryStatus,
        poStatus: 'In Progress',
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });
    });

    await createNotification(actor, {
      companyId: po.companyId,
      vendorId: po.vendorId,
      targetRole: 'buyer',
      eventType: 'DISPATCH_CREATED',
      title: `Dispatch Created: ${dispatchNumber}`,
      message: `${po.vendorName} dispatched ${qty} ${poItem.uom} of ${poItem.materialCode} under PO ${po.poNumber} via ${transporterName}.`,
      entityType: 'dispatch',
      entityId: dispatchId,
      poNumber: po.poNumber,
    });
    await recordAuditLog(actor, 'CREATE_DISPATCH', 'dispatch', dispatchId, `Created dispatch ${dispatchNumber} (${qty} ${poItem.uom}) on PO ${po.poNumber}`, { companyId: po.companyId, vendorId: po.vendorId });
    return dispatchId;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('exceeds') ||
        error.message.includes('cannot be added') ||
        error.message.includes('earlier than') ||
        error.message.includes('must be') ||
        error.message.includes('required') ||
        error.message.includes('no longer exists') ||
        error.message.includes('does not belong'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `dispatches/${dispatchId}`);
  }
}

export async function updateVendorDispatchDocument(
  actor: UserProfile,
  dispatch: DispatchRecord,
  file: File
): Promise<{ url: string; name: string }> {
  if (dispatch.dispatchStatus === 'Fully Received' || dispatch.dispatchStatus === 'Cancelled') {
    throw new Error('Cannot attach documents to a fully received or cancelled dispatch.');
  }
  const uploaded = await uploadAttachment(dispatch.companyId, dispatch.vendorId, 'dispatches', file);
  try {
    await updateDoc(doc(db, 'dispatches', dispatch.id), {
      documentUrl: clampStr(uploaded.url, 1000),
      documentName: clampStr(uploaded.name, 200),
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
    await createNotification(actor, {
      companyId: dispatch.companyId,
      vendorId: dispatch.vendorId,
      targetRole: 'buyer',
      eventType: 'DISPATCH_CREATED',
      title: `Dispatch Document Attached: ${dispatch.dispatchNumber}`,
      message: `Vendor uploaded document "${uploaded.name}" for dispatch ${dispatch.dispatchNumber} (PO ${dispatch.poNumber}).`,
      entityType: 'dispatch',
      entityId: dispatch.id,
      poNumber: dispatch.poNumber,
    });
    await recordAuditLog(
      actor,
      'UPDATE_DISPATCH_DOCUMENT',
      'dispatch',
      dispatch.id,
      `Attached document "${uploaded.name}" to dispatch ${dispatch.dispatchNumber}`,
      { companyId: dispatch.companyId, vendorId: dispatch.vendorId }
    );
    return uploaded;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `dispatches/${dispatch.id}`);
  }
}

export async function updateDispatchProgress(
  actor: UserProfile,
  dispatch: DispatchRecord,
  updates: {
    dispatchStatus: DispatchStatus;
    expectedArrivalDate?: string;
    trackingNumber?: string;
    vendorRemarks?: string;
  }
): Promise<void> {
  const nextEta = clampStr(updates.expectedArrivalDate ?? dispatch.expectedArrivalDate, 32);
  if (nextEta && dispatch.dispatchDate && nextEta < dispatch.dispatchDate) {
    throw new Error('Expected arrival date cannot be earlier than dispatch date.');
  }
  const nextTracking = clampStr(updates.trackingNumber ?? dispatch.trackingNumber, 80);
  const nextRemarks = clampStr(updates.vendorRemarks ?? dispatch.vendorRemarks, 500);
  const etaChanged = Boolean(nextEta && nextEta !== (dispatch.expectedArrivalDate || ''));
  const statusChanged = updates.dispatchStatus !== dispatch.dispatchStatus;
  const trackingChanged = nextTracking !== (dispatch.trackingNumber || '');
  const remarksChanged = nextRemarks !== (dispatch.vendorRemarks || '');

  try {
    await updateDoc(doc(db, 'dispatches', dispatch.id), {
      dispatchStatus: updates.dispatchStatus,
      expectedArrivalDate: nextEta,
      trackingNumber: nextTracking,
      vendorRemarks: nextRemarks,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
    if (etaChanged || statusChanged || trackingChanged || remarksChanged) {
      const eventType: NotificationEventType =
        updates.dispatchStatus === 'Overdue' ? 'DISPATCH_OVERDUE' : 'DELIVERY_DATE_CHANGED';
      const detailParts: string[] = [];
      if (statusChanged) detailParts.push(`status: ${updates.dispatchStatus}`);
      if (etaChanged) detailParts.push(`ETA: ${nextEta}`);
      if (trackingChanged && nextTracking) detailParts.push(`tracking: ${nextTracking}`);
      if (remarksChanged && nextRemarks) detailParts.push(`remarks: ${nextRemarks}`);
      await createNotification(actor, {
        companyId: dispatch.companyId,
        vendorId: dispatch.vendorId,
        targetRole: 'buyer',
        eventType,
        title: `Delivery Update: ${dispatch.dispatchNumber}`,
        message: `Dispatch ${dispatch.dispatchNumber} (PO ${dispatch.poNumber}) updated (${detailParts.join(', ') || updates.dispatchStatus}).`,
        entityType: 'dispatch',
        entityId: dispatch.id,
        poNumber: dispatch.poNumber,
      });
    }
    await recordAuditLog(actor, 'UPDATE_DISPATCH_PROGRESS', 'dispatch', dispatch.id, `Updated dispatch ${dispatch.dispatchNumber} status to ${updates.dispatchStatus}`, { companyId: dispatch.companyId, vendorId: dispatch.vendorId });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `dispatches/${dispatch.id}`);
  }
}

export async function recordGoodsReceipt(
  actor: UserProfile,
  po: PurchaseOrder,
  poItem: PoItem,
  dispatch: DispatchRecord,
  input: {
    receiptNumber: string;
    receiptDate: string;
    receivedQty: number;
    acceptedQty: number;
    rejectedQty: number;
    qualityStatus: 'Accepted' | 'Conditional' | 'Rejected';
    remarks?: string;
    isBuyerAdjustment?: boolean;
    adjustmentReason?: string;
  }
): Promise<string> {
  const receiptNumber = clampStr(input.receiptNumber, 64);
  const receiptDate = clampStr(input.receiptDate, 32);
  const qty = Number(input.receivedQty);
  const acceptedQty = Number(input.acceptedQty);
  const rejectedQty = Number(input.rejectedQty);
  const isAdjustment = Boolean(input.isBuyerAdjustment);
  const adjustmentReason = clampStr(input.adjustmentReason, 300);

  // Pre-validate before opening Firestore transaction
  validateGoodsReceiptInput(po, poItem, dispatch, {
    receiptNumber,
    receiptDate,
    receivedQty: qty,
    acceptedQty,
    rejectedQty,
    isBuyerAdjustment: isAdjustment,
    adjustmentReason,
  });

  const receiptId = generateDocId('grn');
  let completedReceiptTotal = po.totalReceivedQty + qty;

  try {
    await runTransaction(db, async (tx) => {
      const poRef = doc(db, 'purchaseOrders', po.id);
      const itemRef = doc(db, 'poItems', poItem.id);
      const dispRef = doc(db, 'dispatches', dispatch.id);

      const [poSnap, itemSnap, dispSnap] = await Promise.all([
        tx.get(poRef),
        tx.get(itemRef),
        tx.get(dispRef),
      ]);
      if (!poSnap.exists() || !itemSnap.exists() || !dispSnap.exists()) {
        throw new Error('Referenced PO, item, or dispatch not found.');
      }

      const curPo = poSnap.data() as PurchaseOrder;
      const curItem = itemSnap.data() as PoItem;
      const curDisp = dispSnap.data() as DispatchRecord;

      const computed = validateGoodsReceiptInput(curPo, curItem, curDisp, {
        receiptNumber,
        receiptDate,
        receivedQty: qty,
        acceptedQty,
        rejectedQty,
        isBuyerAdjustment: isAdjustment,
        adjustmentReason,
      });
      completedReceiptTotal = computed.nextPoReceived;

      tx.set(doc(db, 'goodsReceipts', receiptId), {
        id: receiptId,
        receiptNumber,
        poId: po.id,
        poNumber: po.poNumber,
        poItemId: poItem.id,
        dispatchId: dispatch.id,
        dispatchNumber: dispatch.dispatchNumber,
        companyId: po.companyId,
        plantId: po.plantId,
        vendorId: po.vendorId,
        receiptDate,
        receivedQty: qty,
        acceptedQty,
        rejectedQty,
        qualityStatus: input.qualityStatus,
        remarks: clampStr(input.remarks, 500),
        isBuyerAdjustment: isAdjustment,
        adjustmentReason,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: actor.uid,
        updatedBy: actor.uid,
      });

      tx.update(dispRef, {
        receivedQty: computed.nextDispReceived,
        dispatchStatus: computed.nextDispStatus,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });

      tx.update(itemRef, {
        receivedQty: computed.nextItemReceived,
        pendingReceiptQty: computed.nextPendingReceipt,
        deliveryStatus: computed.nextItemStatus,
        buyerAdjustmentQty: computed.nextAdjustmentQty,
        buyerAdjustmentReason: clampStr(adjustmentReason || curItem.buyerAdjustmentReason, 300),
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });

      tx.update(poRef, {
        totalReceivedQty: computed.nextPoReceived,
        deliveryStatus: computed.nextPoDeliveryStatus,
        poStatus: curPo.poStatus === 'Confirmed' || curPo.poStatus === 'Issued' ? 'In Progress' : curPo.poStatus,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });
    });

    await createNotification(actor, {
      companyId: po.companyId,
      vendorId: po.vendorId,
      targetRole: 'vendor',
      eventType: completedReceiptTotal >= po.totalOrderedQty ? 'DELIVERY_COMPLETED' : 'DISPATCH_CREATED',
      title: `Goods Receipt Recorded: ${receiptNumber}`,
      message: `Plant ${po.plantCode} received ${qty} ${poItem.uom} (Accepted: ${acceptedQty}, Rejected: ${rejectedQty}) against dispatch ${dispatch.dispatchNumber} (PO ${po.poNumber}).`,
      entityType: 'goodsReceipt',
      entityId: receiptId,
      poNumber: po.poNumber,
    });
    await recordAuditLog(actor, 'RECORD_GOODS_RECEIPT', 'goodsReceipt', receiptId, `Recorded GRN ${receiptNumber} (${qty} ${poItem.uom}) on PO ${po.poNumber}`, { companyId: po.companyId, vendorId: po.vendorId });
    return receiptId;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('exceeds') ||
        error.message.includes('cannot exceed') ||
        error.message.includes('cannot be negative') ||
        error.message.includes('cannot be recorded') ||
        error.message.includes('Cannot record') ||
        error.message.includes('must equal') ||
        error.message.includes('must be') ||
        error.message.includes('required') ||
        error.message.includes('do not match') ||
        error.message.includes('not found'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `goodsReceipts/${receiptId}`);
  }
}

// =========================================================================
// INVOICES & COMMUNICATION REMARKS
// =========================================================================

export async function createVendorInvoice(
  actor: UserProfile,
  po: PurchaseOrder,
  input: {
    invoiceNumber: string;
    invoiceDate: string;
    dispatchId?: string;
    dispatchNumber?: string;
    invoiceAmount: number;
    taxRate: number;
    taxAmount: number;
    taxDetails?: string;
    file?: File | null;
    supportingFile?: File | null;
    supportingDocNotes?: string;
  }
): Promise<string> {
  const invoiceNumber = clampStr(input.invoiceNumber, 64);
  const invoiceDate = clampStr(input.invoiceDate, 32);
  const { totalInvoiceAmount } = validateInvoiceInput(po, {
    invoiceNumber,
    invoiceDate,
    invoiceAmount: input.invoiceAmount,
    taxRate: input.taxRate,
    taxAmount: input.taxAmount,
  });

  let fileUrl = '';
  let fileName = '';
  if (input.file) {
    const uploaded = await uploadAttachment(po.companyId, po.vendorId, 'invoices', input.file);
    fileUrl = uploaded.url;
    fileName = uploaded.name;
  }

  let supportingDocUrl = '';
  let supportingDocName = '';
  if (input.supportingFile) {
    const uploadedSupport = await uploadAttachment(
      po.companyId,
      po.vendorId,
      'invoices',
      input.supportingFile
    );
    supportingDocUrl = uploadedSupport.url;
    supportingDocName = uploadedSupport.name;
  }

  const id = generateDocId('inv');

  try {
    await setDoc(doc(db, 'invoices', id), {
      id,
      invoiceNumber,
      invoiceDate,
      poId: po.id,
      poNumber: po.poNumber,
      dispatchId: clampStr(input.dispatchId, 128),
      dispatchNumber: clampStr(input.dispatchNumber, 64),
      companyId: po.companyId,
      plantId: po.plantId,
      vendorId: po.vendorId,
      invoiceAmount: Number(input.invoiceAmount),
      taxRate: Number(input.taxRate || 0),
      taxAmount: Number(input.taxAmount || 0),
      totalInvoiceAmount,
      currency: po.currency,
      taxDetails: clampStr(input.taxDetails, 300),
      fileUrl: clampStr(fileUrl, 1000),
      fileName: clampStr(fileName, 200),
      supportingDocUrl: clampStr(supportingDocUrl, 1000),
      supportingDocName: clampStr(supportingDocName, 200),
      supportingDocNotes: clampStr(input.supportingDocNotes, 300),
      submissionDate: new Date().toISOString().slice(0, 10),
      verificationStatus: 'Pending Verification',
      buyerVerificationRemarks: '',
      verifiedBy: '',
      verifiedAt: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: actor.uid,
      updatedBy: actor.uid,
    });

    await createNotification(actor, {
      companyId: po.companyId,
      vendorId: po.vendorId,
      targetRole: 'buyer',
      eventType: 'INVOICE_UPLOADED',
      title: `Invoice Uploaded: ${invoiceNumber}`,
      message: `${po.vendorName} submitted invoice ${invoiceNumber} for ${totalInvoiceAmount.toFixed(2)} ${po.currency} against PO ${po.poNumber}.`,
      entityType: 'invoice',
      entityId: id,
      poNumber: po.poNumber,
    });
    await recordAuditLog(actor, 'SUBMIT_INVOICE', 'invoice', id, `Submitted invoice ${invoiceNumber} (${totalInvoiceAmount} ${po.currency}) on PO ${po.poNumber}`, { companyId: po.companyId, vendorId: po.vendorId });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `invoices/${id}`);
  }
}

export async function updateVendorInvoiceDocument(
  actor: UserProfile,
  invoice: InvoiceRecord,
  options: {
    file?: File | null;
    supportingFile?: File | null;
    supportingDocNotes?: string;
    taxDetails?: string;
  }
): Promise<{ url: string; name: string; docType: 'invoice' | 'supporting' }> {
  if (invoice.verificationStatus === 'Verified' || invoice.verificationStatus === 'Approved') {
    throw new Error('Verified or approved invoices are locked and cannot be modified.');
  }
  if (!options.file && !options.supportingFile) {
    throw new Error('Please choose an invoice file or supporting document to upload.');
  }

  let nextFileUrl = invoice.fileUrl || '';
  let nextFileName = invoice.fileName || '';
  let nextSupportUrl = invoice.supportingDocUrl || '';
  let nextSupportName = invoice.supportingDocName || '';
  let uploadedResult: { url: string; name: string; docType: 'invoice' | 'supporting' } = {
    url: '',
    name: '',
    docType: 'invoice',
  };

  if (options.file) {
    const uploaded = await uploadAttachment(invoice.companyId, invoice.vendorId, 'invoices', options.file);
    nextFileUrl = uploaded.url;
    nextFileName = uploaded.name;
    uploadedResult = { ...uploaded, docType: 'invoice' };
  }
  if (options.supportingFile) {
    const uploaded = await uploadAttachment(
      invoice.companyId,
      invoice.vendorId,
      'invoices',
      options.supportingFile
    );
    nextSupportUrl = uploaded.url;
    nextSupportName = uploaded.name;
    uploadedResult = { ...uploaded, docType: 'supporting' };
  }

  try {
    await updateDoc(doc(db, 'invoices', invoice.id), {
      fileUrl: clampStr(nextFileUrl, 1000),
      fileName: clampStr(nextFileName, 200),
      supportingDocUrl: clampStr(nextSupportUrl, 1000),
      supportingDocName: clampStr(nextSupportName, 200),
      supportingDocNotes: clampStr(options.supportingDocNotes ?? invoice.supportingDocNotes, 300),
      taxDetails: clampStr(options.taxDetails ?? invoice.taxDetails, 300),
      verificationStatus: 'Pending Verification',
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
    await createNotification(actor, {
      companyId: invoice.companyId,
      vendorId: invoice.vendorId,
      targetRole: 'buyer',
      eventType: 'INVOICE_UPLOADED',
      title: `Invoice Document Updated: ${invoice.invoiceNumber}`,
      message: `Vendor uploaded ${uploadedResult.docType === 'supporting' ? 'supporting document' : 'invoice file'} "${uploadedResult.name}" for invoice ${invoice.invoiceNumber} (PO ${invoice.poNumber}) — ready for verification.`,
      entityType: 'invoice',
      entityId: invoice.id,
      poNumber: invoice.poNumber,
    });
    await recordAuditLog(
      actor,
      'UPDATE_INVOICE_DOCUMENT',
      'invoice',
      invoice.id,
      `Uploaded ${uploadedResult.docType} document "${uploadedResult.name}" for invoice ${invoice.invoiceNumber}`,
      { companyId: invoice.companyId, vendorId: invoice.vendorId }
    );
    return uploadedResult;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `invoices/${invoice.id}`);
  }
}

export async function verifyVendorInvoice(
  actor: UserProfile,
  invoice: InvoiceRecord,
  status: InvoiceVerificationStatus,
  buyerVerificationRemarks: string
): Promise<void> {
  const cleanRemarks = clampStr(buyerVerificationRemarks, 500);
  if ((status === 'Rejected' || status === 'On Hold') && !cleanRemarks) {
    throw new Error(`Please provide remarks explaining why invoice ${invoice.invoiceNumber} is set to ${status}.`);
  }
  try {
    await updateDoc(doc(db, 'invoices', invoice.id), {
      verificationStatus: status,
      buyerVerificationRemarks: cleanRemarks,
      verifiedBy: actor.uid,
      verifiedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });

    await createNotification(actor, {
      companyId: invoice.companyId,
      vendorId: invoice.vendorId,
      targetRole: 'vendor',
      eventType: status === 'Rejected' ? 'INVOICE_REJECTED' : 'INVOICE_VERIFIED',
      title: `Invoice ${status}: ${invoice.invoiceNumber}`,
      message: `Invoice ${invoice.invoiceNumber} (PO ${invoice.poNumber}) status changed to ${status}.${cleanRemarks ? ` Remarks: ${cleanRemarks}` : ''}`,
      entityType: 'invoice',
      entityId: invoice.id,
      poNumber: invoice.poNumber,
    });
    await recordAuditLog(actor, `INVOICE_${status.toUpperCase().replace(/\s+/g, '_')}`, 'invoice', invoice.id, `Set invoice ${invoice.invoiceNumber} to ${status}`, { companyId: invoice.companyId, vendorId: invoice.vendorId });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `invoices/${invoice.id}`);
  }
}

export async function createPoRemark(
  actor: UserProfile,
  po: PurchaseOrder,
  input: {
    subject: string;
    message: string;
    category: RemarkMessage['category'];
  }
): Promise<string> {
  if (actor.role === 'pending') {
    throw new Error('Pending accounts cannot post remarks.');
  }
  const id = generateDocId('rmk');
  try {
    await setDoc(doc(db, 'remarks', id), {
      id,
      poId: po.id,
      poNumber: po.poNumber,
      companyId: po.companyId,
      vendorId: po.vendorId,
      senderUid: actor.uid,
      senderName: clampStr(actor.displayName, 120),
      senderRole: actor.role,
      subject: clampStr(input.subject, 160),
      message: clampStr(input.message, 2000),
      category: input.category,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: actor.uid,
      updatedBy: actor.uid,
    });
    await createNotification(actor, {
      companyId: po.companyId,
      vendorId: po.vendorId,
      targetRole: actor.role === 'vendor' ? 'buyer' : 'vendor',
      eventType: 'REMARK_POSTED',
      title: `${input.category} Remark on ${po.poNumber}: ${input.subject}`,
      message: `${actor.displayName} (${actor.role}): ${input.message}`,
      entityType: 'purchaseOrder',
      entityId: po.id,
      poNumber: po.poNumber,
    });
    await recordAuditLog(actor, 'POST_REMARK', 'remark', id, `Posted ${input.category} remark on PO ${po.poNumber}`, { companyId: po.companyId, vendorId: po.vendorId });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `remarks/${id}`);
  }
}

export async function fetchPendingInvitesForEmail(email: string): Promise<UserInvite[]> {
  try {
    const q = query(
      collection(db, 'userInvites'),
      where('email', '==', email.trim().toLowerCase()),
      where('status', '==', 'pending'),
      limit(5)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserInvite);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'userInvites');
  }
}
