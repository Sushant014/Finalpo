import { useEffect, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  Query,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AmendmentRequest,
  AuditLogEntry,
  Company,
  DeliverySchedule,
  DispatchRecord,
  GoodsReceipt,
  InvoiceRecord,
  Material,
  NotificationItem,
  Plant,
  PoConfirmation,
  PoItem,
  PurchaseOrder,
  RemarkMessage,
  SystemSettings,
  UserInvite,
  UserProfile,
  Vendor,
} from '../types/procurement';

export interface ProcurementDataState {
  loading: boolean;
  companies: Company[];
  plants: Plant[];
  vendors: Vendor[];
  materials: Material[];
  purchaseOrders: PurchaseOrder[];
  poItems: PoItem[];
  poConfirmations: PoConfirmation[];
  amendmentRequests: AmendmentRequest[];
  deliverySchedules: DeliverySchedule[];
  dispatches: DispatchRecord[];
  goodsReceipts: GoodsReceipt[];
  invoices: InvoiceRecord[];
  remarks: RemarkMessage[];
  notifications: NotificationItem[];
  auditLogs: AuditLogEntry[];
  users: UserProfile[];
  userInvites: UserInvite[];
  settings: SystemSettings | null;
}

const INITIAL_STATE: ProcurementDataState = {
  loading: true,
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

export function useProcurementData(authReady: boolean, user: UserProfile | null): ProcurementDataState {
  const [state, setState] = useState<ProcurementDataState>(INITIAL_STATE);

  const uid = user?.uid ?? '';
  const role = user?.role ?? 'pending';
  const status = user?.status ?? 'pending';
  const companyId = user?.companyId ?? '';
  const vendorId = user?.vendorId ?? '';
  const plantScopeKey = (user?.plantIds ?? []).join(',');

  useEffect(() => {
    if (!authReady || !uid || status !== 'active' || role === 'pending') {
      setState({ ...INITIAL_STATE, loading: false });
      return;
    }

    if (role !== 'super_admin' && !companyId) {
      setState({ ...INITIAL_STATE, loading: false });
      return;
    }

    if (role === 'vendor' && !vendorId) {
      setState({ ...INITIAL_STATE, loading: false });
      return;
    }

    setState((prev) => ({ ...prev, loading: true }));
    const unsubs: (() => void)[] = [];
    const plantIds = plantScopeKey ? plantScopeKey.split(',').filter(Boolean) : [];

    const subscribe = <T,>(
      path: string,
      q: Query,
      key: keyof ProcurementDataState,
      transform?: (items: T[]) => T[]
    ) => {
      const unsub = onSnapshot(
        q,
        (snap) => {
          const rows = snap.docs.map((d) => d.data() as T);
          setState((prev) => ({
            ...prev,
            loading: false,
            [key]: transform ? transform(rows) : rows,
          }));
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, path);
        }
      );
      unsubs.push(unsub);
    };

    const isSuper = role === 'super_admin';
    const isBuyer = role === 'buyer';
    const isVendor = role === 'vendor';

    // Companies
    if (isSuper) {
      subscribe<Company>('companies', query(collection(db, 'companies'), limit(50)), 'companies');
    } else {
      subscribe<Company>('companies', query(collection(db, 'companies'), where('id', '==', companyId), limit(10)), 'companies');
    }

    // Plants
    if (isSuper) {
      subscribe<Plant>('plants', query(collection(db, 'plants'), limit(100)), 'plants');
    } else {
      subscribe<Plant>('plants', query(collection(db, 'plants'), where('companyId', '==', companyId), limit(100)), 'plants');
    }

    // Vendors
    if (isSuper) {
      subscribe<Vendor>('vendors', query(collection(db, 'vendors'), limit(200)), 'vendors');
    } else if (isBuyer) {
      subscribe<Vendor>('vendors', query(collection(db, 'vendors'), where('companyId', '==', companyId), limit(200)), 'vendors');
    } else if (isVendor) {
      subscribe<Vendor>('vendors', query(collection(db, 'vendors'), where('companyId', '==', companyId), where('id', '==', vendorId), limit(5)), 'vendors');
    }

    // Materials
    if (isSuper) {
      subscribe<Material>('materials', query(collection(db, 'materials'), limit(300)), 'materials');
    } else {
      subscribe<Material>('materials', query(collection(db, 'materials'), where('companyId', '==', companyId), limit(300)), 'materials');
    }

    // Helper for plant-scoped vs company/vendor-scoped queries
    const buildScopedQuery = (colName: string, rowLimit: number, supportsPlantScope = true): Query => {
      const ref = collection(db, colName);
      if (isSuper) return query(ref, limit(rowLimit));
      if (isVendor) {
        if (colName === 'purchaseOrders') {
          return query(
            ref,
            where('companyId', '==', companyId),
            where('vendorId', '==', vendorId),
            where('poStatus', 'in', ['Issued', 'Confirmed', 'In Progress', 'Completed', 'Cancelled']),
            limit(rowLimit)
          );
        }
        return query(ref, where('companyId', '==', companyId), where('vendorId', '==', vendorId), limit(rowLimit));
      }
      if (supportsPlantScope && plantIds.length > 0 && plantIds.length <= 10) {
        return query(ref, where('companyId', '==', companyId), where('plantId', 'in', plantIds), limit(rowLimit));
      }
      return query(ref, where('companyId', '==', companyId), limit(rowLimit));
    };

    subscribe<PurchaseOrder>('purchaseOrders', buildScopedQuery('purchaseOrders', 250, true), 'purchaseOrders');
    subscribe<PoItem>('poItems', buildScopedQuery('poItems', 500, true), 'poItems');
    subscribe<PoConfirmation>('poConfirmations', buildScopedQuery('poConfirmations', 200, false), 'poConfirmations');
    subscribe<AmendmentRequest>('amendmentRequests', buildScopedQuery('amendmentRequests', 200, false), 'amendmentRequests');
    subscribe<DeliverySchedule>('deliverySchedules', buildScopedQuery('deliverySchedules', 250, false), 'deliverySchedules');
    subscribe<DispatchRecord>('dispatches', buildScopedQuery('dispatches', 300, true), 'dispatches');
    subscribe<GoodsReceipt>('goodsReceipts', buildScopedQuery('goodsReceipts', 300, true), 'goodsReceipts');
    subscribe<InvoiceRecord>('invoices', buildScopedQuery('invoices', 250, true), 'invoices');
    subscribe<RemarkMessage>('remarks', buildScopedQuery('remarks', 300, false), 'remarks');

    // Notifications
    if (isSuper) {
      subscribe<NotificationItem>('notifications', query(collection(db, 'notifications'), limit(150)), 'notifications');
    } else if (isBuyer) {
      subscribe<NotificationItem>(
        'notifications',
        query(collection(db, 'notifications'), where('companyId', '==', companyId), where('targetRole', 'in', ['buyer', 'all']), limit(100)),
        'notifications'
      );
    } else if (isVendor) {
      subscribe<NotificationItem>(
        'notifications',
        query(collection(db, 'notifications'), where('companyId', '==', companyId), where('vendorId', '==', vendorId), where('targetRole', 'in', ['vendor', 'all']), limit(100)),
        'notifications'
      );
    }

    // Settings
    const settingsUnsub = onSnapshot(
      isSuper
        ? query(collection(db, 'systemSettings'), limit(10))
        : query(collection(db, 'systemSettings'), where('companyId', '==', companyId), limit(5)),
      (snap) => {
        const first = snap.docs[0]?.data() as SystemSettings | undefined;
        setState((prev) => ({ ...prev, settings: first ?? null }));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'systemSettings')
    );
    unsubs.push(settingsUnsub);

    // Super Admin / Buyer user management & audit logs
    if (isSuper) {
      subscribe<UserProfile>('users', query(collection(db, 'users'), limit(200)), 'users');
      subscribe<UserInvite>('userInvites', query(collection(db, 'userInvites'), limit(200)), 'userInvites');
      subscribe<AuditLogEntry>('auditLogs', query(collection(db, 'auditLogs'), limit(250)), 'auditLogs');
    } else if (isBuyer) {
      subscribe<UserProfile>('users', query(collection(db, 'users'), where('companyId', '==', companyId), limit(100)), 'users');
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, uid, role, status, companyId, vendorId, plantScopeKey]);

  return state;
}
