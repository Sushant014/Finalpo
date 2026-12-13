import React, { useState } from 'react';
import { Building2, Factory, Package, Plus, Search } from 'lucide-react';
import { ProcurementDataState } from '../../hooks/useProcurementData';
import {
  saveCompany,
  saveMaterial,
  savePlant,
  saveVendor,
} from '../../services/procurementService';
import { Material, Plant, UserProfile, Vendor } from '../../types/procurement';
import { formatCurrency } from '../../utils/validation';
import { EmptyState, ErrorBanner, Modal, SectionHeader, StatusTag } from '../common/UiPrimitives';

export function VendorManagementView({
  user,
  data,
}: {
  user: UserProfile;
  data: ProcurementDataState;
}) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Vendor | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const defaultCompanyId = user.companyId || data.companies[0]?.id || '';
  const [form, setForm] = useState({
    companyId: defaultCompanyId,
    vendorCode: '',
    name: '',
    supplyingPlant: '',
    email: '',
    phone: '',
    contactPerson: '',
    address: '',
    city: '',
    country: '',
    gstVatNumber: '',
    paymentTerms: 'Net 30',
    status: 'active' as Vendor['status'],
  });

  const openNew = () => {
    setEditing(null);
    setForm({
      companyId: user.companyId || data.companies[0]?.id || '',
      vendorCode: `VND-${101 + data.vendors.length}`,
      name: '',
      supplyingPlant: '',
      email: '',
      phone: '',
      contactPerson: '',
      address: '',
      city: '',
      country: '',
      gstVatNumber: '',
      paymentTerms: 'Net 30',
      status: 'active',
    });
    setModalOpen(true);
  };

  const openEdit = (v: Vendor) => {
    setEditing(v);
    setForm({
      companyId: v.companyId,
      vendorCode: v.vendorCode,
      name: v.name,
      supplyingPlant: v.supplyingPlant || '',
      email: v.email,
      phone: v.phone || '',
      contactPerson: v.contactPerson || '',
      address: v.address || '',
      city: v.city || '',
      country: v.country || '',
      gstVatNumber: v.gstVatNumber || '',
      paymentTerms: v.paymentTerms || 'Net 30',
      status: v.status,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.companyId) {
      setError('A Buyer Company must exist before creating a vendor.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveVendor(user, form, editing?.id);
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save vendor.');
    } finally {
      setSaving(false);
    }
  };

  const quickStatusChange = async (v: Vendor, nextStatus: Vendor['status']) => {
    setError(null);
    try {
      await saveVendor(user, { ...v, status: nextStatus }, v.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update vendor status.');
    }
  };

  const filtered = data.vendors.filter((v) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      v.vendorCode.toLowerCase().includes(q) ||
      v.name.toLowerCase().includes(q) ||
      v.email.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Vendor Management"
        subtitle="Approve, activate, deactivate, and manage supplying vendor organizations"
        actions={
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Vendor
          </button>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      <div className="bg-white border border-slate-200 rounded-lg p-3 flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vendor code, name, or email..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No Vendors Registered"
          description="Add your approved suppliers so purchase orders can be issued and tracked."
          action={
            <button
              type="button"
              onClick={openNew}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md cursor-pointer"
            >
              Register First Vendor
            </button>
          }
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Vendor Code</th>
                <th className="px-3 py-2.5 text-left font-medium">Name & Supplying Plant</th>
                <th className="px-3 py-2.5 text-left font-medium">Contact</th>
                <th className="px-3 py-2.5 text-left font-medium">Payment Terms</th>
                <th className="px-3 py-2.5 text-left font-medium">Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((v) => (
                <tr key={v.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono-tabular font-semibold text-slate-900">{v.vendorCode}</td>
                  <td className="px-3 py-2.5">
                    <div className="font-medium text-slate-900">{v.name}</div>
                    <div className="text-[11px] text-slate-500">{v.supplyingPlant || '—'} · {v.city || ''}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="text-slate-800">{v.email}</div>
                    <div className="text-[11px] text-slate-500">{v.contactPerson || '—'} · {v.phone || '—'}</div>
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">{v.paymentTerms || 'Net 30'}</td>
                  <td className="px-3 py-2.5">
                    <StatusTag status={v.status} />
                  </td>
                  <td className="px-4 py-2.5 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openEdit(v)}
                      className="text-blue-700 hover:underline font-medium cursor-pointer"
                    >
                      Edit
                    </button>
                    {v.status !== 'active' ? (
                      <button
                        type="button"
                        onClick={() => quickStatusChange(v, 'active')}
                        className="text-emerald-700 hover:underline font-medium cursor-pointer"
                      >
                        Activate
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => quickStatusChange(v, 'inactive')}
                        className="text-red-700 hover:underline font-medium cursor-pointer"
                      >
                        Deactivate
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Vendor ${editing.vendorCode}` : 'Register Vendor'}
      >
        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          {user.role === 'super_admin' && (
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Buyer Company</label>
              <select
                value={form.companyId}
                onChange={(e) => setForm({ ...form, companyId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                required
              >
                {data.companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} - {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block font-medium text-slate-700 mb-1">Vendor Code *</label>
            <input
              type="text"
              value={form.vendorCode}
              onChange={(e) => setForm({ ...form, vendorCode: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Vendor Name *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Vendor Email *</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Supplying Plant</label>
            <input
              type="text"
              value={form.supplyingPlant}
              onChange={(e) => setForm({ ...form, supplyingPlant: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Contact Person</label>
            <input
              type="text"
              value={form.contactPerson}
              onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Phone</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">GST / Tax ID</label>
            <input
              type="text"
              value={form.gstVatNumber}
              onChange={(e) => setForm({ ...form, gstVatNumber: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Payment Terms</label>
            <input
              type="text"
              value={form.paymentTerms}
              onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">City</label>
            <input
              type="text"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as Vendor['status'] })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
            >
              <option value="active">Active</option>
              <option value="pending_approval">Pending Approval</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Vendor'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function PlantManagementView({
  user,
  data,
}: {
  user: UserProfile;
  data: ProcurementDataState;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Plant | null>(null);
  const [companyModalOpen, setCompanyModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    companyId: user.companyId || data.companies[0]?.id || '',
    plantCode: '',
    name: '',
    location: '',
    city: '',
    country: '',
    managerName: '',
    contactEmail: '',
    status: 'active' as Plant['status'],
  });

  const [companyForm, setCompanyForm] = useState({
    code: '',
    name: '',
    taxId: '',
    currency: 'USD',
    city: '',
    country: '',
    contactEmail: user.email,
    status: 'active' as const,
  });

  const openNew = () => {
    setEditing(null);
    setForm({
      companyId: user.companyId || data.companies[0]?.id || '',
      plantCode: `PLT-0${data.plants.length + 1}`,
      name: '',
      location: '',
      city: '',
      country: '',
      managerName: '',
      contactEmail: '',
      status: 'active',
    });
    setModalOpen(true);
  };

  const handleSavePlant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.companyId) {
      setError('Create a buyer company first.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await savePlant(user, form, editing?.id);
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save plant.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await saveCompany(user, companyForm);
      setCompanyModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create company.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Plant & Company Management"
        subtitle="Manage buyer legal entities, receiving manufacturing plants, and warehouse locations"
        actions={
          <>
            {user.role === 'super_admin' && (
              <button
                type="button"
                onClick={() => setCompanyModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                <Building2 className="w-3.5 h-3.5" />
                New Buyer Company
              </button>
            )}
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
            >
              <Factory className="w-3.5 h-3.5" />
              Add Plant
            </button>
          </>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {data.companies.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {data.companies.map((c) => (
            <div key={c.id} className="bg-white border border-slate-200 rounded-lg p-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono-tabular font-semibold text-blue-700">{c.code}</span>
                <StatusTag status={c.status} />
              </div>
              <div className="mt-1.5 text-sm font-semibold text-slate-900">{c.name}</div>
              <div className="mt-1 text-slate-500">
                {c.currency} · {c.city || 'HQ'} {c.country ? `, ${c.country}` : ''}
              </div>
            </div>
          ))}
        </div>
      )}

      {data.plants.length === 0 ? (
        <EmptyState
          title="No Plants Configured"
          description="Add receiving plants so purchase orders and goods receipts can be assigned to specific facilities."
          action={
            <button
              type="button"
              onClick={openNew}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md cursor-pointer"
            >
              Add First Plant
            </button>
          }
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Plant Code</th>
                <th className="px-3 py-2.5 text-left font-medium">Plant Name</th>
                <th className="px-3 py-2.5 text-left font-medium">Location</th>
                <th className="px-3 py-2.5 text-left font-medium">Manager</th>
                <th className="px-3 py-2.5 text-left font-medium">Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.plants.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono-tabular font-semibold text-slate-900">{p.plantCode}</td>
                  <td className="px-3 py-2.5 font-medium text-slate-900">{p.name}</td>
                  <td className="px-3 py-2.5 text-slate-600">
                    {[p.location, p.city, p.country].filter(Boolean).join(', ') || '—'}
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">{p.managerName || '—'}</td>
                  <td className="px-3 py-2.5">
                    <StatusTag status={p.status} />
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(p);
                        setForm({
                          companyId: p.companyId,
                          plantCode: p.plantCode,
                          name: p.name,
                          location: p.location || '',
                          city: p.city || '',
                          country: p.country || '',
                          managerName: p.managerName || '',
                          contactEmail: p.contactEmail || '',
                          status: p.status,
                        });
                        setModalOpen(true);
                      }}
                      className="text-blue-700 hover:underline font-medium cursor-pointer"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Plant ${editing.plantCode}` : 'Add Receiving Plant'}
      >
        <form onSubmit={handleSavePlant} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Buyer Company</label>
            <select
              value={form.companyId}
              onChange={(e) => setForm({ ...form, companyId: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              required
            >
              {data.companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} - {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Plant Code *</label>
            <input
              type="text"
              value={form.plantCode}
              onChange={(e) => setForm({ ...form, plantCode: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              required
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-medium text-slate-700 mb-1">Plant Name *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Location / Dock</label>
            <input
              type="text"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">City</label>
            <input
              type="text"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Manager Name</label>
            <input
              type="text"
              value={form.managerName}
              onChange={(e) => setForm({ ...form, managerName: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as Plant['status'] })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Plant'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={companyModalOpen}
        onClose={() => setCompanyModalOpen(false)}
        title="Create Buyer Company"
      >
        <form onSubmit={handleSaveCompany} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Company Code *</label>
            <input
              type="text"
              value={companyForm.code}
              onChange={(e) => setCompanyForm({ ...companyForm, code: e.target.value })}
              placeholder="CORP-02"
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Currency *</label>
            <input
              type="text"
              value={companyForm.currency}
              onChange={(e) => setCompanyForm({ ...companyForm, currency: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              required
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-medium text-slate-700 mb-1">Legal Name *</label>
            <input
              type="text"
              value={companyForm.name}
              onChange={(e) => setCompanyForm({ ...companyForm, name: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">City</label>
            <input
              type="text"
              value={companyForm.city}
              onChange={(e) => setCompanyForm({ ...companyForm, city: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Country</label>
            <input
              type="text"
              value={companyForm.country}
              onChange={(e) => setCompanyForm({ ...companyForm, country: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setCompanyModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
            >
              Create Company
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function MaterialManagementView({
  user,
  data,
}: {
  user: UserProfile;
  data: ProcurementDataState;
}) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Material | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    companyId: user.companyId || data.companies[0]?.id || '',
    materialCode: '',
    eanUpc: '',
    shortText: '',
    sp: '',
    size: '',
    pattern: '',
    materialGroup: 'General',
    uom: 'PCS',
    standardUnitPrice: 0,
    currency: 'USD',
    status: 'active' as Material['status'],
  });

  const openNew = () => {
    setEditing(null);
    setForm({
      companyId: user.companyId || data.companies[0]?.id || '',
      materialCode: `MAT-${1001 + data.materials.length}`,
      eanUpc: '',
      shortText: '',
      sp: '',
      size: '',
      pattern: '',
      materialGroup: 'Textiles',
      uom: 'PCS',
      standardUnitPrice: 0,
      currency: 'USD',
      status: 'active',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.companyId) {
      setError('A Buyer Company must exist before creating materials.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveMaterial(user, form, editing?.id);
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save material.');
    } finally {
      setSaving(false);
    }
  };

  const filtered = data.materials.filter((m) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      m.materialCode.toLowerCase().includes(q) ||
      m.shortText.toLowerCase().includes(q) ||
      (m.eanUpc || '').toLowerCase().includes(q) ||
      m.materialGroup.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Material Management"
        subtitle="Master catalog of SKUs, EAN/UPC barcodes, SP specifications, sizes, patterns, and material groups"
        actions={
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
          >
            <Package className="w-3.5 h-3.5" />
            Add Material
          </button>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      <div className="bg-white border border-slate-200 rounded-lg p-3">
        <div className="relative max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search material code, EAN/UPC, short text, group..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No Materials Found"
          description="Add catalog materials with SP, Size, Pattern, and EAN/UPC codes for faster PO creation."
          action={
            <button
              type="button"
              onClick={openNew}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md cursor-pointer"
            >
              Add First Material
            </button>
          }
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Material Code</th>
                <th className="px-3 py-2.5 text-left font-medium">EAN / UPC</th>
                <th className="px-3 py-2.5 text-left font-medium">Short Text</th>
                <th className="px-3 py-2.5 text-left font-medium">SP</th>
                <th className="px-3 py-2.5 text-left font-medium">Size / Pattern</th>
                <th className="px-3 py-2.5 text-left font-medium">Group</th>
                <th className="px-3 py-2.5 text-right font-medium">Std. Price</th>
                <th className="px-3 py-2.5 text-left font-medium">Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono-tabular font-semibold text-slate-900">{m.materialCode}</td>
                  <td className="px-3 py-2.5 font-mono-tabular text-slate-600">{m.eanUpc || '—'}</td>
                  <td className="px-3 py-2.5 font-medium text-slate-800">{m.shortText}</td>
                  <td className="px-3 py-2.5 font-mono-tabular text-slate-700">{m.sp || '—'}</td>
                  <td className="px-3 py-2.5 text-slate-600">
                    {[m.size, m.pattern].filter(Boolean).join(' · ') || '—'}
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">{m.materialGroup}</td>
                  <td className="px-3 py-2.5 text-right font-mono-tabular">
                    {formatCurrency(m.standardUnitPrice || 0, m.currency || 'USD')} / {m.uom}
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusTag status={m.status} />
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(m);
                        setForm({
                          companyId: m.companyId,
                          materialCode: m.materialCode,
                          eanUpc: m.eanUpc || '',
                          shortText: m.shortText,
                          sp: m.sp || '',
                          size: m.size || '',
                          pattern: m.pattern || '',
                          materialGroup: m.materialGroup,
                          uom: m.uom,
                          standardUnitPrice: m.standardUnitPrice || 0,
                          currency: m.currency || 'USD',
                          status: m.status,
                        });
                        setModalOpen(true);
                      }}
                      className="text-blue-700 hover:underline font-medium cursor-pointer"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Material ${editing.materialCode}` : 'Add Material'}
      >
        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Material Code *</label>
            <input
              type="text"
              value={form.materialCode}
              onChange={(e) => setForm({ ...form, materialCode: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">EAN / UPC</label>
            <input
              type="text"
              value={form.eanUpc}
              onChange={(e) => setForm({ ...form, eanUpc: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-medium text-slate-700 mb-1">Short Text / Material Description *</label>
            <input
              type="text"
              value={form.shortText}
              onChange={(e) => setForm({ ...form, shortText: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">SP</label>
            <input
              type="text"
              value={form.sp}
              onChange={(e) => setForm({ ...form, sp: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Size</label>
            <input
              type="text"
              value={form.size}
              onChange={(e) => setForm({ ...form, size: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Pattern</label>
            <input
              type="text"
              value={form.pattern}
              onChange={(e) => setForm({ ...form, pattern: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Material Group *</label>
            <input
              type="text"
              value={form.materialGroup}
              onChange={(e) => setForm({ ...form, materialGroup: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">UOM *</label>
            <input
              type="text"
              value={form.uom}
              onChange={(e) => setForm({ ...form, uom: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Standard Unit Price</label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={form.standardUnitPrice}
              onChange={(e) => setForm({ ...form, standardUnitPrice: Number(e.target.value) })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
            />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Material'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
