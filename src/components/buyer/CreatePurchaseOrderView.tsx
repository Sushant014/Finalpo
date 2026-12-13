import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { ProcurementDataState } from '../../hooks/useProcurementData';
import {
  downloadPoImportTemplate,
  exportValidationErrorsExcel,
  parseAndValidatePoExcel,
  PoImportValidationResult,
} from '../../services/excelPdfService';
import {
  bulkImportPurchaseOrders,
  calculateMonthAndWeek,
  createPurchaseOrder,
  generateUniquePoRecordId,
  NewPoLineInput,
  updatePurchaseOrder,
} from '../../services/procurementService';
import { AppRoute, PoItem, PurchaseOrder, UserProfile } from '../../types/procurement';
import { formatCurrency } from '../../utils/validation';
import { EmptyState, ErrorBanner, SectionHeader } from '../common/UiPrimitives';

interface EditableLineState extends NewPoLineInput {
  dispatchedQty?: number;
}

function createEmptyLine(defaultExpectedDate: string, defaultMaterialGroup = 'General'): EditableLineState {
  return {
    eanUpc: '',
    materialId: '',
    materialCode: '',
    shortText: '',
    sp: '',
    size: '',
    pattern: '',
    materialGroup: defaultMaterialGroup,
    orderedQty: 1,
    uom: 'PCS',
    unitPrice: 0,
    expectedDeliveryDate: defaultExpectedDate,
    buyerRemarks: '',
    dispatchedQty: 0,
  };
}

export function CreatePurchaseOrderView({
  user,
  data,
  editingPo = null,
  editingItems = [],
  onCancelEdit,
  onNavigate,
}: {
  user: UserProfile;
  data: ProcurementDataState;
  editingPo?: PurchaseOrder | null;
  editingItems?: PoItem[];
  onCancelEdit?: () => void;
  onNavigate: (route: AppRoute) => void;
}) {
  const isEditMode = Boolean(editingPo);
  const hasDispatches = Boolean(editingPo && editingPo.totalDispatchedQty > 0);
  const isPoNumberLocked = Boolean(editingPo && editingPo.poStatus !== 'Draft');

  const [mode, setMode] = useState<'manual' | 'excel'>('manual');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const activeCompanies = data.companies.filter((c) => c.status === 'active');
  const activePlants = data.plants.filter((p) => p.status === 'active');
  const activeVendors = data.vendors.filter((v) => v.status === 'active');

  const defaultCompanyId = user.companyId || activeCompanies[0]?.id || '';
  const todayStr = new Date().toISOString().slice(0, 10);
  const defaultDeliveryStr = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  const prefix = data.settings?.poNumberPrefix || 'PO-2026-';

  const [recordId, setRecordId] = useState<string>(() => generateUniquePoRecordId());
  const [companyId, setCompanyId] = useState(defaultCompanyId);
  const [plantId, setPlantId] = useState(activePlants[0]?.id || '');
  const [deliveryPlantId, setDeliveryPlantId] = useState(activePlants[0]?.id || '');
  const [deliveryPlant, setDeliveryPlant] = useState(
    activePlants[0] ? `${activePlants[0].plantCode} - ${activePlants[0].name}` : ''
  );
  const [deliveryPlantTouched, setDeliveryPlantTouched] = useState(false);

  const [vendorId, setVendorId] = useState(activeVendors[0]?.id || '');
  const [supplyingPlant, setSupplyingPlant] = useState(activeVendors[0]?.supplyingPlant || '');
  const [supplyingPlantTouched, setSupplyingPlantTouched] = useState(false);

  const [poNumber, setPoNumber] = useState(
    `${prefix}${String(data.purchaseOrders.length + 1001).padStart(4, '0')}`
  );
  const [poCreationDate, setPoCreationDate] = useState(todayStr);
  const [poApprovalDate, setPoApprovalDate] = useState('');
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(defaultDeliveryStr);
  const [currency, setCurrency] = useState(data.settings?.defaultCurrency || 'USD');
  const [paymentTerms, setPaymentTerms] = useState(data.settings?.defaultPaymentTerms || 'Net 30');
  const [materialGroup, setMaterialGroup] = useState('General');
  const [buyerRemarks, setBuyerRemarks] = useState('');
  const [lines, setLines] = useState<EditableLineState[]>([createEmptyLine(defaultDeliveryStr)]);

  // Excel bulk import state
  const [importValidation, setImportValidation] = useState<PoImportValidationResult | null>(null);
  const [selectedFileName, setSelectedFileName] = useState('');

  // Populate or reset form when switching between Create and Edit mode
  useEffect(() => {
    setError(null);
    setSuccessMsg(null);
    if (editingPo) {
      setMode('manual');
      setRecordId(editingPo.id);
      setCompanyId(editingPo.companyId);
      setPlantId(editingPo.plantId);
      setDeliveryPlantId(editingPo.deliveryPlantId || editingPo.plantId);
      setDeliveryPlant(
        editingPo.deliveryPlant || `${editingPo.plantCode} - ${editingPo.plantName}`
      );
      setDeliveryPlantTouched(true);
      setVendorId(editingPo.vendorId);
      setSupplyingPlant(editingPo.supplyingPlant || '');
      setSupplyingPlantTouched(true);
      setPoNumber(editingPo.poNumber);
      setPoCreationDate(editingPo.poCreationDate);
      setPoApprovalDate(editingPo.poApprovalDate || '');
      setExpectedDeliveryDate(editingPo.expectedDeliveryDate);
      setCurrency(editingPo.currency || 'USD');
      setPaymentTerms(editingPo.paymentTerms || 'Net 30');
      setMaterialGroup(editingPo.materialGroup || 'General');
      setBuyerRemarks(editingPo.buyerRemarks || '');

      const sortedItems = [...editingItems].sort((a, b) => a.lineNumber - b.lineNumber);
      setLines(
        sortedItems.length > 0
          ? sortedItems.map((it) => ({
              id: it.id,
              eanUpc: it.eanUpc || '',
              materialId: it.materialId || '',
              materialCode: it.materialCode,
              shortText: it.shortText,
              sp: it.sp || '',
              size: it.size || '',
              pattern: it.pattern || '',
              materialGroup: it.materialGroup || editingPo.materialGroup || 'General',
              orderedQty: it.orderedQty,
              uom: it.uom,
              unitPrice: it.unitPrice,
              expectedDeliveryDate: it.expectedDeliveryDate || editingPo.expectedDeliveryDate,
              buyerRemarks: it.buyerRemarks || '',
              dispatchedQty: it.dispatchedQty,
            }))
          : [createEmptyLine(editingPo.expectedDeliveryDate, editingPo.materialGroup || 'General')]
      );
    } else {
      const nextToday = new Date().toISOString().slice(0, 10);
      const nextDue = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
      const initPlant = activePlants.find((p) => !defaultCompanyId || p.companyId === defaultCompanyId) || activePlants[0];
      const initVendor = activeVendors.find((v) => !defaultCompanyId || v.companyId === defaultCompanyId) || activeVendors[0];

      setRecordId(generateUniquePoRecordId());
      setCompanyId(defaultCompanyId);
      setPlantId(initPlant?.id || '');
      setDeliveryPlantId(initPlant?.id || '');
      setDeliveryPlant(initPlant ? `${initPlant.plantCode} - ${initPlant.name}` : '');
      setDeliveryPlantTouched(false);
      setVendorId(initVendor?.id || '');
      setSupplyingPlant(initVendor?.supplyingPlant || '');
      setSupplyingPlantTouched(false);
      setPoNumber(`${prefix}${String(data.purchaseOrders.length + 1001).padStart(4, '0')}`);
      setPoCreationDate(nextToday);
      setPoApprovalDate('');
      setExpectedDeliveryDate(nextDue);
      setCurrency(data.settings?.defaultCurrency || 'USD');
      setPaymentTerms(initVendor?.paymentTerms || data.settings?.defaultPaymentTerms || 'Net 30');
      setMaterialGroup('General');
      setBuyerRemarks('');
      setLines([createEmptyLine(nextDue, 'General')]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingPo?.id]);

  const scopedPlants = useMemo(
    () => activePlants.filter((p) => !companyId || p.companyId === companyId),
    [activePlants, companyId]
  );
  const scopedVendors = useMemo(
    () => activeVendors.filter((v) => !companyId || v.companyId === companyId),
    [activeVendors, companyId]
  );
  const scopedMaterials = useMemo(
    () => data.materials.filter((m) => m.status === 'active' && (!companyId || m.companyId === companyId)),
    [data.materials, companyId]
  );

  useEffect(() => {
    if (!isEditMode && !companyId && defaultCompanyId) setCompanyId(defaultCompanyId);
  }, [companyId, defaultCompanyId, isEditMode]);

  useEffect(() => {
    if (!isEditMode && scopedPlants.length > 0 && !scopedPlants.some((p) => p.id === plantId)) {
      const firstPlant = scopedPlants[0];
      setPlantId(firstPlant.id);
      if (!deliveryPlantTouched) {
        setDeliveryPlantId(firstPlant.id);
        setDeliveryPlant(`${firstPlant.plantCode} - ${firstPlant.name}`);
      }
    }
  }, [scopedPlants, plantId, isEditMode, deliveryPlantTouched]);

  useEffect(() => {
    if (!isEditMode && scopedVendors.length > 0 && !scopedVendors.some((v) => v.id === vendorId)) {
      const firstVendor = scopedVendors[0];
      setVendorId(firstVendor.id);
      if (!supplyingPlantTouched) {
        setSupplyingPlant(firstVendor.supplyingPlant || '');
      }
    }
  }, [scopedVendors, vendorId, isEditMode, supplyingPlantTouched]);

  // Automatic Month and Week calculations from Delivery Date
  const { month: computedMonth, weekNumber: computedWeek } = useMemo(
    () => calculateMonthAndWeek(expectedDeliveryDate),
    [expectedDeliveryDate]
  );

  const totalOrderedQty = useMemo(
    () => lines.reduce((sum, l) => sum + Number(l.orderedQty || 0), 0),
    [lines]
  );

  const totalAmount = useMemo(
    () => lines.reduce((sum, l) => sum + Number(l.orderedQty || 0) * Number(l.unitPrice || 0), 0),
    [lines]
  );

  const handlePlantSelectChange = (nextPlantId: string) => {
    setPlantId(nextPlantId);
    if (!deliveryPlantTouched) {
      const p = scopedPlants.find((item) => item.id === nextPlantId);
      if (p) {
        setDeliveryPlantId(p.id);
        setDeliveryPlant(`${p.plantCode} - ${p.name}`);
      }
    }
  };

  const handleDeliveryPlantSelectChange = (nextDelivPlantId: string) => {
    setDeliveryPlantTouched(true);
    setDeliveryPlantId(nextDelivPlantId);
    if (nextDelivPlantId !== 'CUSTOM') {
      const p = scopedPlants.find((item) => item.id === nextDelivPlantId);
      if (p) {
        setDeliveryPlant(`${p.plantCode} - ${p.name}`);
      }
    }
  };

  const handleVendorSelectChange = (nextVendorId: string) => {
    setVendorId(nextVendorId);
    const v = scopedVendors.find((item) => item.id === nextVendorId);
    if (v) {
      if (!supplyingPlantTouched) {
        setSupplyingPlant(v.supplyingPlant || '');
      }
      if (!isEditMode && v.paymentTerms) {
        setPaymentTerms(v.paymentTerms);
      }
    }
  };

  const applyMaterialToLine = (idx: number, matId: string) => {
    const mat = scopedMaterials.find((m) => m.id === matId);
    if (!mat) return;
    setLines((prev) =>
      prev.map((line, i) =>
        i === idx
          ? {
              ...line,
              materialId: mat.id,
              materialCode: mat.materialCode,
              eanUpc: mat.eanUpc || '',
              shortText: mat.shortText,
              sp: mat.sp || '',
              size: mat.size || '',
              pattern: mat.pattern || '',
              materialGroup: mat.materialGroup,
              uom: mat.uom,
              unitPrice: mat.standardUnitPrice || 0,
            }
          : line
      )
    );
  };

  const handleManualSubmit = async (issueImmediately: boolean) => {
    setError(null);
    setSuccessMsg(null);
    const company =
      activeCompanies.find((c) => c.id === companyId) ||
      data.companies.find((c) => c.id === companyId) ||
      activeCompanies[0];
    const plant =
      scopedPlants.find((p) => p.id === plantId) ||
      data.plants.find((p) => p.id === plantId) ||
      scopedPlants[0];
    const vendor =
      scopedVendors.find((v) => v.id === vendorId) ||
      data.vendors.find((v) => v.id === vendorId) ||
      scopedVendors[0];

    if (!company || !plant || !vendor) {
      setError('Please ensure an active Company, Plant, and Approved Vendor are selected.');
      return;
    }
    if (!poNumber.trim() || poNumber.trim().length < 2) {
      setError('Purchasing Document / PO Number is required (min 2 characters).');
      return;
    }
    if (!expectedDeliveryDate) {
      setError('Delivery Date is required to compute schedule Month and Week.');
      return;
    }
    if (lines.some((l) => !l.materialCode.trim() || !l.shortText.trim() || Number(l.orderedQty) <= 0)) {
      setError('Every line item requires Material Code, Short Text, and Ordered Quantity > 0.');
      return;
    }

    setSaving(true);
    try {
      const normalizedDeliveryPlantId =
        deliveryPlantId === 'CUSTOM' ? '' : deliveryPlantId || plant.id;
      const normalizedDeliveryPlant =
        deliveryPlant.trim() || `${plant.plantCode} - ${plant.name}`;

      if (editingPo) {
        await updatePurchaseOrder(user, editingPo, editingItems, {
          company,
          plant,
          deliveryPlantId: normalizedDeliveryPlantId,
          deliveryPlant: normalizedDeliveryPlant,
          vendor,
          supplyingPlant: supplyingPlant.trim(),
          poNumber: poNumber.trim(),
          poCreationDate,
          poApprovalDate: poApprovalDate.trim(),
          expectedDeliveryDate,
          materialGroup: materialGroup.trim() || 'General',
          currency: currency.trim() || 'USD',
          paymentTerms: paymentTerms.trim(),
          buyerRemarks: buyerRemarks.trim(),
          issueImmediately,
          items: lines.map(({ dispatchedQty: _d, ...rest }) => rest),
        });
        setSuccessMsg(
          editingPo.poStatus === 'Draft' && issueImmediately
            ? `Draft PO ${poNumber} updated and issued to vendor.`
            : `Purchase Order ${poNumber} updated in Firestore.`
        );
        setTimeout(() => {
          onCancelEdit?.();
          onNavigate('purchase_orders');
        }, 700);
      } else {
        const createdId = await createPurchaseOrder(user, {
          recordId,
          company,
          plant,
          deliveryPlantId: normalizedDeliveryPlantId,
          deliveryPlant: normalizedDeliveryPlant,
          vendor,
          supplyingPlant: supplyingPlant.trim(),
          poNumber: poNumber.trim(),
          poCreationDate,
          poApprovalDate: poApprovalDate.trim(),
          expectedDeliveryDate,
          materialGroup: materialGroup.trim() || 'General',
          currency: currency.trim() || 'USD',
          paymentTerms: paymentTerms.trim(),
          buyerRemarks: buyerRemarks.trim(),
          issueImmediately,
          items: lines.map(({ dispatchedQty: _d, ...rest }) => rest),
        });
        setSuccessMsg(
          `Purchase Order ${poNumber} (Record ID: ${createdId}) ${
            issueImmediately ? 'issued to vendor' : 'saved as draft'
          } successfully.`
        );
        setTimeout(() => onNavigate('purchase_orders'), 800);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save purchase order.');
    } finally {
      setSaving(false);
    }
  };

  const handleExcelFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSuccessMsg(null);
    setSelectedFileName(file.name);
    const existingSet = new Set(data.purchaseOrders.map((p) => p.poNumber.toUpperCase()));
    try {
      const result = await parseAndValidatePoExcel(file, scopedPlants, scopedVendors, existingSet);
      setImportValidation(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse Excel file.');
    }
  };

  const handleCommitBulkImport = async () => {
    if (!importValidation || importValidation.validRows.length === 0) return;
    const company = activeCompanies.find((c) => c.id === companyId) || activeCompanies[0];
    if (!company) {
      setError('Active buyer company is required for bulk import.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await bulkImportPurchaseOrders(
        user,
        company,
        scopedPlants,
        scopedVendors,
        importValidation.validRows
      );
      setSuccessMsg(`Imported ${res.createdPos} purchase orders (${res.createdItems} line items) successfully.`);
      setImportValidation(null);
      setSelectedFileName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk import failed.');
    } finally {
      setSaving(false);
    }
  };

  if (
    !isEditMode &&
    (activeCompanies.length === 0 || activePlants.length === 0 || activeVendors.length === 0)
  ) {
    return (
      <div className="space-y-4">
        <SectionHeader title="Create Purchase Order" />
        <EmptyState
          title="Master Data Required"
          description="You need at least one active Company, Plant, and Approved Vendor before creating purchase orders."
          action={
            <button
              type="button"
              onClick={() => onNavigate('vendors')}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              Configure Vendors & Plants
            </button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title={isEditMode ? `Edit Purchase Order ${editingPo?.poNumber}` : 'Create Purchase Order'}
        subtitle={
          isEditMode
            ? `Modify PO register header, vendor assignment, delivery plant, and material lines (${editingPo?.poStatus})`
            : 'Create a multi-line PO register document or bulk import validated Excel schedules'
        }
        actions={
          isEditMode ? (
            <button
              type="button"
              onClick={() => {
                onCancelEdit?.();
                onNavigate('purchase_orders');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Purchase Orders
            </button>
          ) : (
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md">
              <button
                type="button"
                onClick={() => setMode('manual')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  mode === 'manual' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Single PO Form
              </button>
              <button
                type="button"
                onClick={() => setMode('excel')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  mode === 'excel' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Bulk Excel Import
              </button>
            </div>
          )
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-4 py-3 flex items-center gap-2 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {hasDispatches && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-4 py-3 flex items-start gap-2.5 text-xs">
          <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <div>
            <span className="font-semibold">Partial Dispatch Active: </span>
            Dispatches have started ({editingPo?.totalDispatchedQty} units dispatched). Purchasing Plant, Assigned Vendor, and Purchasing Document are locked, and dispatched line items cannot be removed or reduced below their dispatched quantities.
          </div>
        </div>
      )}

      {mode === 'manual' ? (
        <div className="space-y-5">
          {/* Header Fields */}
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Purchase Order Register Header</h2>
                <p className="text-xs text-slate-500">
                  All register fields save directly to Cloud Firestore with automatic Month and ISO Week calculation
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500">PO Record ID:</span>
                <span className="font-mono-tabular font-semibold text-slate-900 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded">
                  {recordId}
                </span>
                {!isEditMode && (
                  <button
                    type="button"
                    onClick={() => setRecordId(generateUniquePoRecordId())}
                    title="Regenerate unique PO Record ID"
                    className="p-1.5 text-slate-600 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                    aria-label="Regenerate PO Record ID"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Buyer Company</label>
                <select
                  value={companyId}
                  disabled={isEditMode}
                  onChange={(e) => setCompanyId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white disabled:bg-slate-100 disabled:text-slate-600"
                >
                  {activeCompanies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} - {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Plant (Purchasing Plant) *</label>
                <select
                  value={plantId}
                  disabled={hasDispatches}
                  onChange={(e) => handlePlantSelectChange(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white disabled:bg-slate-100 disabled:text-slate-600"
                >
                  {scopedPlants.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.plantCode} - {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Delivery Plant *</label>
                <div className="space-y-1.5">
                  <select
                    value={scopedPlants.some((p) => p.id === deliveryPlantId) ? deliveryPlantId : 'CUSTOM'}
                    onChange={(e) => handleDeliveryPlantSelectChange(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    {scopedPlants.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.plantCode} - {p.name}
                      </option>
                    ))}
                    <option value="CUSTOM">Custom Delivery Facility...</option>
                  </select>
                  <input
                    type="text"
                    value={deliveryPlant}
                    onChange={(e) => {
                      setDeliveryPlantTouched(true);
                      setDeliveryPlant(e.target.value);
                    }}
                    placeholder="Receiving plant / dock label"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-md text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Purchasing Document (PO #) *</label>
                <input
                  type="text"
                  value={poNumber}
                  disabled={isPoNumberLocked}
                  onChange={(e) => setPoNumber(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular disabled:bg-slate-100 disabled:text-slate-600"
                  required
                />
                {isPoNumberLocked && (
                  <p className="mt-1 text-[11px] text-slate-500">Locked after PO issuance</p>
                )}
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Assigned Vendor *</label>
                <select
                  value={vendorId}
                  disabled={hasDispatches}
                  onChange={(e) => handleVendorSelectChange(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white disabled:bg-slate-100 disabled:text-slate-600"
                >
                  {scopedVendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.vendorCode} - {v.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Vendor / Supplying Plant</label>
                <input
                  type="text"
                  value={supplyingPlant}
                  onChange={(e) => {
                    setSupplyingPlantTouched(true);
                    setSupplyingPlant(e.target.value);
                  }}
                  placeholder="e.g., Surat Mill Unit 4"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">PO Creation Date</label>
                <input
                  type="date"
                  value={poCreationDate}
                  onChange={(e) => setPoCreationDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Approval Date</label>
                <input
                  type="date"
                  value={poApprovalDate}
                  onChange={(e) => setPoApprovalDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Delivery Date *</label>
                <input
                  type="date"
                  value={expectedDeliveryDate}
                  onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
                  required
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Month & Week (Auto-Calculated)</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    readOnly
                    value={computedMonth || '—'}
                    aria-label="Auto-calculated Month"
                    className="w-full px-2.5 py-2 border border-slate-200 bg-slate-50 rounded-md font-mono-tabular text-slate-800"
                  />
                  <input
                    type="text"
                    readOnly
                    value={expectedDeliveryDate ? `Week ${computedWeek}` : '—'}
                    aria-label="Auto-calculated Week"
                    className="w-full px-2.5 py-2 border border-slate-200 bg-slate-50 rounded-md font-mono-tabular text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Material Group</label>
                <input
                  type="text"
                  value={materialGroup}
                  onChange={(e) => setMaterialGroup(e.target.value)}
                  placeholder="e.g., Textiles, Packaging"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Currency & Payment Terms</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                    maxLength={8}
                    className="w-20 px-2.5 py-2 border border-slate-300 rounded-md font-mono-tabular"
                  />
                  <input
                    type="text"
                    value={paymentTerms}
                    onChange={(e) => setPaymentTerms(e.target.value)}
                    placeholder="Net 30"
                    className="flex-1 min-w-0 px-2.5 py-2 border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="sm:col-span-2 lg:col-span-4">
                <label className="block font-medium text-slate-700 mb-1">Remarks</label>
                <input
                  type="text"
                  value={buyerRemarks}
                  onChange={(e) => setBuyerRemarks(e.target.value)}
                  placeholder="Delivery instructions, packaging notes, inspection terms..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
            </div>
          </div>

          {/* Line Items */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Material Line Items ({lines.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Select from material catalog or enter EAN/UPC, Short Text, SP, Size, Pattern, Qty, Delivery Date, and Remarks
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    createEmptyLine(expectedDeliveryDate, materialGroup || 'General'),
                  ])
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Line Item
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">#</th>
                    <th className="px-2 py-2 text-left font-medium">Catalog Pick</th>
                    <th className="px-2 py-2 text-left font-medium">Material Code *</th>
                    <th className="px-2 py-2 text-left font-medium">EAN / UPC</th>
                    <th className="px-2 py-2 text-left font-medium">Short Text *</th>
                    <th className="px-2 py-2 text-left font-medium">SP</th>
                    <th className="px-2 py-2 text-left font-medium">Size</th>
                    <th className="px-2 py-2 text-left font-medium">Pattern</th>
                    <th className="px-2 py-2 text-left font-medium">Material Group</th>
                    <th className="px-2 py-2 text-right font-medium">Ordered Qty *</th>
                    <th className="px-2 py-2 text-left font-medium">UOM</th>
                    <th className="px-2 py-2 text-right font-medium">Unit Price</th>
                    <th className="px-2 py-2 text-right font-medium">Line Amount</th>
                    <th className="px-2 py-2 text-left font-medium">Delivery Date</th>
                    <th className="px-2 py-2 text-left font-medium">Remarks</th>
                    <th className="px-2 py-2 text-center font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lines.map((line, idx) => {
                    const lineAmt = Number(line.orderedQty || 0) * Number(line.unitPrice || 0);
                    const minQty = line.dispatchedQty && line.dispatchedQty > 0 ? line.dispatchedQty : 1;
                    const lockDelete = lines.length === 1 || (line.dispatchedQty || 0) > 0;
                    return (
                      <tr key={line.id || `new-${idx}`}>
                        <td className="px-3 py-2 font-mono-tabular text-slate-500">{idx + 1}</td>
                        <td className="px-2 py-2">
                          <select
                            value={line.materialId || ''}
                            onChange={(e) => applyMaterialToLine(idx, e.target.value)}
                            className="w-28 px-2 py-1 border border-slate-300 rounded bg-white"
                          >
                            <option value="">Custom...</option>
                            {scopedMaterials.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.materialCode}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={line.materialCode}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, materialCode: e.target.value } : l))
                              )
                            }
                            placeholder="MAT-1001"
                            className="w-24 px-2 py-1 border border-slate-300 rounded font-mono-tabular"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={line.eanUpc || ''}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, eanUpc: e.target.value } : l))
                              )
                            }
                            placeholder="890..."
                            className="w-28 px-2 py-1 border border-slate-300 rounded font-mono-tabular"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={line.shortText}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, shortText: e.target.value } : l))
                              )
                            }
                            placeholder="Material description"
                            className="w-40 px-2 py-1 border border-slate-300 rounded"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={line.sp || ''}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, sp: e.target.value } : l))
                              )
                            }
                            placeholder="SP"
                            className="w-20 px-2 py-1 border border-slate-300 rounded"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={line.size || ''}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, size: e.target.value } : l))
                              )
                            }
                            className="w-20 px-2 py-1 border border-slate-300 rounded"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={line.pattern || ''}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, pattern: e.target.value } : l))
                              )
                            }
                            className="w-24 px-2 py-1 border border-slate-300 rounded"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={line.materialGroup || ''}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, materialGroup: e.target.value } : l))
                              )
                            }
                            placeholder={materialGroup}
                            className="w-24 px-2 py-1 border border-slate-300 rounded"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            min={minQty}
                            step="any"
                            value={line.orderedQty}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, orderedQty: Number(e.target.value) } : l))
                              )
                            }
                            className="w-20 px-2 py-1 border border-slate-300 rounded text-right font-mono-tabular"
                          />
                          {(line.dispatchedQty || 0) > 0 && (
                            <div className="text-[10px] text-slate-500 text-right font-mono-tabular">
                              Min {line.dispatchedQty}
                            </div>
                          )}
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={line.uom}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, uom: e.target.value } : l))
                              )
                            }
                            className="w-16 px-2 py-1 border border-slate-300 rounded"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={line.unitPrice}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, unitPrice: Number(e.target.value) } : l))
                              )
                            }
                            className="w-20 px-2 py-1 border border-slate-300 rounded text-right font-mono-tabular"
                          />
                        </td>
                        <td className="px-2 py-2 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                          {formatCurrency(lineAmt, currency)}
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="date"
                            value={line.expectedDeliveryDate || expectedDeliveryDate}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, expectedDeliveryDate: e.target.value } : l
                                )
                              )
                            }
                            className="w-32 px-2 py-1 border border-slate-300 rounded font-mono-tabular"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={line.buyerRemarks || ''}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, buyerRemarks: e.target.value } : l))
                              )
                            }
                            placeholder="Line remarks"
                            className="w-32 px-2 py-1 border border-slate-300 rounded"
                          />
                        </td>
                        <td className="px-2 py-2 text-center">
                          <button
                            type="button"
                            disabled={lockDelete}
                            onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-slate-400 hover:text-red-700 disabled:opacity-30 cursor-pointer"
                            aria-label="Remove line"
                            title={
                              (line.dispatchedQty || 0) > 0
                                ? 'Cannot remove line with active dispatches'
                                : 'Remove line item'
                            }
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700">
                <div>
                  Total Ordered Qty:{' '}
                  <span className="font-semibold font-mono-tabular text-slate-900">
                    {totalOrderedQty.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                  </span>
                </div>
                <div>
                  Total Order Value:{' '}
                  <span className="text-base font-semibold font-mono-tabular text-slate-900">
                    {formatCurrency(totalAmount, currency)}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {isEditMode ? (
                  <>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        onCancelEdit?.();
                        onNavigate('purchase_orders');
                      }}
                      className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Cancel Edit
                    </button>
                    {editingPo?.poStatus === 'Draft' ? (
                      <>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleManualSubmit(false)}
                          className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {saving ? 'Saving...' : 'Save Draft Changes'}
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleManualSubmit(true)}
                          className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {saving ? 'Issuing PO...' : 'Save & Issue PO'}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleManualSubmit(false)}
                        className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {saving ? 'Saving Updates...' : 'Save PO Updates'}
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleManualSubmit(false)}
                      className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {saving ? 'Saving...' : 'Save as Draft'}
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleManualSubmit(true)}
                      className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {saving ? 'Issuing PO...' : 'Issue Purchase Order'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Excel Bulk PO Import</h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Upload an `.xlsx` or `.csv` workbook with PO headers and line items (`SP`, `Size`, `Pattern`, `EAN/UPC`, quantities). All rows are validated before saving.
              </p>
            </div>
            <button
              type="button"
              onClick={downloadPoImportTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download Excel Template
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Target Buyer Company</label>
              <select
                value={companyId}
                onChange={(e) => setCompanyId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                {activeCompanies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} - {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Select Spreadsheet (.xlsx / .csv)</label>
              <label className="flex items-center justify-center gap-2 px-4 py-2 border border-dashed border-slate-300 rounded-md bg-slate-50 hover:bg-slate-100 cursor-pointer text-slate-700 font-medium">
                <Upload className="w-4 h-4 text-blue-700" />
                <span>{selectedFileName || 'Choose Excel file to validate'}</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleExcelFileChange}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {importValidation && (
            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="border border-slate-200 rounded p-3 bg-slate-50">
                  <div className="text-slate-500">Valid Line Rows</div>
                  <div className="mt-1 text-lg font-semibold font-mono-tabular text-emerald-700">
                    {importValidation.validRows.length}
                  </div>
                </div>
                <div className="border border-slate-200 rounded p-3 bg-slate-50">
                  <div className="text-slate-500">PO Documents Ready</div>
                  <div className="mt-1 text-lg font-semibold font-mono-tabular text-slate-900">
                    {importValidation.groupedPoCount}
                  </div>
                </div>
                <div className="border border-slate-200 rounded p-3 bg-slate-50">
                  <div className="text-slate-500">Validation Errors</div>
                  <div className={`mt-1 text-lg font-semibold font-mono-tabular ${importValidation.errors.length > 0 ? 'text-red-700' : 'text-slate-900'}`}>
                    {importValidation.errors.length}
                  </div>
                </div>
              </div>

              {importValidation.errors.length > 0 && (
                <div className="border border-red-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 bg-red-50 border-b border-red-200 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold text-red-800">
                      <AlertCircle className="w-4 h-4" />
                      <span>Validation Error Report ({importValidation.errors.length} issues found)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => exportValidationErrorsExcel(importValidation.errors)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-red-800 bg-white border border-red-300 rounded hover:bg-red-50 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      Download Error Report
                    </button>
                  </div>
                  <div className="max-h-56 overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-white border-b border-red-100 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 text-left">Row #</th>
                          <th className="px-3 py-2 text-left">PO Number</th>
                          <th className="px-3 py-2 text-left">Field</th>
                          <th className="px-3 py-2 text-left">Error Message</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-red-50">
                        {importValidation.errors.map((err, i) => (
                          <tr key={i}>
                            <td className="px-3 py-1.5 font-mono-tabular">{err.rowNumber}</td>
                            <td className="px-3 py-1.5 font-mono-tabular">{err.poNumber}</td>
                            <td className="px-3 py-1.5 font-medium">{err.field}</td>
                            <td className="px-3 py-1.5 text-red-700">{err.message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {importValidation.validRows.length > 0 && (
                <div className="flex items-center justify-end gap-3">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleCommitBulkImport}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {saving
                      ? 'Saving POs...'
                      : `Import & Issue ${importValidation.groupedPoCount} Valid PO(s)`}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
