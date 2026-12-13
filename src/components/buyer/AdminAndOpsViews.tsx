import React, { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  ExternalLink,
  FileDown,
  FileSpreadsheet,
  Search,
  UserPlus,
} from 'lucide-react';
import { ProcurementDataState } from '../../hooks/useProcurementData';
import {
  downloadDeliveryReportPdf,
  exportDeliveryReportExcel,
  exportPlantReportExcel,
  exportPurchaseOrdersExcel,
  exportVendorPerformanceExcel,
} from '../../services/excelPdfService';
import {
  createUserInvite,
  markNotificationRead,
  revokeInvite,
  saveSystemSettings,
  updateUserAccess,
  verifyVendorInvoice,
} from '../../services/procurementService';
import {
  InvoiceRecord,
  InvoiceVerificationStatus,
  UserProfile,
  UserRole,
  UserStatus,
} from '../../types/procurement';
import { formatCurrency, formatTimestamp } from '../../utils/validation';
import { EmptyState, ErrorBanner, Modal, SectionHeader, StatusTag } from '../common/UiPrimitives';

export function BuyerInvoiceView({
  user,
  data,
}: {
  user: UserProfile;
  data: ProcurementDataState;
}) {
  const [selected, setSelected] = useState<InvoiceRecord | null>(null);
  const [status, setStatus] = useState<InvoiceVerificationStatus>('Verified');
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    setError(null);
    try {
      await verifyVendorInvoice(user, selected, status, remarks);
      setSelected(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update invoice verification.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Invoice Management"
        subtitle="Review vendor-submitted invoices, tax breakdowns, and uploaded attachments"
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {data.invoices.length === 0 ? (
        <EmptyState
          title="No Invoices Submitted"
          description="Invoices uploaded by vendors against purchase orders and dispatches will appear here for verification."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Invoice #</th>
                <th className="px-3 py-2.5 text-left font-medium">PO # / Dispatch</th>
                <th className="px-3 py-2.5 text-left font-medium">Dates</th>
                <th className="px-3 py-2.5 text-right font-medium">Base / Tax / Total</th>
                <th className="px-3 py-2.5 text-left font-medium">File</th>
                <th className="px-3 py-2.5 text-left font-medium">Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono-tabular font-semibold text-slate-900">{inv.invoiceNumber}</td>
                  <td className="px-3 py-2.5">
                    <div className="font-mono-tabular text-blue-700 font-medium">{inv.poNumber}</div>
                    <div className="text-[11px] text-slate-500">{inv.dispatchNumber || 'PO-level invoice'}</div>
                  </td>
                  <td className="px-3 py-2.5 font-mono-tabular text-slate-700">
                    <div>Inv: {inv.invoiceDate}</div>
                    <div className="text-[11px] text-slate-500">Sub: {inv.submissionDate}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono-tabular">
                    <div>{formatCurrency(inv.invoiceAmount, inv.currency)} + {formatCurrency(inv.taxAmount, inv.currency)}</div>
                    <div className="font-semibold text-slate-900">{formatCurrency(inv.totalInvoiceAmount, inv.currency)}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="space-y-1">
                      {inv.fileUrl ? (
                        <a
                          href={inv.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>{inv.fileName || 'Document'}</span>
                        </a>
                      ) : (
                        <span className="text-slate-400">No file</span>
                      )}
                      {inv.supportingDocUrl && (
                        <div>
                          <a
                            href={inv.supportingDocUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-slate-700 hover:underline"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>{inv.supportingDocName || 'Supporting Doc'}</span>
                          </a>
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusTag status={inv.verificationStatus} />
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(inv);
                        setStatus(inv.verificationStatus === 'Pending Verification' ? 'Verified' : inv.verificationStatus);
                        setRemarks(inv.buyerVerificationRemarks || '');
                      }}
                      className="text-blue-700 hover:underline font-medium cursor-pointer"
                    >
                      Verify / Review
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Verify Invoice ${selected.invoiceNumber}` : ''}
        subtitle={selected ? `Linked PO ${selected.poNumber} · Total ${formatCurrency(selected.totalInvoiceAmount, selected.currency)}` : ''}
      >
        {selected && (
          <form onSubmit={handleReview} className="space-y-4 text-xs">
            <div className="bg-slate-50 border border-slate-200 rounded p-3 space-y-1">
              <div>Tax Details: {selected.taxDetails || 'Standard tax'}</div>
              <div>Base Amount: {formatCurrency(selected.invoiceAmount, selected.currency)} · Tax: {formatCurrency(selected.taxAmount, selected.currency)}</div>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Verification Decision</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as InvoiceVerificationStatus)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                <option value="Verified">Verified</option>
                <option value="Approved">Approved</option>
                <option value="On Hold">On Hold</option>
                <option value="Rejected">Rejected</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Buyer Verification Remarks</label>
              <textarea
                rows={3}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Note matching GRN reference or discrepancy details..."
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Verification'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export function ReportsAnalyticsView({ data }: { data: ProcurementDataState }) {
  const reports = [
    {
      title: 'Purchase Order Master Export',
      description: 'Complete PO headers and all material line items (`SP`, `Size`, `Pattern`, quantities, amounts).',
      type: 'Excel (.xlsx)',
      onAction: () => exportPurchaseOrdersExcel(data.purchaseOrders, data.poItems),
    },
    {
      title: 'Vendor Performance Report',
      description: 'Supplier fulfillment rates, total PO counts, committed value, and overdue deliveries.',
      type: 'Excel (.xlsx)',
      onAction: () => exportVendorPerformanceExcel(data.purchaseOrders, data.vendors),
    },
    {
      title: 'Plant Distribution Report',
      description: 'Plant-wise open/completed PO counts, ordered vs received quantities, and total spend.',
      type: 'Excel (.xlsx)',
      onAction: () => exportPlantReportExcel(data.purchaseOrders),
    },
    {
      title: 'Delivery & Dispatch Reconciliation',
      description: 'Item-level pending dispatch/receipt balances alongside complete transporter dispatch logs.',
      type: 'Excel (.xlsx)',
      onAction: () => exportDeliveryReportExcel(data.poItems, data.dispatches),
    },
    {
      title: 'Printable Delivery Summary Report',
      description: 'Formatted landscape PDF report ready for operations meetings and supplier reviews.',
      type: 'PDF (.pdf)',
      onAction: () => downloadDeliveryReportPdf('Enterprise Procurement Delivery Report', data.purchaseOrders, data.poItems),
    },
  ];

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Reports and Analytics"
        subtitle="Download live Excel workbooks and printable PDF procurement reports"
      />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {reports.map((r) => (
          <div key={r.title} className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
            <div>
              <div className="text-xs font-medium text-blue-700">{r.type}</div>
              <h2 className="mt-1 text-sm font-semibold text-slate-900">{r.title}</h2>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{r.description}</p>
            </div>
            <button
              type="button"
              onClick={r.onAction}
              className="mt-4 inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
            >
              {r.type.includes('PDF') ? <FileDown className="w-3.5 h-3.5" /> : <FileSpreadsheet className="w-3.5 h-3.5" />}
              Download Report
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function NotificationsView({
  user,
  data,
}: {
  user: UserProfile;
  data: ProcurementDataState;
}) {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const sorted = [...data.notifications].filter((n) => (filter === 'unread' ? !n.isRead : true));

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Notifications"
        subtitle="Real-time procurement alerts and email dispatch statuses"
        actions={
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                filter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              All ({data.notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                filter === 'unread' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Unread ({data.notifications.filter((n) => !n.isRead).length})
            </button>
          </div>
        }
      />

      {sorted.length === 0 ? (
        <EmptyState
          title="No Notifications"
          description="System events such as issued POs, confirmations, dispatches, and invoice uploads appear here."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          {sorted.map((n) => (
            <div
              key={n.id}
              className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                n.isRead ? 'bg-white' : 'bg-blue-50/40'
              }`}
            >
              <div className="flex items-start gap-3">
                <Bell className={`w-4 h-4 shrink-0 mt-0.5 ${n.isRead ? 'text-slate-400' : 'text-blue-700'}`} />
                <div>
                  <div className="font-semibold text-slate-900">
                    {n.title}
                    <span className="ml-2 font-normal text-slate-500">· {n.eventType}</span>
                  </div>
                  <p className="mt-0.5 text-slate-600">{n.message}</p>
                  <div className="mt-1 text-[11px] text-slate-400 font-mono-tabular">
                    {formatTimestamp(n.createdAt)} · Email relay: {n.emailDispatched ? 'Sent' : 'In-App'}
                  </div>
                </div>
              </div>
              {!n.isRead && (
                <button
                  type="button"
                  onClick={() => markNotificationRead(user, n.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 border border-blue-200 rounded hover:bg-blue-50 shrink-0 cursor-pointer"
                >
                  <Check className="w-3 h-3" />
                  Mark Read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function UserManagementView({
  user,
  data,
}: {
  user: UserProfile;
  data: ProcurementDataState;
}) {
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [inviteForm, setInviteForm] = useState({
    email: '',
    displayName: '',
    role: 'buyer' as 'super_admin' | 'buyer' | 'vendor',
    companyId: user.companyId || data.companies[0]?.id || '',
    vendorId: '',
    plantIds: [] as string[],
    autoActivate: true,
  });

  const [editForm, setEditForm] = useState({
    role: 'buyer' as UserRole,
    status: 'active' as UserStatus,
    companyId: '',
    vendorId: '',
    plantIds: [] as string[],
  });

  const isSuper = user.role === 'super_admin';

  const togglePlantSelection = (
    plantId: string,
    current: string[],
    setter: (next: string[]) => void
  ) => {
    if (current.includes(plantId)) {
      setter(current.filter((id) => id !== plantId));
    } else {
      setter([...current, plantId]);
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await createUserInvite(user, {
        ...inviteForm,
        permissions: inviteForm.role === 'super_admin' ? ['all'] : ['standard'],
      });
      setInviteOpen(false);
      setInviteForm({
        email: '',
        displayName: '',
        role: 'buyer',
        companyId: user.companyId || data.companies[0]?.id || '',
        vendorId: '',
        plantIds: [],
        autoActivate: true,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create invite.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSaving(true);
    setError(null);
    try {
      await updateUserAccess(user, editingUser.uid, {
        ...editForm,
        permissions: editForm.role === 'super_admin' ? ['all'] : ['standard'],
      });
      setEditingUser(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user access.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggleStatus = async (target: UserProfile, nextStatus: UserStatus) => {
    if (target.uid === user.uid && nextStatus !== 'active') {
      setError('You cannot deactivate your own active Super Admin session.');
      return;
    }
    if (nextStatus === 'active' && target.role === 'pending') {
      setEditingUser(target);
      setEditForm({
        role: 'buyer',
        status: 'active',
        companyId: target.companyId || data.companies[0]?.id || '',
        vendorId: target.vendorId || '',
        plantIds: target.plantIds || [],
      });
      setError('Select a Buyer, Vendor, or Super Admin role before activating a pending user.');
      return;
    }
    if (nextStatus === 'active' && target.role === 'vendor' && !target.vendorId) {
      setEditingUser(target);
      setEditForm({
        role: target.role,
        status: 'active',
        companyId: target.companyId || data.companies[0]?.id || '',
        vendorId: target.vendorId || '',
        plantIds: target.plantIds || [],
      });
      setError('Assign a vendor company before activating a Vendor account.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await updateUserAccess(user, target.uid, {
        role: target.role,
        status: nextStatus,
        companyId: target.companyId || '',
        vendorId: target.vendorId || '',
        plantIds: target.plantIds || [],
        permissions: target.role === 'super_admin' ? ['all'] : target.permissions || ['standard'],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user status.');
    } finally {
      setSaving(false);
    }
  };

  const inviteCompanyPlants = data.plants.filter((p) => !inviteForm.companyId || p.companyId === inviteForm.companyId);
  const editCompanyPlants = data.plants.filter((p) => !editForm.companyId || p.companyId === editForm.companyId);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="User Management & Access Control"
        subtitle="Invite buyer and vendor accounts, assign company/plant scopes, and activate or deactivate users"
        actions={
          isSuper ? (
            <button
              type="button"
              onClick={() => setInviteOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Invite User Account
            </button>
          ) : undefined
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-semibold text-slate-900">
          Registered Users ({data.users.length})
        </div>
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
            <tr>
              <th className="px-4 py-2.5 text-left font-medium">User</th>
              <th className="px-3 py-2.5 text-left font-medium">Role</th>
              <th className="px-3 py-2.5 text-left font-medium">Company / Vendor Scope</th>
              <th className="px-3 py-2.5 text-left font-medium">Status</th>
              {isSuper && <th className="px-4 py-2.5 text-right font-medium">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.users.map((u) => {
              const comp = data.companies.find((c) => c.id === u.companyId);
              const vnd = data.vendors.find((v) => v.id === u.vendorId);
              const isSelf = u.uid === user.uid;
              return (
                <tr key={u.uid} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-slate-900">
                      {u.displayName}
                      {isSelf && <span className="ml-1.5 text-[10px] font-medium text-blue-700">(You)</span>}
                    </div>
                    <div className="text-[11px] text-slate-500">{u.email}</div>
                  </td>
                  <td className="px-3 py-2.5 font-medium text-slate-800">{u.role}</td>
                  <td className="px-3 py-2.5 text-slate-600">
                    {comp ? `${comp.code}` : 'Unassigned'}
                    {vnd ? ` · Vendor ${vnd.vendorCode}` : ''}
                    {u.plantIds?.length ? ` · ${u.plantIds.length} plant(s)` : ''}
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusTag status={u.status} />
                  </td>
                  {isSuper && (
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-3">
                        {u.status !== 'active' ? (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleQuickToggleStatus(u, 'active')}
                            className="text-emerald-700 hover:underline font-medium cursor-pointer disabled:opacity-50"
                          >
                            Activate
                          </button>
                        ) : (
                          !isSelf && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleQuickToggleStatus(u, 'inactive')}
                              className="text-amber-700 hover:underline font-medium cursor-pointer disabled:opacity-50"
                            >
                              Deactivate
                            </button>
                          )
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingUser(u);
                            setEditForm({
                              role: u.role,
                              status: u.status,
                              companyId: u.companyId || data.companies[0]?.id || '',
                              vendorId: u.vendorId || '',
                              plantIds: u.plantIds || [],
                            });
                          }}
                          className="text-blue-700 hover:underline font-medium cursor-pointer"
                        >
                          Assign Role / Status
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {isSuper && data.userInvites.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <div className="px-4 py-3 border-b border-slate-200 text-xs font-semibold text-slate-900">
            User Invitations ({data.userInvites.length})
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Email</th>
                <th className="px-3 py-2.5 text-left font-medium">Role</th>
                <th className="px-3 py-2.5 text-left font-medium">Activation Mode</th>
                <th className="px-3 py-2.5 text-left font-medium">Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.userInvites.map((inv) => (
                <tr key={inv.id}>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-slate-900">{inv.email}</div>
                    <div className="text-[11px] text-slate-500">{inv.displayName}</div>
                  </td>
                  <td className="px-3 py-2.5">{inv.role}</td>
                  <td className="px-3 py-2.5 text-slate-600">
                    {inv.autoActivate === false ? 'Manual admin approval' : 'Auto-activate on verify'}
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusTag status={inv.status} />
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {inv.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => revokeInvite(user, inv.id)}
                        className="text-red-700 hover:underline font-medium cursor-pointer"
                      >
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Invite Buyer, Vendor, or Admin User">
        <form onSubmit={handleInviteSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Work Email Address *</label>
            <input
              type="email"
              value={inviteForm.email}
              onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
              placeholder="user@company.com"
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Full Name *</label>
            <input
              type="text"
              value={inviteForm.displayName}
              onChange={(e) => setInviteForm({ ...inviteForm, displayName: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Role</label>
              <select
                value={inviteForm.role}
                onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value as 'super_admin' | 'buyer' | 'vendor' })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                <option value="buyer">Buyer</option>
                <option value="vendor">Vendor</option>
                <option value="super_admin">Super Admin</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Buyer Company</label>
              <select
                value={inviteForm.companyId}
                onChange={(e) => setInviteForm({ ...inviteForm, companyId: e.target.value, plantIds: [] })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                <option value="">Select company...</option>
                {data.companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} - {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {inviteForm.role === 'vendor' && (
            <div>
              <label className="block font-medium text-slate-700 mb-1">Assigned Vendor Company *</label>
              <select
                value={inviteForm.vendorId}
                onChange={(e) => setInviteForm({ ...inviteForm, vendorId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                required
              >
                <option value="">Select vendor...</option>
                {data.vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.vendorCode} - {v.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {inviteForm.role === 'buyer' && inviteCompanyPlants.length > 0 && (
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Assigned Plant Scope (optional — empty grants company-wide buyer access)
              </label>
              <div className="max-h-28 overflow-y-auto border border-slate-200 rounded-md p-2 space-y-1 bg-slate-50">
                {inviteCompanyPlants.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={inviteForm.plantIds.includes(p.id)}
                      onChange={() =>
                        togglePlantSelection(p.id, inviteForm.plantIds, (next) =>
                          setInviteForm({ ...inviteForm, plantIds: next })
                        )
                      }
                    />
                    <span>
                      {p.plantCode} - {p.name}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}
          <label className="flex items-start gap-2 pt-1 text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={inviteForm.autoActivate}
              onChange={(e) => setInviteForm({ ...inviteForm, autoActivate: e.target.checked })}
              className="mt-0.5"
            />
            <span>Activate account automatically after the user claims this invitation and verifies their email</span>
          </label>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setInviteOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
            >
              {saving ? 'Inviting...' : 'Create Invitation'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editingUser)}
        onClose={() => setEditingUser(null)}
        title={editingUser ? `Assign Access — ${editingUser.email}` : ''}
      >
        {editingUser && (
          <form onSubmit={handleUpdateUser} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Role</label>
                <select
                  value={editForm.role}
                  onChange={(e) => setEditForm({ ...editForm, role: e.target.value as UserRole })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  <option value="super_admin">Super Admin</option>
                  <option value="buyer">Buyer</option>
                  <option value="vendor">Vendor</option>
                  <option value="pending">Pending</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Account Status</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm({ ...editForm, status: e.target.value as UserStatus })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  <option value="active">Active</option>
                  <option value="pending">Pending</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Buyer Company</label>
              <select
                value={editForm.companyId}
                onChange={(e) => setEditForm({ ...editForm, companyId: e.target.value, plantIds: [] })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                <option value="">None</option>
                {data.companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} - {c.name}
                  </option>
                ))}
              </select>
            </div>
            {editForm.role === 'vendor' && (
              <div>
                <label className="block font-medium text-slate-700 mb-1">Vendor Company</label>
                <select
                  value={editForm.vendorId}
                  onChange={(e) => setEditForm({ ...editForm, vendorId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  required
                >
                  <option value="">Select vendor...</option>
                  {data.vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.vendorCode} - {v.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {editForm.role === 'buyer' && editCompanyPlants.length > 0 && (
              <div>
                <label className="block font-medium text-slate-700 mb-1">Assigned Plant Scope</label>
                <div className="max-h-28 overflow-y-auto border border-slate-200 rounded-md p-2 space-y-1 bg-slate-50">
                  {editCompanyPlants.map((p) => (
                    <label key={p.id} className="flex items-center gap-2 text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editForm.plantIds.includes(p.id)}
                        onChange={() =>
                          togglePlantSelection(p.id, editForm.plantIds, (next) =>
                            setEditForm({ ...editForm, plantIds: next })
                          )
                        }
                      />
                      <span>
                        {p.plantCode} - {p.name}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
              >
                {saving ? 'Updating...' : 'Save Access'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export function AuditLogsView({ data }: { data: ProcurementDataState }) {
  const [search, setSearch] = useState('');
  const filtered = data.auditLogs.filter((l) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      l.action.toLowerCase().includes(q) ||
      l.actorEmail.toLowerCase().includes(q) ||
      l.summary.toLowerCase().includes(q) ||
      l.entityType.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Immutable Audit Logs"
        subtitle="Append-only security and procurement transaction trail"
      />
      <div className="bg-white border border-slate-200 rounded-lg p-3">
        <div className="relative max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by action, actor email, entity, summary..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No Audit Entries" description="Privileged and transactional actions are logged automatically." />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Timestamp</th>
                <th className="px-3 py-2.5 text-left font-medium">Actor</th>
                <th className="px-3 py-2.5 text-left font-medium">Action</th>
                <th className="px-3 py-2.5 text-left font-medium">Entity</th>
                <th className="px-4 py-2.5 text-left font-medium">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono-tabular text-slate-500 whitespace-nowrap">
                    {formatTimestamp(l.createdAt)}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="text-slate-900 font-medium">{l.actorEmail}</div>
                    <div className="text-[11px] text-slate-500">{l.actorRole}</div>
                  </td>
                  <td className="px-3 py-2.5 font-mono-tabular font-semibold text-slate-800">{l.action}</td>
                  <td className="px-3 py-2.5 font-mono-tabular text-slate-600">
                    {l.entityType} · {l.entityId}
                  </td>
                  <td className="px-4 py-2.5 text-slate-700">{l.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function SettingsView({
  user,
  data,
}: {
  user: UserProfile;
  data: ProcurementDataState;
}) {
  const [form, setForm] = useState({
    companyId: data.settings?.companyId || user.companyId || data.companies[0]?.id || '',
    defaultCurrency: data.settings?.defaultCurrency || 'USD',
    defaultPaymentTerms: data.settings?.defaultPaymentTerms || 'Net 30',
    requireCompletionVerification: data.settings?.requireCompletionVerification ?? true,
    allowOverDispatchAdjustment: data.settings?.allowOverDispatchAdjustment ?? false,
    emailNotificationsEnabled: data.settings?.emailNotificationsEnabled ?? true,
    overdueGraceDays: data.settings?.overdueGraceDays ?? 2,
    poNumberPrefix: data.settings?.poNumberPrefix || 'PO-2026-',
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!data.settings) return;
    setForm({
      companyId: data.settings.companyId || user.companyId || data.companies[0]?.id || '',
      defaultCurrency: data.settings.defaultCurrency || 'USD',
      defaultPaymentTerms: data.settings.defaultPaymentTerms || 'Net 30',
      requireCompletionVerification: data.settings.requireCompletionVerification ?? true,
      allowOverDispatchAdjustment: data.settings.allowOverDispatchAdjustment ?? false,
      emailNotificationsEnabled: data.settings.emailNotificationsEnabled ?? true,
      overdueGraceDays: data.settings.overdueGraceDays ?? 2,
      poNumberPrefix: data.settings.poNumberPrefix || 'PO-2026-',
    });
  }, [data.settings, user.companyId, data.companies]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await saveSystemSettings(user, form);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="System Settings"
        subtitle="Configure default procurement parameters, completion rules, and email alert dispatching"
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {saved && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-4 py-3 flex items-center gap-2 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>System settings saved to Firestore.</span>
        </div>
      )}

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-lg p-6 max-w-2xl space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Default Currency</label>
            <input
              type="text"
              value={form.defaultCurrency}
              onChange={(e) => setForm({ ...form, defaultCurrency: e.target.value.toUpperCase() })}
              maxLength={8}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Default Payment Terms</label>
            <input
              type="text"
              value={form.defaultPaymentTerms}
              onChange={(e) => setForm({ ...form, defaultPaymentTerms: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">PO Number Prefix</label>
            <input
              type="text"
              value={form.poNumberPrefix}
              onChange={(e) => setForm({ ...form, poNumberPrefix: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Overdue Grace Days</label>
            <input
              type="number"
              min={0}
              max={90}
              value={form.overdueGraceDays}
              onChange={(e) => setForm({ ...form, overdueGraceDays: Number(e.target.value) })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
            />
          </div>
        </div>

        <div className="space-y-2.5 pt-2 border-t border-slate-200">
          <label className="flex items-center gap-2.5 text-slate-800">
            <input
              type="checkbox"
              checked={form.requireCompletionVerification}
              onChange={(e) => setForm({ ...form, requireCompletionVerification: e.target.checked })}
            />
            <span>Require buyer completion verification after full receipt before closing PO</span>
          </label>
          <label className="flex items-center gap-2.5 text-slate-800">
            <input
              type="checkbox"
              checked={form.allowOverDispatchAdjustment}
              onChange={(e) => setForm({ ...form, allowOverDispatchAdjustment: e.target.checked })}
            />
            <span>Permit explicit buyer adjustment entries for excess receipt tolerances</span>
          </label>
          <label className="flex items-center gap-2.5 text-slate-800">
            <input
              type="checkbox"
              checked={form.emailNotificationsEnabled}
              onChange={(e) => setForm({ ...form, emailNotificationsEnabled: e.target.checked })}
            />
            <span>Enable server-side email notification relay (when EMAIL_WEBHOOK_URL is configured)</span>
          </label>
        </div>

        <div className="pt-3 border-t border-slate-200 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save System Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
